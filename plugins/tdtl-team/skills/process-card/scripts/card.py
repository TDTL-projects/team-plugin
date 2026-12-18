#!/usr/bin/env python3
"""Карточка процесса по стандарту картотеки Studio (SP-45 40, версия 2; D-0186, D-0187; T-1489).

Три команды, без сети и без записи вне указанного файла:
  card.py build   черновик.json [карточка.json]  — черновик → карточка (JSON для set_process; без файла — в вывод) + проверка
  card.py check   карточка.json [--roles роли.txt] — проверка правило за правилом как в базе (process_check, миграции 0098/0102);
                  без --roles роли со справочником не сверяются (замечание), паспорта — по operations.json и new_operations
  card.py draft   карточка.json [черновик.json]  — обратно: карточка из картотеки → короткая запись для правки

Короткая запись (черновик) — см. SKILL.md, раздел «Черновик». Паспорта операций берутся из operations.json рядом
(выгрузка картотеки 18.12.2026, ОП-001–032); новый паспорт — в черновике, поле new_operations.
Код возврата: 0 — ошибок нет (замечания допустимы), 1 — есть ошибки, 2 — неверный вызов.
"""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ENVS = {'СТД', 'ФАБ', 'АРХ', 'НКС', 'ОРД', 'ОБЩ'}
AREAS = {'разработка', 'бизнес'}
FUNCS = {'заказчик', 'ответственный', 'проверяющий', 'утверждающий', 'принимающий', 'владелец', 'наблюдатель'}
DECISIONS = {'нет', 'вердикт', 'утверждение', 'приёмка'}
# Закрытый список событий док. 12 (как принимает база, миграции 0098/0102)
EVENTS = {'created', 'queued', 'started', 'handoff', 'stopped', 'answered', 'wait_set', 'waiting', 'resumed', 'attempt_ended',
          'verdict', 'approval', 'released', 'merged', 'deployed', 'rolled_back', 'acceptance', 'cancelled', 'overdue', 'reminded',
          'spend', 'rules_changed', 'measurement', 'doc_accepted', 'doc_version_added', 'doc_copy_sent'}
STAGES = {'С1', 'С2', 'С3', 'С4'}
AFTER = re.compile(r'[1-9][0-9]{0,4}(m|h|d|wd)')
FROM = {'step_start', 'first_request'}


STEP_KEYS = {'code', 'title', 'kind', 'outcome', 'branches', 'next', 'operation', 'role', 'function', 'decision', 'outcomes',
             'timeouts', 'on_error', 'instruction', 'basis', 'was'}


def sc(code, n):
    return '%s.%02d' % (code, n) if isinstance(n, int) else n


def load_ops():
    with open(os.path.join(HERE, 'operations.json'), encoding='utf-8') as f:
        return {o['code']: o for o in json.load(f)}


