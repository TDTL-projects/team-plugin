// node .github/merge-gate/test_merge_gate.mjs - T-1515: допуск Studio для team-plugin (чистые функции, сеть подменена).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONTEXT, callGate, gateState, needReview, needYes, taskOf } from './merge_gate.mjs';

const SHA = 'c'.repeat(40);
const f = (filename, previous_filename) => ({ filename, previous_filename });
const answer = (status, data) => async () => new Response(typeof data === 'string' ? data : JSON.stringify(data), { status });

// need_review по стоп-списку CLAUDE.md
for (const p of ['plugins/tdtl-team/skills/asterion/SKILL.md', 'plugins/tdtl-team/skills/munin/x.md', 'plugins/tdtl-team/skills/take-task/steps.md',
  'plugins/tdtl-team/skills/dedal-dev/scripts/gate.mjs', 'plugins/tdtl-team/agents/reviewer.md', 'plugins/tdtl-team/agents/spec-tests.md',
  '.github/workflows/ci.yml', 'plugins/tdtl-team/hooks/hooks.json', '.claude-plugin/marketplace.json', 'plugins/tdtl-team/.mcp.json', 'CLAUDE.md'])
  assert.equal(needReview([f(p)]).need, true, p);
for (const p of ['plugins/tdtl-team/skills/pm/SKILL.md', 'README.md', 'plugins/tdtl-team/agents/dev-tester.md', 'specs/T-0001/spec.md'])
  assert.equal(needReview([f(p)]).need, false, p);
assert.equal(needReview([f('plugins/tdtl-team/skills/pm/old.md', 'plugins/tdtl-team/skills/asterion/old.md')]).need, true, 'переименование из-под правила');

// need_yes (T-1629, D-0209): кнопка - только права и программы слияния; всё, что ждёт кнопку, ждёт и вердикт
for (const p of ['.github/workflows/ci.yml', '.github/workflows/test_deploy.yml', '.github/workflows/test_x.yaml', '.github/workflows/test_x.mjs', '.github/actions/a/test_b/action.yml', '.github/merge-gate/test_run.sh', '.github/CODEOWNERS', '.github/merge-gate/merge_gate.mjs', '.github/system-release/bump.mjs', 'plugins/tdtl-team/hooks/hooks.json',
  '.claude-plugin/marketplace.json', 'plugins/tdtl-team/.mcp.json', '.claude/settings.json', '.claude/settings.local.json',
  'plugins/tdtl-team/skills/take-task/scripts/gate.mjs', 'plugins/tdtl-team/skills/take-task/scripts/lane.mjs', 'plugins/tdtl-team/skills/dedal-dev/scripts/label-gate.mjs']) {
  assert.equal(needYes([f(p)]), true, p); assert.equal(needReview([f(p)]).need, true, `вердикт: ${p}`);
}
for (const p of ['plugins/tdtl-team/skills/asterion/SKILL.md', 'plugins/tdtl-team/skills/munin/x.md', 'plugins/tdtl-team/skills/take-task/steps.md', 'plugins/tdtl-team/skills/dedal-dev/wave.md',
  'plugins/tdtl-team/skills/take-task/scripts/test_gate.mjs', '.github/merge-gate/test_merge_gate.mjs', 'plugins/tdtl-team/agents/reviewer.md', 'CLAUDE.md', 'README.md'])
  assert.equal(needYes([f(p)]), false, p);
assert.equal(needYes([f('plugins/tdtl-team/old.json', 'plugins/tdtl-team/hooks/hooks.json')]), true, 'увести хук переименованием нельзя');
assert.equal(needYes([]), false);

// success - только allowed === true на тот же SHA без блокеров
assert.equal(gateState({ allowed: true, blockers: [], checks: [] }, SHA).state, 'success');
assert.equal(gateState({ allowed: true, blockers: ['x'] }, SHA).state, 'pending');
assert.equal(gateState({ allowed: 'yes' }, SHA).state, 'failure');
assert.equal(gateState({ allowed: true, sha: 'd'.repeat(40), blockers: [] }, SHA).state, 'failure');
assert.equal(gateState({ allowed: false, checks: [{ status: 'waiting' }], blockers: ['проверка идёт'] }, SHA).state, 'pending');
assert.equal(gateState({ allowed: false, checks: [{ status: 'rejected' }], blockers: ['ослаблена'] }, SHA).state, 'failure');

const body = { repo: 'team-plugin', pr: 9, sha: SHA, need_review: true, need_yes: true, task_id: 'T-1515' };
let calls = 0;
const g0 = await callGate({ url: 'https://x', key: '', body, fetch: async () => { calls++; } });
assert.equal(g0.state, 'pending'); assert.match(g0.description, /нет ключа Studio/); assert.equal(calls, 0);
assert.equal((await callGate({ url: 'https://x', key: 'k', body, fetch: async () => { throw new TypeError('dns'); } })).state, 'failure');
assert.equal((await callGate({ url: 'https://x', key: 'k', body, fetch: answer(502, {}) })).state, 'failure');
assert.equal((await callGate({ url: 'https://x', key: 'k', body, fetch: answer(200, 'html') })).state, 'failure');
let seen;
const ok = await callGate({ url: 'https://x/verdicts', key: 'секрет', body, fetch: async (u, i) => { seen = { u, i }; return new Response(JSON.stringify({ allowed: true, blockers: [], checks: [] })); } });
assert.equal(ok.state, 'success');
assert.equal(seen.u, 'https://x/verdicts?gate=1'); assert.equal(seen.i.method, 'POST'); assert.equal(seen.i.headers['x-verdicts-key'], 'секрет');
assert.deepEqual(JSON.parse(seen.i.body), body); assert.ok(!seen.i.body.includes('секрет'));
// нужна проверка, а номера задачи нет - pending без звонка в Studio; проверка не нужна - номер не обязателен
let noTask = 0;
const gN = await callGate({ url: 'https://x', key: 'k', body: { ...body, task_id: undefined }, fetch: async () => { noTask++; return new Response(JSON.stringify({ allowed: true, blockers: [], checks: [] })); } });
assert.equal(gN.state, 'pending'); assert.equal(gN.allowed, false); assert.match(gN.description, /нет номера задачи T-/); assert.equal(noTask, 0);
const gN2 = await callGate({ url: 'https://x', key: 'k', body: { ...body, need_review: false, need_yes: false, task_id: undefined }, fetch: async () => { noTask++; return new Response(JSON.stringify({ allowed: true, blockers: [], checks: [] })); } });
assert.equal(gN2.state, 'success'); assert.equal(noTask, 1);
assert.equal(taskOf('claude/T-1515-w1', ''), 'T-1515'); assert.equal(taskOf('main', 'T-0042 Что-то'), 'T-0042'); assert.equal(taskOf('x', 'y'), null);
assert.equal(CONTEXT, 'Studio: допуск');

// сценарий: pull_request_target и кнопка, код только из main, права узкие
const wf = readFileSync(new URL('../workflows/merge-gate.yml', import.meta.url), 'utf8');
for (const t of ['pull_request_target:', 'workflow_dispatch:', 'statuses: write', 'contents: read', 'pull-requests: read', 'ref: main', '.github/merge-gate/merge_gate.mjs', 'TRACKER_VERDICTS_KEY'])
  assert.ok(wf.includes(t), `merge-gate.yml: нет ${t}`);
assert.ok(!/contents: write|pull-requests: write|actions: write/.test(wf), 'лишние права');
assert.ok(!/pull_request\.head\.(sha|ref)/.test(wf), 'checkout ветки PR');
console.log('merge_gate: ok');
