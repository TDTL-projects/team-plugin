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


ROLES = {'НКС.клиент.сотрудник': 'человек', 'НКС.логист.исполнитель': 'человек', 'НКС.программа сроков': 'программа',
         'НКС.программа кабинета': 'программа', 'НКС.помощник': 'агент', 'АРХ.руководитель': 'человек'}


class Build(unittest.TestCase):
    def test_mini_builds_clean(self):
        c = card.build(MINI)
        err, warn = card.check(c, ROLES)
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
        self.assertEqual(c['steps'][1]['timeouts'][0], {'code': 'late', 'after': '2wd', 'from': 'step_start', 'next': 'НКС-99.25'})

    def test_known_passports_not_sent(self):
        # Паспорта картотеки в загрузку не идут: иначе api_set_passport перезапишет их черновики в базе.
        self.assertEqual(card.build(MINI)['operations'], [])

    def test_passport_version_kept(self):
        d = copy.deepcopy(MINI)
        d['steps'][0]['op'] = 'ОП-002@2'
        c = card.build(d)
        self.assertEqual(c['steps'][0]['operation'], 'ОП-002@2')
        self.assertEqual(card.build(card.to_draft(c))['steps'][0]['operation'], 'ОП-002@2')
        e, _ = card.check(c, ROLES)
        self.assertIn('НКС-99.10: паспорта ОП-002@2 нет в картотеке (operations.json) и в new_operations', e)

    def test_roundtrip_real_cards(self):
        # Карточки из картотеки 18.12.2026 (cards-v3): обратно в черновик и снова в карточку — то же самое.
        for name in ('nks-12.json', 'nks-10.json'):
            c = load(name)
            c2 = card.build(card.to_draft(c))
            self.assertEqual(norm(c['process']), norm(c2['process']), name)
            self.assertEqual(norm(c['steps']), norm(c2['steps']), name)
            self.assertEqual(c2['operations'], [], name)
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
        err, warn = card.check(c, ROLES)
        self.assertEqual(err, [])
        self.assertIn('НКС-99.10: у паспорта ОП-033@1 не утверждена наибольшая ступень', warn)
        self.assertEqual(c['steps'][0]['operation'], 'ОП-033@1')
        self.assertEqual([o['code'] for o in c['operations']], ['ОП-033'])
        self.assertEqual(card.to_draft(c)['new_operations'][0]['code'], 'ОП-033')