# ---------------------------------------------------------------- черновик → карточка
def build(draft, ops=None):
    """В operations идут только новые паспорта из new_operations: известные паспорта картотеки не отправляются,
    иначе загрузка перезапишет их черновики в базе (api_set_process → api_set_passport)."""
    known = ops if ops is not None else load_ops()
    new = [dict(o, version=o.get('version', 1)) for o in draft.get('new_operations', [])]
    ver_of = dict((c, o['version']) for c, o in known.items())
    ver_of.update((o['code'], o['version']) for o in new)
    p = dict(draft['process'])
    code = p['code']
    p.setdefault('env', code.split('-')[0])
    p.setdefault('area', 'разработка' if p['env'] == 'ФАБ' else 'бизнес')
    p.setdefault('version', 1)
    p.setdefault('owner', 'АРХ.руководитель')
    proc = {}
    for k in ('code', 'title', 'env', 'area', 'module', 'version', 'status', 'approved_by', 'owner', 'source'):
        if p.get(k) not in (None, ''):
            proc[k] = p[k]
    proc['participants'] = [dict(role=r, function=f) for r, f in p.get('participants', [])]
    proc['trigger'] = p.get('trigger')
    proc['result'] = p.get('result')
    proc['acceptor_role'] = p.get('acceptor_role')
    proc['metrics'] = [dict(code=m[0], text=m[1], **({'from': m[2]} if len(m) > 2 else {})) for m in p.get('metrics', [])]
    proc['start'] = sc(code, p.get('start'))
    if p.get('triggers'):
        proc['triggers'] = [dict(event=e, start=sc(code, s), text=t) for e, s, t in p['triggers']]
    steps = []
    for s in draft['steps']:
        d = dict(code=sc(code, s['n']), title=s['title'])
        if 'end' in s:
            d.update(kind='end', outcome=s['end'])
        elif 'split' in s:
            d.update(kind='split', branches=[sc(code, b) for b in s['split']])
        elif 'join' in s:
            d.update(kind='join', next=sc(code, s['join']))
        else:
            op, _, ver = s['op'].partition('@')
            ver = int(ver) if ver else ver_of.get(op, 1)
            dec = s.get('decision', 'нет')
            if isinstance(dec, dict):  # {"утверждение": "Т1"} или {"утверждение": null}
                (dk, ak), = dec.items()
                decision = dict(kind=dk)
                if ak:
                    decision['approval_kind'] = ak
            else:
                decision = dict(kind=dec)
            fn = s.get('fn') or {'утверждение': 'утверждающий', 'приёмка': 'принимающий',
                                 'вердикт': 'проверяющий' if proc['env'] == 'ФАБ' else 'ответственный'}.get(decision['kind'], 'ответственный')
            d.update(kind='task', operation='%s@%s' % (op, ver), role=s['role'], function=fn, decision=decision)
            d['outcomes'] = []
            for o in s.get('outs', []):
                x = dict(code=o[0], text=o[1], next=sc(code, o[2]))
                if len(o) > 3 and o[3]:
                    x['return'] = True
                d['outcomes'].append(x)
            if s.get('timeouts'):
                d['timeouts'] = [{'code': c, 'after': a, 'from': f, 'next': sc(code, nx)} for c, a, f, nx in s['timeouts']]
            if s.get('on_error') is not None:
                d['on_error'] = dict(next=sc(code, s['on_error']))
            if s.get('instruction'):
                d['instruction'] = s['instruction']
            if s.get('basis'):
                d['basis'] = s['basis']
        w = dict(s.get('was') or {})
        if s.get('note'):
            w['note'] = s['note']
        if w:
            d['was'] = w
        d.update(s.get('extra') or {})  # прочие поля шага как есть (из card.py draft)
        steps.append(d)
    return dict(process=proc, steps=steps, operations=new)


# ---------------------------------------------------------------- карточка → черновик
def to_draft(card):
    p = card['process']
    code = p['code']
    pre = code + '.'
    n = lambda c: int(c[len(pre):]) if isinstance(c, str) and c.startswith(pre) and c[len(pre):].isdigit() else c
    dp = {}
    for k in ('code', 'title', 'env', 'area', 'module', 'version', 'status', 'approved_by', 'owner', 'source'):
        if k in p:
            dp[k] = p[k]
    dp['participants'] = [[x['role'], x['function']] for x in p.get('participants', [])]
    dp['trigger'] = p.get('trigger')
    dp['result'] = p.get('result')
    dp['acceptor_role'] = p.get('acceptor_role')
    dp['metrics'] = [[m['code'], m['text']] + ([m['from']] if m.get('from') else []) for m in p.get('metrics', [])]
    dp['start'] = n(p.get('start'))
    if p.get('triggers'):
        dp['triggers'] = [[t['event'], n(t['start']), t['text']] for t in p['triggers']]
    out = []
    for s in card['steps']:
        d = dict(n=n(s['code']), title=s['title'])
        k = s.get('kind')
        if k == 'end':
            d['end'] = s.get('outcome')
        elif k == 'split':
            d['split'] = [n(b) for b in s.get('branches', [])]
        elif k == 'join':
            d['join'] = n(s.get('next'))
        else:
            d['op'] = s['operation']
            d['role'] = s['role']
            dec = s.get('decision') or {}
            d['decision'] = {dec['kind']: dec.get('approval_kind')} if dec.get('kind') == 'утверждение' else dec.get('kind', 'нет')
            d['fn'] = s.get('function')
            d['outs'] = [[o['code'], o['text'], n(o['next'])] + ([True] if o.get('return') else []) for o in s.get('outcomes', [])]
            if s.get('timeouts'):
                d['timeouts'] = [[t['code'], t['after'], t['from'], n(t['next'])] for t in s['timeouts']]
            if s.get('on_error') is not None:
                d['on_error'] = n((s['on_error'] or {}).get('next'))
            for k2 in ('instruction', 'basis'):
                if s.get(k2):
                    d[k2] = s[k2]
        if s.get('was'):
            d['was'] = s['was']
        extra = {k: v for k, v in s.items() if k not in STEP_KEYS}
        if extra:
            d['extra'] = extra
        out.append(d)
    known = load_ops()
    new = [o for o in card.get('operations') or [] if known.get(o['code'], {}).get('version') != o.get('version')]
    r = dict(process=dp, steps=out)
    if new:
        r['new_operations'] = new
    return r


