#!/usr/bin/env python3
"""Карточка процесса по стандарту картотеки Studio (SP-45 40, версия 2; D-0186, D-0187; T-1489).

Три команды, без сети и без записи вне указанного файла:
  card.py build   черновик.json [карточка.json]  — черновик в короткой записи → карточка (JSON для set_process) + проверка
  card.py check   карточка.json [--roles роли.json] — проверка карточки по разделу 7 стандарта (то же, что проверит база, кроме справочника)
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
HUMAN_ONLY = {'Т2', 'Т3'}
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
    ops = dict(ops or load_ops())
    for o in draft.get('new_operations', []):
        ops[o['code']] = dict(o, version=o.get('version', 1))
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
    steps, used = [], []
    for s in draft['steps']:
        d = dict(code=sc(code, s['n']), title=s['title'])
        if 'end' in s:
            d.update(kind='end', outcome=s['end'])
        elif 'split' in s:
            d.update(kind='split', branches=[sc(code, b) for b in s['split']])
        elif 'join' in s:
            d.update(kind='join', next=sc(code, s['join']))
        else:
            op = s['op'].split('@')[0]
            if op not in used:
                used.append(op)
            ver = ops[op]['version'] if op in ops else 1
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
            d.update(kind='task', operation='%s@%d' % (op, ver), role=s['role'], function=fn, decision=decision)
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
    operations = [ops[c] for c in sorted(used) if c in ops]
    return dict(process=proc, steps=steps, operations=operations)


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
            d['op'] = s['operation'].split('@')[0]
            d['role'] = s['role']
            dec = s.get('decision') or {}
            d['decision'] = {dec['kind']: dec.get('approval_kind')} if dec.get('kind') == 'утверждение' else dec.get('kind', 'нет')
            d['fn'] = s.get('function')
            d['outs'] = [[o['code'], o['text'], n(o['next'])] + ([True] if o.get('return') else []) for o in s.get('outcomes', [])]
            if s.get('timeouts'):
                d['timeouts'] = [[t['code'], t['after'], t['from'], n(t['next'])] for t in s['timeouts']]
            if s.get('on_error'):
                d['on_error'] = n(s['on_error']['next'])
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
    new = [o for o in card.get('operations', []) if o['code'] not in known]
    r = dict(process=dp, steps=out)
    if new:
        r['new_operations'] = new
    return r


# ---------------------------------------------------------------- проверка (раздел 7 стандарта)
def check(card, roles=None):
    """roles: None или {роль: исполнитель} из get_roles. Возвращает (ошибки, замечания)."""
    err, warn = [], []
    p, steps = card.get('process') or {}, card.get('steps') or []
    ops = {'%s@%s' % (o['code'], o['version']): o for o in card.get('operations', [])}
    for f in ('code', 'title', 'env', 'area', 'version', 'owner', 'trigger', 'result', 'start', 'participants', 'metrics'):
        if p.get(f) in (None, '', []):
            err.append('процесс: нет поля %s' % f)
    if p.get('env') not in ENVS:
        err.append('процесс: среда не из списка')
    if p.get('area') not in AREAS:
        err.append('процесс: область не из списка')
    if p.get('status') == 'утверждена' and not p.get('approved_by'):
        err.append('процесс: утверждена без ссылки на утверждение')
    for t in [p.get('trigger')] + list(p.get('triggers') or []):
        if t and t.get('event') not in EVENTS:
            err.append('процесс: событие %s не из закрытого списка док. 12' % t.get('event'))
    if not p.get('acceptor_role'):
        warn.append('процесс: принимающий не назван')
    human = lambda r: roles.get(r) == 'человек' if roles is not None else ('программа' not in r and 'помощник' not in r)
    def role_ok(where, r):
        if roles is not None and r not in roles:
            err.append('%s: роль %s не из справочника' % (where, r))
    for x in p.get('participants', []):
        role_ok('участник', x.get('role'))
        if x.get('function') not in FUNCS:
            err.append('участник: функция %s не из списка' % x.get('function'))
    if p.get('acceptor_role'):
        role_ok('принимающий', p['acceptor_role'])
        if not human(p['acceptor_role']):
            err.append('процесс: принимающий %s не человек' % p['acceptor_role'])
    codes = [s.get('code') for s in steps]
    if len(codes) != len(set(codes)):
        err.append('коды шагов повторяются')
    by = {s.get('code'): s for s in steps}
    starts = [p.get('start')] + [t.get('start') for t in p.get('triggers') or []]
    for st in starts:
        if st not in by:
            err.append('вход указывает на несуществующий шаг %s' % st)
        elif by[st].get('kind') == 'end':
            err.append('вход указывает на конец %s' % st)
    nxt = {}
    for s in steps:
        c, k = s.get('code'), s.get('kind')
        if not re.fullmatch(re.escape(str(p.get('code'))) + r'\.\d{2}', str(c)):
            err.append('%s: код не вида <процесс>.NN' % c)
        if not s.get('title'):
            err.append('%s: нет названия' % c)
        if k == 'end':
            if s.get('outcome') not in ('done', 'cancelled'):
                err.append('%s: у конца нет исхода done или cancelled' % c)
            nxt[c] = []
            continue
        if k == 'split':
            b = s.get('branches') or []
            if len(b) < 2:
                err.append('%s: у развилки меньше двух веток' % c)
            nxt[c] = list(b)
        elif k == 'join':
            if not s.get('next'):
                err.append('%s: у слияния нет next' % c)
            nxt[c] = [s.get('next')]
        elif k == 'task':
            if 'branches' in s or 'next' in s:
                err.append('%s: у задачи нет полей branches и next' % c)
            role_ok(c, s.get('role'))
            if not s.get('role'):
                err.append('%s: нет роли' % c)
            if s.get('function') not in FUNCS:
                err.append('%s: функция не из списка' % c)
            if s.get('operation') not in ops:
                err.append('%s: паспорт %s не найден в operations' % (c, s.get('operation')))
            dec = s.get('decision') or {}
            if dec.get('kind') not in DECISIONS:
                err.append('%s: вид решения не из списка' % c)
            if dec.get('kind') == 'утверждение':
                ak = dec.get('approval_kind')
                if not ak:
                    warn.append('%s: утверждение без вида из док. 14' % c)
                if not human(s.get('role', '')):
                    err.append('%s: утверждение ставит не человек' % c)
            outs = s.get('outcomes') or []
            if not outs:
                err.append('%s: нет исходов' % c)
            tos = s.get('timeouts') or []
            oc = [o.get('code') for o in outs] + [t.get('code') for t in tos]
            if len(oc) != len(set(oc)):
                err.append('%s: коды исходов повторяются' % c)
            for t in tos:
                if not AFTER.fullmatch(str(t.get('after'))):
                    err.append('%s: срок %s не вида 15m, 24h, 2d, 10wd' % (c, t.get('after')))
                if t.get('from') not in FROM:
                    err.append('%s: срок считается не от step_start или first_request' % c)
            nxt[c] = [o.get('next') for o in outs + tos] + ([s['on_error'].get('next')] if s.get('on_error') else [])
        else:
            err.append('%s: вид шага %s не из списка' % (c, k))
            nxt[c] = []
        for x in nxt[c]:
            if x not in by:
                err.append('%s: переход на несуществующий шаг %s' % (c, x))
            if x == c:
                err.append('%s: шаг ведёт сам в себя' % c)
    for o in card.get('operations', []):
        if o.get('stage') not in STAGES:
            err.append('%s: ступень не из списка' % o.get('code'))
        if not o.get('max_stage'):
            warn.append('%s: наибольшая ступень не утверждена' % o.get('code'))
    seen, todo = set(), [s for s in starts if s in by]
    while todo:
        c = todo.pop()
        if c in seen or c not in by:
            continue
        seen.add(c)
        todo.extend(nxt.get(c, []))
    for c in codes:
        if c not in seen:
            err.append('%s: шаг недостижим ни от одного входа' % c)
    if not any(by[c].get('kind') == 'end' for c in seen):
        err.append('ни от одного входа не достигается конец')
    return err, warn


def summary(card):
    t = [s for s in card['steps'] if s.get('kind') == 'task']
    return 'шагов-задач: %d, развилок и слияний: %d, концов: %d, исходов: %d, сроков: %d, паспортов: %d' % (
        len(t), sum(s.get('kind') in ('split', 'join') for s in card['steps']),
        sum(s.get('kind') == 'end' for s in card['steps']), sum(len(s.get('outcomes', [])) for s in t),
        sum(len(s.get('timeouts', [])) for s in t), len(card.get('operations', [])))


def report(card, roles=None):
    err, warn = check(card, roles)
    print(summary(card))
    print('ошибок: %d' % len(err))
    for e in err:
        print('  ОШИБКА', e)
    print('замечаний: %d' % len(warn))
    for w in warn:
        print('  замечание', w)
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
    """get_roles, сохранённый как JSON: список {role, performer} или словарь {роль: исполнитель}."""
    r = read(path)
    if isinstance(r, dict):
        return r
    return {x.get('role') or x.get('code'): x.get('performer') or x.get('kind') for x in r}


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
        if not out:
            return 0
    return report(card, roles)


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