class Check(unittest.TestCase):
    """Правило на правило: process_check (tl-pm-demo 0102), api_set_process и паспорт (0098: api_check_keys, operation_passports_prepare)."""

    def errs(self, mutate, roles=ROLES):
        d = copy.deepcopy(MINI)
        mutate(d)
        return card.check(card.build(d), roles)

    def card_errs(self, mutate, roles=ROLES):
        c = card.build(MINI)
        mutate(c)
        return card.check(c, roles)[0]

    def has(self, e, part):
        e = e[0] if isinstance(e, tuple) else e
        self.assertTrue(any(part in x for x in e), e)

    def test_shape(self):
        self.assertEqual(card.check({'process': 'x'})[0], ['Запись должна состоять из разделов process и steps'])
        self.has(self.card_errs(lambda c: c['process'].update(trigger='created')), 'вход (trigger)')
        self.has(self.card_errs(lambda c: c['process'].update(result={})), 'нет поля result')
        self.has(self.card_errs(lambda c: c['process'].update(title='  ')), 'нет поля title')

    def test_code_env_version_module(self):
        self.has(self.card_errs(lambda c: c['process'].update(code='НКС-5')), 'код пишется как «среда-номер»')
        self.has(self.card_errs(lambda c: c['process'].update(env='ОРД')), 'приставка кода НКС-99 не совпадает со средой ОРД')
        self.has(self.card_errs(lambda c: c['process'].update(version='1')), 'версия — целое число')
        self.has(self.card_errs(lambda c: c['process'].pop('module')), 'у среды НКС нужен модуль')
        self.has(self.card_errs(lambda c: c['process'].update(area='склад')), 'область')

    def test_fab_has_no_module(self):
        c = card.build(card.to_draft(load('nks-12.json')))
        c['process'].update(code='ФАБ-99', env='ФАБ')
        for s in c['steps']:
            s['code'] = s['code'].replace('НКС-12', 'ФАБ-99')
            for o in s.get('outcomes', []) + s.get('timeouts', []):
                o['next'] = o['next'].replace('НКС-12', 'ФАБ-99')
        c['process']['start'] = 'ФАБ-99.20'
        c['process']['triggers'] = []
        self.has(card.check(c)[0], 'у сред СТД, ФАБ и АРХ модуля нет')

    def test_owner_and_acceptor_human(self):
        self.has(self.errs(lambda d: d['process'].update(owner='НКС.помощник')), 'владелец НКС.помощник — не роль человека')
        _, w = self.errs(lambda d: d['process'].update(acceptor_role=None))
        self.assertIn('процесс: принимающий не назван', w)
        self.has(self.errs(lambda d: d['process'].update(acceptor_role='НКС.помощник')), 'принимающий НКС.помощник — не роль человека')

    def test_without_roles_says_so(self):
        e, w = card.check(card.build(MINI))
        self.assertEqual(e, [])
        self.has(w, 'роли не сверены со справочником')

    def test_roles_known(self):
        self.has(self.errs(lambda d: d['steps'][0].update(role='НКС.диспетчер')), 'роли НКС.диспетчер нет в справочнике')
        self.has(self.errs(lambda d: d['process']['participants'].append(['НКС.диспетчер', 'наблюдатель'])), 'участник: роли НКС.диспетчер')
        self.has(self.errs(lambda d: d['process']['participants'].append(['НКС.помощник', 'помощник'])), 'функция помощник не из списка')

    def test_events(self):
        self.has(self.errs(lambda d: d['process'].update(trigger={'event': 'file_received', 'text': 'x'})), 'file_received')
        self.has(self.errs(lambda d: d['process'].update(triggers=[['schedule', 20, 'x']])), 'события schedule нет')
        self.has(self.errs(lambda d: d['process'].update(triggers=[['created', 90, 'x']])), 'указывает на конец')
        self.has(self.errs(lambda d: d['process'].update(start=55)), 'начало НКС-99.55')

    def test_passport(self):
        self.has(self.errs(lambda d: d['steps'][0].update(op='ОП-777')), 'паспорта ОП-777@1 нет в картотеке')
        self.has(self.card_errs(lambda c: c['steps'][0].update(operation='ОП-2')), 'паспорт пишется как «ОП-001@1»')

    def test_jumps(self):
        e, _ = self.errs(lambda d: d['steps'][0].update(outs=[['a', 'x', 55], ['b', 'y', 10]]))
        self.has(e, 'переход на шаг НКС-99.55, которого нет')
        self.has(e, 'сам в себя')
        self.has(self.card_errs(lambda c: c['steps'][0].update(kind='step')), 'вид шага task, split, join или end')
        self.has(self.card_errs(lambda c: c['steps'][0].update(next='НКС-99.20')), 'ветки и next пишутся только у развилки')
        self.has(self.card_errs(lambda c: c['steps'].append(dict(c['steps'][0]))), 'код шага повторяется')
        self.has(self.card_errs(lambda c: c['steps'][0].update(title='')), 'нет названия шага')

    def test_unreachable(self):
        def m(d):
            d['steps'].insert(4, {'n': 40, 'title': 'Лишний', 'op': 'ОП-011', 'role': 'НКС.помощник', 'outs': [['x', 'x', 90]]})
        self.assertIn('НКС-99.40: шаг недостижим ни от одного входа', self.errs(m)[0])

    def test_decisions(self):
        self.has(self.errs(lambda d: d['steps'][3].update(role='НКС.программа кабинета')), 'утверждение ставит только человек')
        _, w = self.errs(lambda d: d['steps'][3].update(decision={'утверждение': None}))
        self.assertIn('НКС-99.30: утверждение без вида из док. 14', w)
        self.has(self.errs(lambda d: d['steps'][3].update(decision={'утверждение': 'т2'})), 'пишется как Т2 или А1')
        self.has(self.errs(lambda d: d['steps'][2].update(decision='приёмка')), 'приёмку ставит только человек')
        self.has(self.card_errs(lambda c: c['steps'][0]['decision'].update(approval_kind='Т2')), 'а решение не утверждение')
        self.has(self.errs(lambda d: d['steps'][0].update(decision='решение')), 'вид решения')

    def test_outcomes_and_timeouts(self):
        self.has(self.errs(lambda d: d['steps'][0].update(outs=[['Запрос', 'x', 20]])), 'латиница, цифры и подчёркивание')
        self.has(self.errs(lambda d: d['steps'][0].update(outs=[['asked', ' ', 20]])), 'нет текста для человека')
        self.has(self.card_errs(lambda c: c['steps'][0]['outcomes'][0].update(after='2d')), 'срок пишется в timeouts')
        self.has(self.errs(lambda d: d['steps'][1].update(timeouts=[['up', '2d', 'step_start', 25]])), 'код исхода up повторяется')
        self.has(self.errs(lambda d: d['steps'][1].update(timeouts=[['late', '2 дня', 'step_start', 25]])), 'срок 2 дня')
        self.has(self.errs(lambda d: d['steps'][1].update(timeouts=[['late', '0d', 'step_start', 25]])), 'срок 0d')
        self.has(self.errs(lambda d: d['steps'][1].update(timeouts=[['late', '2d', 'created', 25]])), 'от step_start или first_request')
        self.has(self.errs(lambda d: d['steps'][0].update(outs=[])), 'у шага нет исходов')

    def test_end_split_join_extra_fields(self):
        self.has(self.card_errs(lambda c: c['steps'][-1].update(outcomes=[])), 'у конца не бывает исходов')
        self.has(self.card_errs(lambda c: c['steps'][-1].update(outcome='ok')), 'у конца нужен исход')

        def m(d):
            d['steps'][0]['outs'] = [['asked', 'Запрошено', 15]]
            d['steps'].insert(1, {'n': 15, 'title': 'Ждать', 'split': [20]})
        self.assertIn('НКС-99.15: у развилки нужны хотя бы две ветки', self.errs(m)[0])

        def m2(d):
            d['steps'][0]['outs'] = [['asked', 'Запрошено', 15]]
            d['steps'].insert(1, {'n': 15, 'title': 'Ждать', 'split': [20, 20]})
        self.has(self.errs(m2)[0], 'ветка НКС-99.20 повторяется')
        c = card.build(card.to_draft(load('nks-10.json')))
        sp = next(s for s in c['steps'] if s['kind'] == 'split')
        sp['role'] = 'НКС.помощник'
        self.has(card.check(c)[0], 'у развилки нет исполнителя')

    def test_real_cards_pass_with_roles(self):
        roles = {r: 'человек' for r in ('НКС.клиент.сотрудник', 'НКС.логист.исполнитель', 'НКС.логист.руководитель',
                                        'НКС.логист.бухгалтер', 'НКС.клиент.старший', 'АРХ.руководитель')}
        roles.update({'НКС.помощник': 'агент', 'НКС.программа кабинета': 'программа', 'НКС.программа сроков': 'программа',
                      'НКС.программа доставки': 'программа'})
        for name in ('nks-10.json', 'nks-12.json'):
            c = load(name)
            c.pop('operations')  # так карточку отдаёт get_process с format json
            self.assertEqual(card.check(c, roles)[0], [], name)

    def test_roles_from_get_roles_text(self):
        r = card.load_roles(os.path.join(TD, 'roles.txt'))
        self.assertEqual(r['НКС.помощник'], 'агент')
        self.assertEqual(r['СТД.ответственный'], 'человек или агент')
        self.assertEqual(len(r), 6)

    def test_top_level_and_shapes(self):
        self.has(self.card_errs(lambda c: c.update(foo=1)), 'недопустимое поле foo')
        self.has(self.card_errs(lambda c: c['process'].update(participants='НКС.помощник')), 'участники — список')
        self.has(self.card_errs(lambda c: c['process'].update(metrics='время')), 'мерила — список')
        self.has(self.card_errs(lambda c: c['process'].update(start=10)), 'начало (start) — код шага')
        self.has(self.card_errs(lambda c: c.update(steps=[])), 'в процессе нет шагов')
        self.has(self.card_errs(lambda c: c['steps'].append('шаг')), 'шаг — запись')
        self.has(self.card_errs(lambda c: c['steps'][0].update(code='НКС-99.1')), 'код шага не вида')
        self.has(self.card_errs(lambda c: c['steps'][0].update(function='исполнитель')), 'функция исполнитель не из списка')

    def test_result_and_participant_records(self):
        self.has(self.card_errs(lambda c: c['process'].update(result='готово')), 'результат (result) — раздел')
        self.has(self.card_errs(lambda c: c['process']['participants'].append('x')), 'участник — запись с ролью и функцией')

    def test_operations_records(self):
        self.has(self.card_errs(lambda c: c.update(operations={'code': 'ОП-033'})), 'operations — список паспортов')
        self.has(self.card_errs(lambda c: c.update(operations=['ОП-033'])), 'паспорт — запись')

    def test_non_string_jump_named_not_crash(self):
        self.has(self.card_errs(lambda c: c['steps'][0]['outcomes'][0].update(next=['a'])), 'переход на шаг ["a"], которого нет')
        self.has(self.card_errs(lambda c: c['steps'][0].update(code=['x'])), 'код шага не вида')

    def test_triggers_shapes(self):
        self.has(self.card_errs(lambda c: c['process'].update(triggers={'event': 'created'})), 'triggers) — список')
        self.has(self.card_errs(lambda c: c['process'].update(triggers=[{'event': 'created'}])), 'запись с event и start')
        self.has(self.card_errs(lambda c: c['process'].update(triggers=[{'event': 'created', 'start': 'НКС-99.55'}])), 'на шаг НКС-99.55, которого нет')

    def test_step_lists(self):
        self.has(self.card_errs(lambda c: c['steps'][1].update(timeouts={})), 'сроки (timeouts) — список')
        self.has(self.card_errs(lambda c: c['steps'][0].update(on_error='НКС-99.90')), 'on_error — раздел')
        self.has(self.card_errs(lambda c: c['steps'][0].update(on_error={})), 'переход на шаг None, которого нет')
        self.has(self.card_errs(lambda c: c['steps'][0]['outcomes'].append('ok')), 'исход — запись')

    def test_split_join_jumps(self):
        c = card.build(card.to_draft(load('nks-10.json')))
        sp = next(s for s in c['steps'] if s['kind'] == 'split')
        jn = next(s for s in c['steps'] if s['kind'] == 'join')
        c1 = copy.deepcopy(c)
        next(s for s in c1['steps'] if s['code'] == sp['code'])['branches'] = [sp['branches'][0], 'НКС-10.99']
        self.has(card.check(c1)[0], 'переход на шаг НКС-10.99, которого нет')
        c2 = copy.deepcopy(c)
        next(s for s in c2['steps'] if s['code'] == sp['code'])['branches'] = [sp['branches'][0], sp['code']]
        self.has(card.check(c2)[0], 'шаг ведёт сам в себя')
        c3 = copy.deepcopy(c)
        next(s for s in c3['steps'] if s['code'] == jn['code'])['branches'] = ['x', 'y']
        self.has(card.check(c3)[0], 'у слияния нет')
        c4 = copy.deepcopy(c)
        next(s for s in c4['steps'] if s['code'] == jn['code']).pop('next')
        self.has(card.check(c4)[0], 'переход на шаг None, которого нет')

    def test_no_end_reachable(self):
        def m(d):
            d['steps'][3]['outs'] = [['ok', 'Принят', 20, True]]
        self.has(self.errs(m), 'ни от одного входа не достигается конец')

    def test_new_passport_rules(self):
        base = {'code': 'ОП-033', 'title': 'Новая', 'stage': 'С1', 'max_stage': 'С2', 'owner': 'АРХ.руководитель'}

        def with_op(**kw):
            def m(d):
                d['new_operations'] = [dict(base, **kw)]
                d['steps'][0]['op'] = 'ОП-033'
            return self.errs(m)[0]
        self.assertEqual(with_op(), [])
        self.has(with_op(owner='НКС.помощник'), 'владелец НКС.помощник — не роль человека')
        self.has(with_op(stage='С3', max_stage='С1'), 'ступень С3 выше наибольшей С1')
        self.has(with_op(stage='С5'), 'ступень С1, С2, С3 или С4')
        self.has(with_op(title=' '), 'нужно название')
        self.has(with_op(code='ОП-33'), 'код пишется как ОП-001')
        self.has(with_op(version='1'), 'версия — целое число')

    def test_new_passport_taken_number(self):
        def m(d):
            d['new_operations'] = [{'code': 'ОП-002', 'title': 'x', 'stage': 'С1', 'owner': 'АРХ.руководитель'}]
        self.has(self.errs(m), 'паспорт ОП-002@1 уже есть в картотеке')

    def test_disabled_roles_skipped(self):
        import tempfile
        with tempfile.TemporaryDirectory() as t:
            f = os.path.join(t, 'r.txt')
            with open(f, 'w', encoding='utf-8') as h:
                h.write('- НКС.диспетчер · человек [выключена]\n- НКС.помощник · агент · наблюдатель\n')
            self.assertEqual(card.load_roles(f), {'НКС.помощник': 'агент'})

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
