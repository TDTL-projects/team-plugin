#!/usr/bin/env python3
"""Тесты навыка process-card (T-1489): card.py (сборка, обратная запись, проверка) и bpmn_steps.py. Без сети."""
import copy, json, os, sys, unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import card, bpmn_steps  # noqa: E402

TD = os.path.join(HERE, 'testdata')


def load(name):
    with open(os.path.join(TD, name), encoding='utf-8') as f:
        return json.load(f)


def norm(x):
    drop = lambda d: {k: drop(v) for k, v in d.items() if v is not None} if isinstance(d, dict) else [drop(v) for v in d] if isinstance(d, list) else d
    return json.dumps(drop(x), ensure_ascii=False, sort_keys=True)


MINI = {
    'process': {
        'code': 'НКС-99', 'title': 'Пример', 'module': 'ядро',
        'participants': [['НКС.клиент.сотрудник', 'заказчик'], ['НКС.логист.исполнитель', 'ответственный']],
        'trigger': {'event': 'created', 'text': 'Клиент прислал заявку'},
        'result': {'text': 'Документ принят', 'proof': {'event': 'doc_accepted'}},
        'acceptor_role': 'НКС.клиент.сотрудник',
        'metrics': [['lead_time', 'Срок от заявки до приёма']],
        'start': 10, 'source': {'kind': 'как сейчас', 'ref': 'тест'},
    },
    'steps': [
        {'n': 10, 'title': 'Запросить документ', 'op': 'ОП-002', 'role': 'НКС.логист.исполнитель', 'outs': [['asked', 'Запрошено', 20]]},
        {'n': 20, 'title': 'Загрузить документ', 'op': 'ОП-013', 'role': 'НКС.клиент.сотрудник', 'outs': [['up', 'Загружено', 30]],
         'timeouts': [['late', '2wd', 'step_start', 25]], 'was': {'key': 'T2', 'role': 'Клиент'}},
        {'n': 25, 'title': 'Напомнить', 'op': 'ОП-018', 'role': 'НКС.программа сроков', 'outs': [['told', 'Напомнили', 20, True]]},
        {'n': 30, 'title': 'Принять документ', 'op': 'ОП-006', 'role': 'НКС.логист.исполнитель', 'decision': {'утверждение': 'Т2'},
         'outs': [['ok', 'Принят', 90], ['bad', 'Не годен', 20, True]]},
        {'n': 90, 'title': 'Документ принят', 'end': 'done'},
    ],
}


class Build(unittest.TestCase):
    def test_mini_builds_clean(self):
        c = card.build(MINI)
        err, warn = card.check(c)
        self.assertEqual(err, [])
        self.assertEqual(warn, [])
        self.assertEqual(c['process']['env'], 'НКС')
        self.assertEqual(c['process']['area'], 'бизнес')
        self.assertEqual(c['process']['owner'], 'АРХ.руководитель')
        self.assertEqual(c['process']['start'], 'НКС-99.10')
        s30 = next(s for s in c['steps'] if s['code'] == 'НКС-99.30')
        self.assertEqual(s30['function'], 'утверждающий')
        self.assertEqual(s30['decision'], {'kind': 'утверждение', 'approval_kind': 'Т2'})
        self.assertTrue(s30['outcomes'][1]['return'])
        self.assertEqual(s30['operation'], 'ОП-006@1')
        self.assertEqual([o['code'] for o in c['operations']], ['ОП-002', 'ОП-006', 'ОП-013', 'ОП-018'])
        self.assertEqual(c['steps'][1]['timeouts'][0], {'code': 'late', 'after': '2wd', 'from': 'step_start', 'next': 'НКС-99.25'})

    def test_roundtrip_real_cards(self):
        # Карточки из картотеки 18.12.2026 (cards-v3): обратно в черновик и снова в карточку — то же самое.
        for name in ('nks-12.json', 'nks-10.json'):
            c = load(name)
            c2 = card.build(card.to_draft(c))
            self.assertEqual(norm(c['process']), norm(c2['process']), name)
            self.assertEqual(norm(c['steps']), norm(c2['steps']), name)
            self.assertEqual(card.check(c2)[0], [], name)

    def test_split_join_and_triggers(self):
        c = card.build(card.to_draft(load('nks-10.json')))
        kinds = {s['kind'] for s in c['steps']}
        self.assertTrue({'split', 'join'} <= kinds)
        self.assertTrue(c['process']['triggers'])

    def test_new_operation_from_draft(self):
        d = copy.deepcopy(MINI)
        d['new_operations'] = [{'code': 'ОП-033', 'title': 'Новая работа', 'action': 'Проверить или сверить', 'stage': 'С1', 'owner': 'АРХ.руководитель'}]
        d['steps'][0]['op'] = 'ОП-033'
        c = card.build(d)
        err, warn = card.check(c)
        self.assertEqual(err, [])
        self.assertIn('ОП-033: наибольшая ступень не утверждена', warn)
        self.assertEqual(c['steps'][0]['operation'], 'ОП-033@1')


