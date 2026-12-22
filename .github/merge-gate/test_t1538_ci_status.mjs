// node .github/merge-gate/test_t1538_ci_status.mjs - T-1538: «Studio: допуск» = Studio + CI, пересчёт сам по концу CI.
// Чистые headStatus и skipStatus; сценарий merge-gate.yml проигрывается по событию: условие и env считаются из текста, шаги run идут
// в bash с подменённой сетью (fetch и gh) - видно, какой статус куда ушёл. Нужны bash и jq (есть на ubuntu-latest). Спека - specs/T-1538/spec.md.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import * as M from './merge_gate.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SELF = '.github/merge-gate/test_t1538_ci_status.mjs';
const HEAD = 'a'.repeat(40), OLD = 'b'.repeat(40), KEY = 'kluch-studio-1538';
const GATE_JOB = 'Studio — допуск', CONTEXT = 'Studio: допуск';

// ---------- YAML сценариев: отображения, списки, [a, b], блоки | и > ----------
function yaml(text) {
  const L = text.replace(/\r/g, '').split('\n');
  let i = 0;
  const pad = (l) => l.search(/\S/);
  const skip = () => { while (i < L.length && /^\s*(#|$)/.test(L[i])) i++; return i < L.length; };
  const scalar = (s) => {
    const q = s.match(/^(["'])(.*)\1\s*(#.*)?$/);
    if (q) return q[2];
    s = s.replace(/\s+#.*$/, '').trim();
    return /^\[.*\]$/.test(s) ? s.slice(1, -1).split(',').map((x) => scalar(x.trim())).filter((x) => x !== '') : s;
  };
  const block = (ind, folded) => {
    const out = [];
    while (i < L.length && (L[i].trim() === '' || pad(L[i]) > ind)) out.push(L[i++]);
    const cut = pad(out.find((l) => l.trim()) ?? '');
    return out.map((l) => l.slice(cut)).join(folded ? ' ' : '\n').trimEnd() + (folded ? '' : '\n');
  };
  const node = (ind) => (L[i].slice(ind).startsWith('- ') ? seq(ind) : map(ind));
  function seq(ind) {
    const out = [];
    while (skip() && pad(L[i]) === ind && L[i].slice(ind).startsWith('- ')) {
      const rest = L[i].slice(ind + 2);
      if (/^[\w-]+:(\s|$)/.test(rest)) { L[i] = ' '.repeat(ind + 2) + rest; out.push(map(ind + 2)); } else { out.push(scalar(rest)); i++; }
    }
    return out;
  }
  function map(ind) {
    const out = {};
    while (skip() && pad(L[i]) === ind) {
      const m = L[i].slice(ind).match(/^([\w-]+):(?:\s+(.*))?$/);
      if (!m) throw new Error(`не разобрал строку сценария: ${L[i]}`);
      i++;
      const v = (m[2] ?? '').replace(/^#.*$/, '');
      if (/^[|>][+-]?$/.test(v)) out[m[1]] = block(ind, v[0] === '>');
      else if (v) out[m[1]] = scalar(v);
      else out[m[1]] = skip() && (pad(L[i]) > ind || (pad(L[i]) === ind && L[i].slice(ind).startsWith('- '))) ? node(pad(L[i])) : null;
    }
    return out;
  }
  skip();
  return node(pad(L[i]));
}
const text = (p) => readFileSync(join(ROOT, p), 'utf8');
const gateYml = () => yaml(text('.github/workflows/merge-gate.yml'));
const ciYml = () => yaml(text('.github/workflows/ci.yml'));
const gateJob = (wf) => {
  const job = Object.values(wf.jobs).find((j) => j.name === GATE_JOB);
  assert.ok(job, `нет job «${GATE_JOB}»: по этому имени он исключён из счёта`);
  return job;
};

// ---------- выражения GitHub: пустое и отсутствующее - '' ----------
function expr(code, ctx) {
  const js = code.split(/('[^']*')/).map((p, k) => (k % 2 ? p : p.replace(/\bnull\b/g, "''")
    .replace(/\b(github|inputs|secrets)((?:\.[\w-]+|\[\d+\])+)/g, (_, r, path) =>
      `(${r}${path.replace(/\.([\w-]+)|\[(\d+)\]/g, (x, name, n) => `?.[${name ? JSON.stringify(name) : n}]`)} ?? '')`))).join('');
  return new Function('github', 'inputs', 'secrets', 'failure', 'cancelled', 'always', 'success', `return (${js});`)(
    ctx.github, ctx.inputs, ctx.secrets, () => ctx.failed, () => false, () => true, () => !ctx.failed);
}
const fill = (s, ctx) => String(s ?? '').replace(/\$\{\{([\s\S]+?)\}\}/g, (_, c) => String(expr(c.trim(), ctx)));
const cond = (s, ctx) => (s === undefined ? true : Boolean(expr(String(s).trim().replace(/^\$\{\{([\s\S]+)\}\}$/, '$1'), ctx)));

// ---------- события ----------
const ctxOf = (event_name, event, runId = 700) => ({ failed: false, inputs: event.inputs ?? {}, secrets: { TRACKER_VERDICTS_KEY: KEY },
  github: { event_name, event, run_id: runId, token: 'token-actions', repository: 'TDTL-projects/team-plugin', server_url: 'https://github.example', ref: 'refs/heads/main' } });
const ciEnd = ({ sha = HEAD, prs = [9], branch = 'claude/T-9000-x', conclusion = 'success', runId } = {}) =>
  ctxOf('workflow_run', { action: 'completed', workflow_run: { head_sha: sha, head_branch: branch, conclusion, event: 'pull_request', pull_requests: prs.map((number) => ({ number })) } }, runId);
const button = (pr = 9, runId) => ctxOf('workflow_dispatch', { inputs: { pr: String(pr) } }, runId);
const opened = (pr = 9, runId) => ctxOf('pull_request_target', { action: 'opened', pull_request: { number: pr } }, runId);

// ---------- проверки головы PR, как их отдаёт GitHub ----------
const suite = (id, status = 'completed', conclusion = status === 'completed' ? 'success' : null, app = 'github-actions') => ({ id, status, conclusion, app: { slug: app } });
let nextRun = 5000;
const run = (suiteId, name, conclusion = 'success', app = 'github-actions') =>
  ({ id: nextRun++, name, status: conclusion === null ? 'in_progress' : 'completed', conclusion, app: { slug: app }, check_suite: { id: suiteId } });
const STRANGERS = ['vercel', 'sentry', 'sonarqubecloud', 'cursor', 'claude'].map((a, k) => suite(1 + k, 'queued', null, a));
const GREEN = { suites: [...STRANGERS, suite(100)], runs: [run(100, 'checks')] };
const GOING = { suites: [...STRANGERS, suite(100, 'in_progress')], runs: [run(100, 'checks', null)] };
const RED = { suites: [...STRANGERS, suite(100, 'completed', 'failure')], runs: [run(100, 'checks', 'failure')] };

const allow = { allowed: true, state: 'success', description: 'допуск есть', blockers: [] };
const waits = (b) => ({ allowed: false, state: 'pending', description: b, blockers: [b] });
const denies = (b) => ({ allowed: false, state: 'failure', description: b, blockers: [b] });
const status = (gate, ci) => {
  assert.equal(typeof M.headStatus, 'function', 'в merge_gate.mjs нет headStatus(gate, suites, runs)');
  return M.headStatus(gate, ci.suites, ci.runs);
};

// ---------- запуск сценария ----------
const tmp = mkdtempSync(join(tmpdir(), 't1538-'));
after(() => rmSync(tmp, { recursive: true, force: true }));
const FAKE = String.raw`
import { appendFileSync, readFileSync } from 'node:fs';
const S = () => JSON.parse(readFileSync(process.env.FAKE_STATE, 'utf8'));
const log = (x) => appendFileSync(process.env.FAKE_LOG, JSON.stringify(x) + '\n');
export function github(method, path, body) {
  const s = S(), u = new URL(path, 'https://api.github.com/'), p = u.pathname.replace('/repos/TDTL-projects/team-plugin', '');
  log({ to: 'github', method, path: p, body });
  if (s.broken && p.endsWith(s.broken)) return [500, { message: 'сломано' }];
  const page = (list) => { const n = Number(u.searchParams.get('per_page') ?? 30), k = Number(u.searchParams.get('page') ?? 1); return list.slice((k - 1) * n, k * n); };
  if (method === 'GET' && p === '/pulls/' + s.pr.number) return [200, s.pr];
  if (method === 'GET' && p === '/pulls/' + s.pr.number + '/files') return [200, page(s.files.map((filename) => ({ filename })))];
  if (method === 'GET' && p === '/commits/' + s.pr.head.sha + '/check-suites') return [200, { total_count: s.suites.length, check_suites: page(s.suites) }];
  if (method === 'GET' && p === '/commits/' + s.pr.head.sha + '/check-runs') return [200, { total_count: s.runs.length, check_runs: page(s.runs) }];
  if (method === 'POST' && p.startsWith('/statuses/')) return [201, {}];
  return [404, { message: 'Not Found' }];
}
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(String(url)), body = init.body ? JSON.parse(init.body) : undefined;
  if (u.host === 'api.github.com') { const [st, data] = github(init.method ?? 'GET', u.href, body); return new Response(JSON.stringify(data), { status: st }); }
  log({ to: 'studio', body });
  const s = S();
  return new Response(JSON.stringify(s.studio.data), { status: s.studio.status });
};
`;
const FAKE_GH = String.raw`#!/usr/bin/env node
const { spawnSync } = require('node:child_process');
(async () => {
  const { github } = await import(process.env.FAKE_MOD);
  const a = process.argv.slice(3), body = {};
  let method, path, jq;
  for (let i = 0; i < a.length; i++) {
    if (['-X', '--method'].includes(a[i])) method = a[++i];
    else if (['--jq', '-q'].includes(a[i])) jq = a[++i];
    else if (['-f', '-F'].includes(a[i])) { const [k, ...v] = a[++i].split('='); body[k] = v.join('='); }
    else if (!a[i].startsWith('-')) path = a[i];
  }
  const post = Object.keys(body).length > 0;
  const [st, data] = github(method ?? (post ? 'POST' : 'GET'), '/' + path.replace(/^\//, ''), post ? body : undefined);
  if (st >= 400) { console.error('gh: ' + data.message + ' (HTTP ' + st + ')'); process.exit(1); }
  if (!jq) { console.log(JSON.stringify(data)); return; }
  const r = spawnSync('jq', ['-r', jq], { input: JSON.stringify(data), encoding: 'utf8' });
  if (r.error || r.status) { console.error('jq: ' + (r.error?.message ?? r.stderr)); process.exit(1); }
  process.stdout.write(r.stdout);
})();
`;
const fakeMod = join(tmp, 'fake.mjs');
writeFileSync(fakeMod, FAKE);
writeFileSync(join(tmp, 'gh'), FAKE_GH);
chmodSync(join(tmp, 'gh'), 0o755);

let n = 0;
const YES = { status: 200, data: { allowed: true, blockers: [], checks: [] } };
// событие → { started, code, statuses: [{sha, state, context, description}], studio: [тело], out }; crash - основной шаг упал сразу
function fire(ctx, { pr = {}, ci = GREEN, studio = YES, files = ['README.md'], broken = '', key = KEY, crash = false } = {}) {
  const wf = gateYml(), on = wf.on[ctx.github.event_name], none = { started: false, code: 0, statuses: [], studio: [], out: '' };
  if (on === undefined) return none;
  if (ctx.github.event_name === 'workflow_run' && [on['branches-ignore'] ?? []].flat().includes(ctx.github.event.workflow_run.head_branch)) return none;
  ctx.secrets.TRACKER_VERDICTS_KEY = key;
  const job = gateJob(wf);
  if (!cond(job.if, ctx)) return none;
  const state = join(tmp, `state-${++n}.json`), log = join(tmp, `log-${n}.jsonl`);
  writeFileSync(state, JSON.stringify({ pr: { number: 9, state: 'open', title: 'T-9000 Пример', ...pr, head: { sha: HEAD, ref: 'claude/T-9000-x', ...pr.head } }, files, studio, broken, ...ci }));
  writeFileSync(log, '');
  let out = '';
  ctx.failed = false;
  for (const step of job.steps) {
    if (!step.run || (step.if === undefined ? ctx.failed : !cond(step.if, ctx))) continue;
    if (crash && !ctx.failed) { ctx.failed = true; continue; }
    const env = Object.fromEntries(Object.entries({ ...wf.env, ...job.env, ...step.env }).map(([k, v]) => [k, fill(v, ctx)]));
    const r = spawnSync('bash', ['-e', '-c', fill(step.run, ctx)], { cwd: ROOT, encoding: 'utf8', timeout: 30000, env: { HOME: tmp, GITHUB_REPOSITORY: ctx.github.repository, ...env,
      PATH: `${tmp}:${process.env.PATH}`, NODE_OPTIONS: `--import=file://${fakeMod}`, FAKE_MOD: `file://${fakeMod}`, FAKE_STATE: state, FAKE_LOG: log } });
    out += r.stdout + r.stderr;
    if (r.status !== 0) ctx.failed = true;
  }
  const calls = readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return { started: true, code: ctx.failed ? 1 : 0, out, studio: calls.filter((c) => c.to === 'studio').map((c) => c.body),
    statuses: calls.filter((c) => c.method === 'POST' && c.path.startsWith('/statuses/')).map((c) => ({ sha: c.path.split('/').pop(), ...c.body })) };
}
const only = (r, state, msg = '') => {
  assert.ok(r.started, `${msg}: сценарий допуска не запустился`);
  assert.equal(r.statuses.length, 1, `${msg}: статусов ${r.statuses.length}, а нужен один. Вывод: ${r.out}`);
  const [s] = r.statuses;
  assert.deepEqual([s.sha, s.context, s.state], [HEAD, CONTEXT, state], `${msg}: ${s.description}`);
  return s;
};

// ---------- тесты ----------
test('T-1538 AC-1: CI на PR кончился зелёным или красным - допуск считается сам, статус на голове PR, Studio заводит проверку', () => {
  const on = gateYml().on.workflow_run;
  assert.ok(on, 'в merge-gate.yml нет события workflow_run');
  assert.deepEqual([on.workflows].flat(), [ciYml().name], 'workflow_run не на сценарий CI');
  assert.deepEqual([on.types].flat(), ['completed']);
  const need = { status: 200, data: { allowed: false, blockers: ['ждёт проверяющего'], checks: [{ status: 'waiting' }] } };
  const green = fire(ciEnd(), { studio: need, files: ['.github/workflows/ci.yml'] });
  assert.match(only(green, 'pending', 'CI зелёный').description, /ждёт проверяющего/);
  assert.equal(green.studio.length, 1);
  const { repo, pr, sha, need_review, task_id } = green.studio[0];
  assert.deepEqual({ repo, pr, sha, need_review, task_id }, { repo: 'team-plugin', pr: 9, sha: HEAD, need_review: true, task_id: 'T-9000' });
  const red = fire(ciEnd({ conclusion: 'failure' }), { ci: RED, studio: need, files: ['.github/workflows/ci.yml'] });
  only(red, 'failure', 'CI красный');
  assert.equal(red.studio.length, 1, 'на красном CI проверка не заводится');
  only(fire(ciEnd()), 'success', 'Studio допустила, CI зелёный');
  assert.equal(fire(ciEnd({ branch: 'main' })).started, false, 'конец CI на main запускает допуск');
  assert.equal(gateYml().permissions.checks, 'read', 'без права checks: read проверки головы не прочитать');
});

test('T-1538 AC-2: success - только допуск Studio и законченный зелёный checks; CI идёт или его нет - pending, красный - failure', () => {
  const ci = ciYml().jobs.checks;
  assert.ok(ci && (ci.name ?? 'checks') === 'checks', 'в ci.yml нет проверки checks - счёт CI смотрит не туда');
  assert.equal(status(allow, GREEN).state, 'success');
  const cases = [
    ['CI идёт', GOING, 'pending'],
    ['checks уже зелёная, а набор ещё идёт', { suites: [suite(100, 'in_progress')], runs: [run(100, 'checks')] }, 'pending'],
    ['проверок нет совсем', { suites: [], runs: [] }, 'pending'],
    ['только чужие приложения', { suites: STRANGERS, runs: [] }, 'pending'],
    ['checks чужого приложения - не CI', { suites: [suite(7, 'completed', 'success', 'cursor')], runs: [run(7, 'checks', 'success', 'cursor')] }, 'pending'],
    ['CI красный', RED, 'failure'],
    ['предел времени', { suites: [suite(100, 'completed', 'failure')], runs: [run(100, 'checks', 'timed_out')] }, 'failure'],
    ['CI отменён', { suites: [suite(100, 'completed', 'cancelled')], runs: [run(100, 'checks', 'cancelled')] }, 'failure'],
    ['рядом с checks красная проверка того же набора', { suites: [suite(100, 'completed', 'failure')], runs: [run(100, 'checks'), run(100, 'types', 'failure')] }, 'failure'],
  ];
  for (const [name, checks, state] of cases) {
    const r = status(allow, checks);
    assert.equal(r.state, state, `${name}: ${r.description}`);
    assert.match(r.description, /CI/, name);
  }
  assert.notEqual(status(allow, { suites: [suite(100)], runs: [run(100, 'checks', 'skipped')] }).state, 'success', 'checks пропущена');
});

test('T-1538 AC-2: набор startup_failure без проверок и чужие queued рядом с CI ничего не меняют; из двух CI берётся последний', () => {
  for (const id of [50, 150]) {
    const broken = suite(id, 'completed', 'startup_failure');
    assert.equal(status(allow, { suites: [broken, ...GREEN.suites], runs: GREEN.runs }).state, 'success', `startup_failure с id ${id} и зелёный CI`);
    assert.equal(status(allow, { suites: [...GOING.suites, broken], runs: GOING.runs }).state, 'pending', `startup_failure с id ${id}, CI идёт`);
  }
  assert.equal(status(allow, { suites: [suite(50, 'completed', 'startup_failure')], runs: [] }).state, 'pending', 'есть только startup_failure');
  const two = (a, b) => ({ suites: [suite(200, b === null ? 'in_progress' : 'completed', b), suite(100, 'completed', a)], runs: [run(200, 'checks', b), run(100, 'checks', a)] });
  assert.equal(status(allow, two('failure', 'success')).state, 'success', 'прежний красный');
  assert.equal(status(allow, two('success', 'failure')).state, 'failure', 'прежний зелёный');
  assert.equal(status(allow, two('success', null)).state, 'pending', 'новый идёт');
  assert.equal(status(allow, { suites: [suite(100), suite(200, 'queued')], runs: [run(100, 'checks')] }).state, 'pending', 'новый CI ещё без проверок');
});

test('T-1538 AC-2: блокер Studio и незелёный CI видны оба, первым - Studio; состояние - худшее из двух; не длиннее 140', () => {
  const b = 'ждёт проверяющего';
  for (const [gate, ci, state] of [[waits(b), GOING, 'pending'], [waits(b), RED, 'failure'], [denies(b), GOING, 'failure'], [denies(b), RED, 'failure']]) {
    const r = status(gate, ci);
    assert.equal(r.state, state, r.description);
    assert.ok(r.description.startsWith(b), `Studio не первой: ${r.description}`);
    assert.match(r.description.slice(b.length), /CI/, 'CI не виден');
    assert.ok(r.description.length <= 140);
  }
  assert.equal(status(waits(b), GREEN).state, 'pending');
  assert.ok(status(waits(b), GREEN).description.startsWith(b));
  assert.equal(status(denies(b), GREEN).state, 'failure');
  const long = status(waits('д'.repeat(200)), RED).description;
  assert.ok(long.length <= 140 && long.startsWith('д'.repeat(100)), long);
});

test('T-1538 AC-2: в статус на GitHub идёт общий итог, а не ответ Studio; проверки читаются со всех страниц', () => {
  assert.match(only(fire(button(), { ci: GOING }), 'pending', 'кнопка, CI идёт').description, /CI/);
  assert.match(only(fire(button(), { ci: RED }), 'failure', 'кнопка, CI красный').description, /CI/);
  const many = { suites: [...Array.from({ length: 100 }, (_, k) => suite(1000 + k, 'queued', null, 'claude')), suite(100)],
    runs: [...Array.from({ length: 100 }, (_, k) => run(1000 + k, 'чужая', null, 'claude')), run(100, 'checks')] };
  only(fire(button(), { ci: many }), 'success', 'CI на второй странице');
});

test('T-1538 AC-3: собственная проверка сценария (идёт, отменена, красная) в счёт CI не входит', () => {
  assert.ok(gateJob(gateYml()));
  for (const id of [50, 150]) for (const c of [null, 'cancelled', 'failure', 'success']) {
    const own = { suites: [...GREEN.suites, suite(id, c === null ? 'in_progress' : 'completed', c)], runs: [...GREEN.runs, run(id, GATE_JOB, c)] };
    assert.equal(status(allow, own).state, 'success', `своя проверка: ${c}, набор ${id}`);
    const alone = status(allow, { suites: [suite(id, c === null ? 'in_progress' : 'completed', c)], runs: [run(id, GATE_JOB, c)] });
    assert.equal(alone.state, 'pending', `CI ещё нет, своя проверка: ${c}`);
  }
});

test('T-1538 AC-4: статус - только открытому PR, голова которого - SHA из конца CI; так же и статус о сбое', () => {
  assert.equal(typeof M.skipStatus, 'function', 'в merge_gate.mjs нет skipStatus({ open, head, runSha })');
  assert.equal(M.skipStatus({ open: true, head: HEAD, runSha: HEAD }), null);
  assert.equal(M.skipStatus({ open: true, head: HEAD, runSha: '' }), null, 'кнопка - без SHA события');
  assert.equal(M.skipStatus({ open: true, head: HEAD }), null);
  assert.ok(M.skipStatus({ open: true, head: HEAD, runSha: OLD }));
  assert.ok(M.skipStatus({ open: false, head: HEAD, runSha: HEAD }));
  assert.ok(M.skipStatus({ open: false, head: HEAD }));
  for (const crash of [false, true]) {
    const what = crash ? 'сбой' : 'расчёт', want = crash ? 'failure' : 'success';
    only(fire(ciEnd(), { crash }), want, `${what}: CI кончился на голове`);
    only(fire(button(), { crash }), want, `${what}: кнопка`);
    for (const [name, ctx, pr] of [['CI кончился на прежнем коммите', ciEnd({ sha: OLD }), {}], ['PR закрыт', ciEnd(), { state: 'closed' }], ['PR закрыт, кнопка', button(), { state: 'closed' }]]) {
      const r = fire(ctx, { pr, crash });
      assert.ok(r.started, `${what}, ${name}: не запустился`);
      assert.deepEqual([r.statuses, r.studio], [[], []], `${what}, ${name}: статус или звонок в Studio лишний`);
      if (!crash) assert.equal(r.code, 0, `${name}: запуск красный. ${r.out}`);
    }
  }
  // PR из чужого репозитория или закрыт: номера в событии нет - job не идёт, запуск не красный
  assert.equal(fire(ciEnd({ prs: [] })).started, false, 'номера PR нет, а job идёт');
});

test('T-1538 AC-5: расчёты одного PR идут по очереди для всех событий, идущий не отменяется; без номера - своя группа', () => {
  const wf = gateYml(), blocks = [wf.concurrency, ...Object.values(wf.jobs).map((j) => j.concurrency)].filter(Boolean);
  assert.equal(blocks.length, 1, 'группа должна быть одна');
  assert.equal(blocks[0]['cancel-in-progress'], 'false', 'идущий расчёт отменяется');
  const group = (ctx) => fill(blocks[0].group, ctx);
  const nine = [ciEnd({ runId: 1 }), button(9, 2), opened(9, 3)].map(group);
  assert.equal(new Set(nine).size, 1, `группы одного PR разные: ${nine.join(', ')}`);
  assert.notEqual(group(ciEnd({ prs: [10] })), nine[0], 'разные PR в одной группе');
  assert.notEqual(group(ciEnd({ prs: [], runId: 4 })), group(ciEnd({ prs: [], runId: 5 })), 'запуски без номера PR ждут друг друга');
});

test('T-1538 AC-6: и по концу CI без допуска Studio не success; ответ Studio и ключ в лог не попадают', () => {
  only(fire(ciEnd(), { key: '' }), 'pending', 'нет ключа');
  only(fire(ciEnd(), { studio: { status: 502, data: { error: 'vnutrennee' } } }), 'failure', 'Studio не ответила');
  only(fire(ciEnd(), { studio: { status: 200, data: 'непонятно' } }), 'failure', 'Studio ответила непонятно');
  const r = fire(ciEnd(), { studio: { status: 200, data: { allowed: false, blockers: ['ждёт проверяющего'], checks: [{ status: 'waiting', token: 'vnutrennee' }], debug: 'vnutrennee' } } });
  only(r, 'pending', 'ждёт');
  assert.ok(!r.out.includes('vnutrennee') && !r.out.includes(KEY), `лишнее в логе: ${r.out}`);
  // проверки головы не прочитались - запуск красный, статус failure от шага «Сбой»
  for (const broken of ['/check-suites', '/check-runs']) {
    const b = fire(ciEnd(), { broken });
    only(b, 'failure', `не прочитались ${broken}`);
    assert.equal(b.code, 1);
  }
});

test('T-1538 AC-6: код только из main, прежние события на месте, из события - только SHA и номер, права и секреты узкие', () => {
  const wf = gateYml(), raw = text('.github/workflows/merge-gate.yml').split('\n').filter((l) => !/^\s*#/.test(l));
  assert.deepEqual(Object.keys(wf.on).sort(), ['pull_request_target', 'workflow_dispatch', 'workflow_run']);
  assert.deepEqual(wf.on.pull_request_target.types, ['opened', 'synchronize', 'reopened', 'ready_for_review']);
  assert.deepEqual(wf.permissions, { statuses: 'write', contents: 'read', 'pull-requests': 'read', checks: 'read' });
  for (const job of Object.values(wf.jobs)) {
    assert.equal(job.permissions, undefined, 'права job шире сценария');
    for (const step of job.steps) {
      if (/actions\/checkout/.test(step.uses ?? '')) assert.deepEqual([step.with?.ref, step.with?.['persist-credentials']], ['main', 'false'], 'checkout не main');
      assert.ok(!/\$\{\{/.test(step.run ?? ''), `подстановка в команду: ${step.run}`);
      assert.ok(!/git (fetch|checkout|pull|clone)|gh pr checkout/.test(step.run ?? ''), 'в шаге берётся чужой код');
    }
  }
  const used = raw.flatMap((l) => [...l.matchAll(/github\.event\.workflow_run\.(\w+)/g)].map((m) => [m[1], l]));
  assert.ok(used.some(([k]) => k === 'head_sha') && used.some(([k]) => k === 'pull_requests'));
  for (const [k, l] of used) assert.ok(['head_sha', 'pull_requests'].includes(k) || (k === 'head_branch' && /head_branch != 'main'/.test(l)), `лишнее из события: ${l.trim()}`);
  assert.ok(!raw.some((l) => /head_ref|\.head\.ref|\.title\b|display_title|head_commit|toJSON\(/i.test(l)), 'названия ветки или PR в сценарии');
  assert.ok(raw.every((l) => [...l.matchAll(/secrets\.(\w+)/g)].every((m) => m[1] === 'TRACKER_VERDICTS_KEY')), 'новый секрет');
});

test('T-1538: этот файл и прежний test_merge_gate.mjs гоняет CI', () => {
  assert.ok(existsSync(join(ROOT, SELF)));
  const job = ciYml().jobs.checks;
  for (const file of [SELF, '.github/merge-gate/test_merge_gate.mjs']) {
    const step = job.steps.find((s) => (s.run ?? '').split('\n').some((l) => l.trim() === `node ${file}`));
    assert.ok(step, `в job checks сценария ci.yml нет строки «node ${file}»`);
    assert.equal(step['working-directory'] ?? job.defaults?.run?.['working-directory'] ?? '.', '.', `${file}: шаг идёт не из корня`);
    assert.ok(step.if === undefined && step['continue-on-error'] === undefined, `${file}: шаг необязательный`);
  }
});