# ---------------------------------------------------------------- проверка (раздел 7 стандарта)
def _key(v):
    """Код шага или переход для сравнения: не строка (список, словарь) — текстом, чтобы проверка назвала место, а не упала."""
    return v if v is None or isinstance(v, str) else json.dumps(v, ensure_ascii=False)


def _empty(v):
    return v is None or v == '' or v == [] or v == {}


def check(card, roles=None, known_ops=None):
    """Проверка по функции базы process_check (tl-pm-demo, миграции 0098, 0102), правило за правилом.

    roles: {роль: вид исполнителя} из get_roles (человек, агент, программа, …) или None — тогда роли со справочником
    не сверяются и проверка говорит об этом замечанием. known_ops: паспорта картотеки {код: паспорт};
    по умолчанию operations.json рядом. Возвращает (ошибки, замечания).
    """
    err, warn = [], []
    if not isinstance(card, dict) or not isinstance(card.get('process'), dict) or not isinstance(card.get('steps'), list):
        return ['Запись должна состоять из разделов process и steps'], []
    p, steps = card['process'], card['steps']
    for k in card:
        if k not in ('process', 'steps', 'operations'):
            err.append('запись: недопустимое поле %s (только process, steps, operations)' % k)
    known = known_ops if known_ops is not None else load_ops()
    passports = {'%s@%s' % (o['code'], o['version']): o for o in known.values()}
    known_role = (lambda r: r in roles) if roles is not None else (lambda r: True)
    human = (lambda r: roles.get(r) == 'человек') if roles is not None else (lambda r: True)
    if roles is None:
        warn.append('роли не сверены со справочником (кто человек, кто нет): запусти check с --roles')
    # паспорта в загрузке (api_set_passport и триггер operation_passports_prepare)
    ops_in = card.get('operations')
    if ops_in is not None and not isinstance(ops_in, list):
        err.append('operations — список паспортов')
        ops_in = []
    for o in ops_in or []:
        if not isinstance(o, dict):
            err.append('паспорт — запись с code, version, title, stage, owner')
            continue
        oc, ov = o.get('code'), o.get('version')
        if not isinstance(oc, str) or not re.fullmatch(r'ОП-[0-9]{3}', oc):
            err.append('паспорт %s: код пишется как ОП-001' % oc)
        if not isinstance(ov, int) or isinstance(ov, bool) or not 1 <= ov <= 999999:
            err.append('паспорт %s: версия — целое число от 1' % oc)
        key = '%s@%s' % (oc, ov)
        if key in passports:
            err.append('паспорт %s уже есть в картотеке: загрузка перепишет его черновик — возьмите свободный номер или следующую версию' % key)
        if not str(o.get('title') or '').strip():
            err.append('паспорт %s: нужно название' % oc)
        st, mx = o.get('stage', 'С2'), o.get('max_stage')
        if st not in STAGES or (mx is not None and mx not in STAGES):
            err.append('паспорт %s: ступень С1, С2, С3 или С4' % oc)
        elif mx is not None and st > mx:
            err.append('паспорт %s: ступень %s выше наибольшей %s' % (oc, st, mx))
        ow = o.get('owner')
        if not ow or not (known_role(ow) and human(ow)):
            err.append('паспорт %s: владелец %s — не роль человека из справочника' % (oc, ow))
        passports[key] = o
    # шапка
    for f in ('code', 'title', 'env', 'area', 'version', 'owner', 'trigger', 'result', 'start', 'participants', 'metrics'):
        if _empty(p.get(f)):
            err.append('процесс: нет поля %s' % f)
    if p.get('title') and not str(p['title']).strip():
        err.append('процесс: нет поля title')
    if not isinstance(p.get('trigger'), dict) or not p['trigger'].get('event'):
        err.append('процесс: вход (trigger) — раздел с событием event из закрытого списка')
    elif p['trigger']['event'] not in EVENTS:
        err.append('процесс: события %s нет в закрытом списке док. 12' % p['trigger']['event'])
    if not isinstance(p.get('result'), dict):
        err.append('процесс: результат (result) — раздел с текстом и подтверждением')
    if not isinstance(p.get('participants'), list):
        err.append('процесс: участники — список ролей с функцией')
    if not isinstance(p.get('metrics'), list):
        err.append('процесс: мерила — список')
    if not isinstance(p.get('start'), str):
        err.append('процесс: начало (start) — код шага')
    code = p.get('code')
    if not isinstance(code, str) or not re.fullmatch(r'(СТД|ФАБ|АРХ|НКС|ОРД|ОБЩ)-[0-9]{2,3}', code):
        err.append('процесс: код пишется как «среда-номер»: НКС-05')
        code = '[А-Я]{3}-[0-9]{2,3}'
        code_re = code
    else:
        code_re = re.escape(code)
        if code.split('-')[0] != p.get('env'):
            err.append('процесс: приставка кода %s не совпадает со средой %s' % (code, p.get('env')))
    if p.get('area') not in AREAS:
        err.append('процесс: область «разработка» или «бизнес»')
    v = p.get('version')
    if not isinstance(v, int) or isinstance(v, bool) or not 1 <= v <= 999999:
        err.append('процесс: версия — целое число от 1 до 999999')
    if p.get('env') == 'НКС' and not p.get('module'):
        err.append('процесс: у среды НКС нужен модуль: «ядро» или имя модуля')
    if p.get('env') in ('СТД', 'ФАБ', 'АРХ') and p.get('module'):
        err.append('процесс: у сред СТД, ФАБ и АРХ модуля нет')
    if p.get('owner') and not (known_role(p['owner']) and human(p['owner'])):
        err.append('процесс: владелец %s — не роль человека из справочника' % p['owner'])
    for x in p.get('participants') if isinstance(p.get('participants'), list) else []:
        if not isinstance(x, dict):
            err.append('участник — запись с ролью и функцией')
            continue
        if not known_role(x.get('role')):
            err.append('участник: роли %s нет в справочнике' % x.get('role'))
        if x.get('function') not in FUNCS:
            err.append('участник %s: функция %s не из списка' % (x.get('role'), x.get('function')))
    if not p.get('acceptor_role'):
        warn.append('процесс: принимающий не назван')
    elif not (known_role(p['acceptor_role']) and human(p['acceptor_role'])):
        err.append('процесс: принимающий %s — не роль человека' % p['acceptor_role'])
    if not steps:
        return err + ['в процессе нет шагов'], warn
    codes, ends = [], set()
    for s in steps:
        if not isinstance(s, dict):
            return err + ['шаг — запись с кодом, названием и видом'], warn
        c = _key(s.get('code')) or '?'
        if not re.fullmatch(code_re + r'\.[0-9]{2}', str(c)):
            err.append('%s: код шага не вида <процесс>.NN' % c)
        if c in codes:
            err.append('%s: код шага повторяется' % c)
        codes.append(c)
        if s.get('kind') == 'end':
            ends.add(c)
    if p.get('start') not in codes:
        err.append('процесс: начало %s указывает на шаг, которого нет' % p.get('start'))
    starts = [p.get('start')]
    tr = p.get('triggers')
    if tr is not None:
        if not isinstance(tr, list):
            err.append('процесс: дополнительные входы (triggers) — список')
            tr = []
        for x in tr:
            if not isinstance(x, dict) or not isinstance(x.get('event'), str) or not isinstance(x.get('start'), str):
                err.append('процесс: дополнительный вход — запись с event и start')
                continue
            if x['event'] not in EVENTS:
                err.append('процесс: дополнительный вход: события %s нет в закрытом списке' % x['event'])
            if x['start'] not in codes:
                err.append('процесс: дополнительный вход указывает на шаг %s, которого нет' % x['start'])
            elif x['start'] in ends:
                err.append('процесс: дополнительный вход указывает на конец %s' % x['start'])
            else:
                starts.append(x['start'])
    has = lambda s, *ks: any(s.get(k) is not None for k in ks)
    nxt = {}
    for s in steps:
        c, k = _key(s.get('code')) or '?', s.get('kind')
        nxt[c] = []
        if not str(s.get('title') or '').strip():
            err.append('%s: нет названия шага' % c)
        if k == 'end':
            if has(s, 'outcomes', 'timeouts', 'on_error'):
                err.append('%s: у конца не бывает исходов, сроков и перехода по ошибке' % c)
            if s.get('outcome') not in ('done', 'cancelled'):
                err.append('%s: у конца нужен исход done или cancelled' % c)
            continue
        if k in ('split', 'join'):
            other = 'next' if k == 'split' else 'branches'
            if has(s, 'outcomes', 'timeouts', 'on_error', 'role', 'operation', 'function', 'decision', other):
                err.append('%s: у %s нет исполнителя, решения, исходов, сроков и %s' % (c, 'развилки' if k == 'split' else 'слияния', other))
            if k == 'split':
                b = s.get('branches')
                if not isinstance(b, list) or len(b) < 2:
                    err.append('%s: у развилки нужны хотя бы две ветки' % c)
                    b = b if isinstance(b, list) else []
                seen_b = []
                for n in b:
                    if n in seen_b:
                        err.append('%s: ветка %s повторяется' % (c, n))
                    seen_b.append(n)
                nxt[c] = list(b)
            else:
                nxt[c] = [s.get('next')]
        elif k != 'task':
            err.append('%s: вид шага task, split, join или end' % c)
            continue
        else:
            if has(s, 'branches', 'next'):
                err.append('%s: ветки и next пишутся только у развилки и слияния' % c)
            r = s.get('role')
            if not r or not known_role(r):
                err.append('%s: роли %s нет в справочнике' % (c, r))
            if s.get('function') not in FUNCS:
                err.append('%s: функция %s не из списка' % (c, s.get('function')))
            op = s.get('operation')
            if not isinstance(op, str) or not re.fullmatch(r'ОП-[0-9]{3}@[1-9][0-9]{0,5}', op):
                err.append('%s: паспорт пишется как «ОП-001@1»' % c)
            elif op not in passports:
                err.append('%s: паспорта %s нет в картотеке (operations.json) и в new_operations' % (c, op))
            elif not passports[op].get('max_stage'):
                warn.append('%s: у паспорта %s не утверждена наибольшая ступень' % (c, op))
            dec = s.get('decision') if isinstance(s.get('decision'), dict) else {}
            dk, ak = dec.get('kind'), dec.get('approval_kind')
            if dk not in DECISIONS:
                err.append('%s: вид решения нет, вердикт, утверждение или приёмка' % c)
            elif dk == 'утверждение':
                if ak is None:
                    warn.append('%s: утверждение без вида из док. 14' % c)
                elif not re.fullmatch(r'[А-Я][0-9]{1,2}', str(ak)):
                    err.append('%s: вид утверждения пишется как Т2 или А1, а не %s' % (c, ak))
                if not (known_role(r) and human(r)):
                    err.append('%s: утверждение ставит только человек' % c)
            elif dk == 'приёмка' and not (known_role(r) and human(r)):
                err.append('%s: приёмку ставит только человек' % c)
            if dk != 'утверждение' and ak is not None:
                err.append('%s: вид утверждения указан, а решение не утверждение' % c)
            outs, tos, oe = s.get('outcomes'), s.get('timeouts'), s.get('on_error')
            if not isinstance(outs, list) or not outs:
                err.append('%s: у шага нет исходов' % c)
                outs = outs if isinstance(outs, list) else []
            if tos is not None and not isinstance(tos, list):
                err.append('%s: сроки (timeouts) — список' % c)
                tos = []
            if oe is not None and not isinstance(oe, dict):
                err.append('%s: on_error — раздел с переходом next' % c)
                oe = None
            oc = []
            for o, f in [(o, 'исход') for o in outs] + [(o, 'срок') for o in (tos or [])]:
                if not isinstance(o, dict):
                    err.append('%s: %s — запись с кодом и переходом' % (c, f))
                    continue
                oco = o.get('code')
                if not isinstance(oco, str) or not re.fullmatch(r'[a-z][a-z0-9_]*', oco):
                    err.append('%s: код исхода %s — латиница, цифры и подчёркивание' % (c, oco))
                elif oco in oc:
                    err.append('%s: код исхода %s повторяется' % (c, oco))
                oc.append(oco)
                if f == 'срок':
                    if not isinstance(o.get('after'), str) or not AFTER.fullmatch(o['after']):
                        err.append('%s: срок %s пишется как 15m, 24h, 2d или 10wd' % (c, o.get('after')))
                    if o.get('from') not in FROM:
                        err.append('%s: срок считается от step_start или first_request' % c)
                else:
                    if 'after' in o:
                        err.append('%s: исход %s: срок пишется в timeouts, не в исходах' % (c, oco))
                    if not isinstance(o.get('text'), str) or not o['text'].strip():
                        err.append('%s: у исхода %s нет текста для человека' % (c, oco))
                nxt[c].append(o.get('next'))
            if oe is not None:
                nxt[c].append(oe.get('next'))
        nxt[c] = [_key(x) for x in nxt[c]]
        for x in nxt[c]:
            if x not in codes:
                err.append('%s: переход на шаг %s, которого нет' % (c, x))
            elif x == c:
                err.append('%s: шаг ведёт сам в себя' % c)
    seen, todo = set(), [s for s in starts if s in codes]
    while todo:
        c = todo.pop()
        if c in seen or c not in nxt:
            continue
        seen.add(c)
        todo.extend(nxt[c])
    for c in codes:
        if c not in seen:
            err.append('%s: шаг недостижим ни от одного входа' % c)
    if not seen & ends:
        err.append('ни от одного входа не достигается конец')
    return err, warn