class Check(unittest.TestCase):
    def errs(self, mutate, roles=None):
        d = copy.deepcopy(MINI)
        mutate(d)
        return card.check(card.build(d), roles)

    def test_unknown_passport(self):
        e, _ = self.errs(lambda d: d['steps'][0].update(op='ОП-777'))
        self.assertTrue(any('паспорт ОП-777@1 не найден' in x for x in e), e)

    def test_bad_jump_and_self_loop(self):
        e, _ = self.errs(lambda d: d['steps'][0].update(outs=[['a', 'x', 55], ['b', 'y', 10]]))
        self.assertTrue(any('несуществующий шаг НКС-99.55' in x for x in e), e)
        self.assertTrue(any('сам в себя' in x for x in e), e)

    def test_unreachable(self):
        def m(d):
            d['steps'].insert(4, {'n': 40, 'title': 'Лишний', 'op': 'ОП-011', 'role': 'НКС.помощник', 'outs': [['x', 'x', 90]]})
        e, _ = self.errs(m)
        self.assertIn('НКС-99.40: шаг недостижим ни от одного входа', e)

    def test_approval_by_program_and_no_kind(self):
        e, _ = self.errs(lambda d: d['steps'][3].update(role='НКС.программа кабинета'))
        self.assertIn('НКС-99.30: утверждение ставит не человек', e)
        _, w = self.errs(lambda d: d['steps'][3].update(decision={'утверждение': None}))
        self.assertIn('НКС-99.30: утверждение без вида из док. 14', w)

    def test_timeout_format_and_event(self):
        e, _ = self.errs(lambda d: d['steps'][1].update(timeouts=[['late', '2 дня', 'step_start', 25]]))
        self.assertTrue(any('срок 2 дня' in x for x in e), e)
        e, _ = self.errs(lambda d: d['process'].update(trigger={'event': 'file_received', 'text': 'x'}))
        self.assertTrue(any('file_received' in x for x in e), e)

    def test_acceptor_and_roles_list(self):
        _, w = self.errs(lambda d: d['process'].update(acceptor_role=None))
        self.assertIn('процесс: принимающий не назван', w)
        e, _ = self.errs(lambda d: d['process'].update(acceptor_role='НКС.помощник'))
        self.assertIn('процесс: принимающий НКС.помощник не человек', e)
        roles = {'НКС.клиент.сотрудник': 'человек', 'НКС.логист.исполнитель': 'человек', 'НКС.программа сроков': 'программа'}
        e, _ = self.errs(lambda d: None, roles)
        self.assertEqual(e, [])
        e, _ = self.errs(lambda d: d['steps'][0].update(role='НКС.диспетчер'), roles)
        self.assertIn('НКС-99.10: роль НКС.диспетчер не из справочника', e)

    def test_split_needs_two(self):
        def m(d):
            d['steps'][0]['outs'] = [['asked', 'Запрошено', 15]]
            d['steps'].insert(1, {'n': 15, 'title': 'Ждать', 'split': [20]})
        e, _ = self.errs(m)
        self.assertIn('НКС-99.15: у развилки меньше двух веток', e)

    def test_main_exit_codes(self):
        import tempfile
        with tempfile.TemporaryDirectory() as t:
            src, out = os.path.join(t, 'd.json'), os.path.join(t, 'c.json')
            with open(src, 'w', encoding='utf-8') as f:
                json.dump(MINI, f, ensure_ascii=False)
            self.assertEqual(card.main(['build', src, out]), 0)
            self.assertEqual(card.main(['check', out]), 0)
            self.assertEqual(card.main(['nope', src]), 2)


class Bpmn(unittest.TestCase):
    def test_sample(self):
        r = bpmn_steps.parse(os.path.join(TD, 'sample.bpmn'))
        by = {n['id']: n for n in r['nodes']}
        self.assertEqual([l['name'] for l in r['lanes']], ['Клиент', 'Менеджер'])
        self.assertEqual(by['S']['name'], 'Клиент прислал заявку')
        self.assertEqual(by['T1']['lane'], 'Менеджер')
        self.assertEqual(by['G']['type'], 'xor')
        self.assertEqual(sorted(o['name'] for o in by['G']['out']), ['да', 'нет'])
        self.assertEqual(by['T2']['boundary'][0]['type'], 'timer')
        self.assertEqual(by['T2']['boundary'][0]['timer'], 'P2D')
        self.assertEqual(by['T2']['boundary'][0]['to'], ['T3'])
        self.assertEqual(r['unreachable'], ['X'])
        self.assertEqual(r['notes'], ['Срок в рабочие дни'])


if __name__ == '__main__':
    unittest.main(verbosity=1)
