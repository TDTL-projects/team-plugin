#!/usr/bin/env python3
"""Схема BPMN (.bpmn из Camunda Modeler или bpmn.io) → сырые шаги для карточки процесса (T-1489).

  bpmn_steps.py схема.bpmn [сырые.json]

Ничего не решает за человека: только переписывает схему в список. Роли, паспорта ОП и коды исходов подбирает
Claude по SKILL.md, шаг 3. Без сети, файлы только читает (и пишет один выходной, если он назван).

Выход: {"source": имя файла, "pools": [...], "lanes": [{id, name}], "nodes": [{id, type, name, lane, out: [{to, name}],
"in": число входов, "boundary": [{id, type, name, timer, to}]}], "unreachable": [...], "notes": [...]}
type: task (любая задача), start, end, xor (исключающий шлюз), and (параллельный), or (включающий), event (промежуточное),
subprocess, other.
"""
import json, os, sys
import xml.etree.ElementTree as ET

TASKS = {'task', 'userTask', 'serviceTask', 'scriptTask', 'manualTask', 'sendTask', 'receiveTask', 'businessRuleTask', 'callActivity'}
KIND = {'startEvent': 'start', 'endEvent': 'end', 'exclusiveGateway': 'xor', 'eventBasedGateway': 'xor',
        'parallelGateway': 'and', 'inclusiveGateway': 'or', 'complexGateway': 'or',
        'intermediateCatchEvent': 'event', 'intermediateThrowEvent': 'event', 'subProcess': 'subprocess'}


def local(tag):
    return tag.rsplit('}', 1)[-1]


def clean(s):
    return ' '.join((s or '').split())


def parse(path):
    root = ET.parse(path).getroot()
    pools, lanes, lane_of, nodes, flows, bounds, notes = [], [], {}, {}, [], [], []
    for el in root.iter():
        t = local(el.tag)
        if t == 'participant':
            pools.append(clean(el.get('name')))
        elif t == 'lane':
            lanes.append(dict(id=el.get('id'), name=clean(el.get('name'))))
            for ref in el:
                if local(ref.tag) == 'flowNodeRef' and ref.text:
                    lane_of[ref.text.strip()] = clean(el.get('name'))
    for proc in root.iter():
        if local(proc.tag) not in ('process', 'subProcess'):
            continue
        for el in proc:
            t = local(el.tag)
            i = el.get('id')
            if t == 'sequenceFlow':
                flows.append((el.get('sourceRef'), el.get('targetRef'), clean(el.get('name'))))
            elif t == 'boundaryEvent':
                timer = None
                kind = 'event'
                for d in el:
                    if local(d.tag) == 'timerEventDefinition':
                        kind = 'timer'
                        for x in d:
                            if x.text:
                                timer = x.text.strip()
                    elif local(d.tag) == 'errorEventDefinition':
                        kind = 'error'
                bounds.append(dict(id=i, type=kind, name=clean(el.get('name')), timer=timer, on=el.get('attachedToRef')))
                nodes[i] = dict(id=i, type='boundary', name=clean(el.get('name')), lane=None)
            elif t in TASKS or t in KIND:
                nodes[i] = dict(id=i, type='task' if t in TASKS else KIND[t], name=clean(el.get('name')), lane=lane_of.get(i))
            elif t == 'textAnnotation':
                txt = ''.join(x.text or '' for x in el if local(x.tag) == 'text')
                if txt.strip():
                    notes.append(clean(txt))
            elif t not in ('laneSet', 'association', 'dataObject', 'dataObjectReference', 'dataStoreReference',
                           'extensionElements', 'documentation', 'incoming', 'outgoing'):
                if i:
                    nodes[i] = dict(id=i, type='other', name=clean(el.get('name')), lane=lane_of.get(i), bpmn=t)
    for n in nodes.values():
        n['out'], n['in'] = [], 0
    for a, b, name in flows:
        if a in nodes:
            nodes[a]['out'].append(dict(to=b, name=name))
        if b in nodes:
            nodes[b]['in'] += 1
    for b in bounds:
        host = nodes.get(b['on'])
        if host is None:
            continue
        host.setdefault('boundary', []).append(dict(id=b['id'], type=b['type'], name=b['name'], timer=b['timer'],
                                                    to=[o['to'] for o in nodes[b['id']]['out']]))
    starts = [n['id'] for n in nodes.values() if n['type'] == 'start'] or \
        [n['id'] for n in nodes.values() if n['in'] == 0 and n['type'] != 'boundary']
    seen, todo = set(), list(starts)
    while todo:
        c = todo.pop()
        if c in seen or c not in nodes:
            continue
        seen.add(c)
        todo.extend(o['to'] for o in nodes[c]['out'])
        todo.extend(t for b in nodes[c].get('boundary', []) for t in b['to'])
    out = [n for n in nodes.values() if n['type'] != 'boundary']
    return dict(source=os.path.basename(path), pools=pools, lanes=lanes, nodes=out,
                unreachable=sorted(i for i in nodes if i not in seen and nodes[i]['type'] != 'boundary'), notes=notes)


def main(argv):
    if not argv:
        print(__doc__)
        return 2
    r = parse(argv[0])
    text = json.dumps(r, ensure_ascii=False, indent=1)
    if len(argv) > 1:
        with open(argv[1], 'w', encoding='utf-8') as f:
            f.write(text + '\n')
    else:
        print(text)
    c = {}
    for n in r['nodes']:
        c[n['type']] = c.get(n['type'], 0) + 1
    print('дорожек: %d, узлов: %s, недостижимых: %d' % (len(r['lanes']), c, len(r['unreachable'])), file=sys.stderr)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