def summary(card):
    t = [s for s in card['steps'] if s.get('kind') == 'task']
    return 'шагов-задач: %d, развилок и слияний: %d, концов: %d, исходов: %d, сроков: %d, паспортов: %d' % (
        len(t), sum(s.get('kind') in ('split', 'join') for s in card['steps']),
        sum(s.get('kind') == 'end' for s in card['steps']), sum(len(s.get('outcomes', [])) for s in t),
        sum(len(s.get('timeouts', [])) for s in t), len(card.get('operations', [])))


def report(card, roles=None, out=None):
    out = out or sys.stdout
    err, warn = check(card, roles)
    print(summary(card), file=out)
    print('ошибок: %d' % len(err), file=out)
    for e in err:
        print('  ОШИБКА', e, file=out)
    print('замечаний: %d' % len(warn), file=out)
    for w in warn:
        print('  замечание', w, file=out)
    return 1 if err else 0


def read(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def write(obj, path):
    text = json.dumps(obj, ensure_ascii=False, indent=1)
    if path:
        with open(path, 'w', encoding='utf-8') as f:
            f.write(text + '\n')
    else:
        print(text)


def load_roles(path):
    """Справочник ролей: вывод get_roles как есть (строки «- роль · вид · функции»), словарь {роль: вид} в JSON
    или список {role, kind} в JSON."""
    with open(path, encoding='utf-8') as f:
        text = f.read()
    try:
        r = json.loads(text)
    except ValueError:
        r = {}
        for line in text.splitlines():
            if '[выключена]' in line:  # база знает только включённые роли (app_role_known)
                continue
            parts = [x.strip() for x in line.strip().lstrip('-').split('·')]
            if len(parts) >= 2 and '.' in parts[0]:
                r[parts[0]] = parts[1]
        return r
    if isinstance(r, dict):
        return r
    return {x.get('role') or x.get('code'): x.get('kind') or x.get('performer') for x in r}


def main(argv):
    if len(argv) < 2 or argv[0] not in ('build', 'check', 'draft'):
        print(__doc__)
        return 2
    cmd, src = argv[0], argv[1]
    rest = argv[2:]
    roles = None
    if '--roles' in rest:
        i = rest.index('--roles')
        roles = load_roles(rest[i + 1])
        rest = rest[:i] + rest[i + 2:]
    out = rest[0] if rest else None
    if cmd == 'draft':
        write(to_draft(read(src)), out)
        return 0
    card = build(read(src)) if cmd == 'build' else read(src)
    if cmd == 'build':
        write(card, out)
    return report(card, roles, sys.stderr if cmd == 'build' and not out else sys.stdout)


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
