// node .github/system-release/test_system_release.mjs - T-1564: выпуск плагина сообщает Studio, и номер Системы растёт.
// Скрипт копируется в настоящий временный git-репозиторий и запускается там, как в сценарии; сеть подменена (fetch - поддельная Studio по договору T-1555).
// Шаги version.yml проигрываются в bash на клоне с настоящим origin: видно, что ушло в Studio после подъёма версии. Нужны git и bash. Спека - specs/T-1564/spec.md.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SCRIPT = '.github/system-release/system_release.mjs';
const PLUGIN = 'plugins/tdtl-team/.claude-plugin/plugin.json';
const SKILL = 'plugins/tdtl-team/skills/reviewer/SKILL.md';
const URL_ = 'https://studio.example.kz/functions/v1/verdicts', KEY = 'kluch-studio-1564', SECRET_BODY = 'тайное-тело-ответа';
const SKILLS = 'навыки и агенты', RULES = 'правила репозитория', CI = 'сценарии и допуск', MARKET = 'маркетплейс';
const PARTS = { 'plugins/tdtl-team/': SKILLS, 'CLAUDE.md': RULES, '.github/': CI, '.claude-plugin/': MARKET };

// ---------- временные каталоги, окружение, поддельная Studio ----------
const TMP = realpathSync(mkdtempSync(join(tmpdir(), 't1564-')));
after(() => rmSync(TMP, { recursive: true, force: true }));
let seq = 0;
const fresh = (name) => join(TMP, `${++seq}-${name}`);

const FAKE = join(TMP, 'fake-studio.mjs');
writeFileSync(FAKE, `
import { readFileSync, writeFileSync } from 'node:fs';
const CLOSED = ${JSON.stringify([SKILLS, RULES, CI, MARKET])};
const FIELDS = 'app_version,parts,prev,prs,repo,rollback_to,run_url,sha';
function answer(s, method, url, headers, body) {
  if (headers['x-verdicts-key'] !== ${JSON.stringify(KEY)}) return { status: 401, json: {} };
  if (method === 'GET') return url === ${JSON.stringify(URL_ + '?release=1&repo=team-plugin')} ? { status: 200, json: { repo: 'team-plugin', last: s.last } } : { status: 400, json: {} };
  const bad = url !== ${JSON.stringify(URL_ + '?release=1')} || Object.keys(body ?? {}).sort().join() !== FIELDS || body.repo !== 'team-plugin'
    || !/^[0-9a-f]{40}$/.test(body.sha) || !Array.isArray(body.prs) || !body.prs.every((n) => Number.isInteger(n) && n > 0)
    || !body.parts.length || !body.parts.every((p) => CLOSED.includes(p)) || !/^\\d+\\.\\d+\\.\\d+$/.test(body.app_version)
    || !/^https:\\/\\/github\\.com\\/TDTL-projects\\/team-plugin\\/actions\\/runs\\/\\d+$/.test(body.run_url);
  if (bad) return { status: 400, json: {} };
  const same = s.journal.find((r) => r.sha === body.sha);
  if (same) return { status: 200, json: { version: same.version, duplicate: true, rollback_to: null, rollback_unknown: false } };
  if (body.prev !== (s.last?.sha ?? null)) return { status: 409, json: {} };
  const version = '1.0.' + (7 + s.journal.length);
  s.journal.push({ ...body, version });
  s.last = { version, sha: body.sha };
  return { status: 200, json: { version, duplicate: false, rollback_to: body.rollback_to, rollback_unknown: false } };
}
globalThis.fetch = async (input, init = {}) => {
  const file = process.env.FAKE_STUDIO, s = JSON.parse(readFileSync(file, 'utf8'));
  const method = init.method ?? 'GET', url = String(input), body = init.body ? JSON.parse(init.body) : null;
  const headers = Object.fromEntries(new Headers(init.headers ?? {}));
  s.calls.push({ method, url, headers, body, limited: Boolean(init.signal) });
  const forced = s.queue[method].shift() ?? s.always[method];
  if (forced?.setLast) s.last = forced.setLast;
  const a = forced ?? answer(s, method, url, headers, body);
  writeFileSync(file, JSON.stringify(s));
  if (a.throw) throw new TypeError(a.throw);
  return new Response(a.text ?? JSON.stringify(a.json ?? { error: ${JSON.stringify(SECRET_BODY + ' ' + KEY)} }), { status: a.status });
};
`);

// last - что Studio записала раньше; queue - ответы вместо настоящих по порядку, always - вместо всех
function studio({ last = null, queue = {}, always = {} } = {}) {
  const file = fresh('studio.json');
  const at = (sha) => (typeof sha === 'string' ? { version: '1.0.6', sha } : sha);
  writeFileSync(file, JSON.stringify({ last: at(last), journal: [], calls: [], queue: { GET: [], POST: [], ...queue }, always }));
  const read = () => JSON.parse(readFileSync(file, 'utf8'));
  const set = (patch) => writeFileSync(file, JSON.stringify({ ...read(), ...patch }));
  return { file, read, set, get journal() { return read().journal; }, get calls() { return read().calls; }, get posts() { return read().calls.filter((c) => c.method === 'POST'); } };
}

const baseEnv = (s) => ({
  PATH: process.env.PATH, HOME: TMP, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Тест', GIT_AUTHOR_EMAIL: 'test@example.kz', GIT_COMMITTER_NAME: 'Тест', GIT_COMMITTER_EMAIL: 'test@example.kz',
  ...(s ? { FAKE_STUDIO: s.file, NODE_OPTIONS: `--import ${pathToFileURL(FAKE).href}` } : {}),
});
function git(cwd, ...args) {
  const r = spawnSync('git', args, { cwd, env: baseEnv(), encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}
// files: путь → текст; null - удалить
function commit(dir, msg, files) {
  for (const [p, v] of Object.entries(files)) {
    if (v === null) rmSync(join(dir, p));
    else { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), v); }
  }
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '--allow-empty', '-m', msg);
  return git(dir, 'rev-parse', 'HEAD');
}
const plugin = (version, extra = {}) => JSON.stringify({ name: 'tdtl-team', version, description: 'Плагин', ...extra }, null, 2) + '\n';

// история: «начало», коммиты before, коммит, добавивший скрипт отчёта (added)
function repo({ before = [] } = {}) {
  assert.ok(existsSync(join(ROOT, SCRIPT)), `нет ${SCRIPT}`);
  const dir = fresh('repo');
  mkdirSync(dir);
  git(dir, 'init', '-q', '-b', 'main');
  commit(dir, 'начало', { [PLUGIN]: plugin('0.1.0'), [SKILL]: 'навык\n', 'CLAUDE.md': 'правила\n', '.claude-plugin/marketplace.json': '{}\n', 'README.md': 'readme\n' });
  for (const [msg, files] of before) commit(dir, msg, files);
  const added = commit(dir, 'T-1564 Отчёт о выпуске (#160)', { [SCRIPT]: readFileSync(join(ROOT, SCRIPT), 'utf8') });
  return { dir, added };
}

const noSecrets = (out) => {
  for (const s of [KEY, SECRET_BODY]) assert.ok(!out.includes(s), `в лог попал ключ или тело ответа:\n${out}`);
};
// скрипт - как в сценарии: из корня репозитория
function report(dir, s, env = {}) {
  const r = spawnSync('node', [SCRIPT], { cwd: dir, encoding: 'utf8', timeout: 60_000,
    env: { ...baseEnv(s), TRACKER_VERDICTS_URL: URL_, TRACKER_VERDICTS_KEY: KEY, GITHUB_RUN_ID: '51', GITHUB_REPOSITORY: 'TDTL-projects/team-plugin', ...env } });
  const out = r.stdout + r.stderr;
  assert.equal(r.status, 0, `скрипт не должен падать:\n${out}`);
  noSecrets(out);
  return out;
}
const sorted = (a) => [...a].sort();
const warned = (out) => out.includes('::warning::');

// ---------- YAML сценариев (как в test_t1538_ci_status.mjs): отображения, списки, [a, b], блоки | и > ----------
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
  const node = (ind) => (L[i].slice(ind).startsWith('- ') ? list(ind) : map(ind));
  function list(ind) {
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
const versionYml = () => yaml(text('.github/workflows/version.yml'));

// ---------- выражения GitHub и проигрывание job ----------
function expr(code, ctx) {
  const js = code.split(/('[^']*')/).map((p, k) => (k % 2 ? p : p.replace(/\b(github|secrets)((?:\.[\w-]+)+)/g,
    (_, r, path) => `(${r}${path.replace(/\.([\w-]+)/g, (x, name) => `?.[${JSON.stringify(name)}]`)} ?? '')`))).join('');
  return new Function('github', 'secrets', 'failure', 'cancelled', 'always', 'success', `return (${js});`)(
    ctx.github, ctx.secrets, () => ctx.failed, () => false, () => true, () => !ctx.failed);
}
const bare = (s) => String(s).trim().replace(/^\$\{\{([\s\S]+)\}\}$/, '$1');
const fill = (s, ctx) => String(s ?? '').replace(/\$\{\{([\s\S]+?)\}\}/g, (_, c) => String(expr(c.trim(), ctx)));
const ctxOf = ({ event = 'push', ref = 'refs/heads/main', actor = 'nail' } = {}) => ({ failed: false,
  github: { event_name: event, ref, actor, run_id: 900, repository: 'TDTL-projects/team-plugin', server_url: 'https://github.com' },
  secrets: { TRACKER_VERDICTS_KEY: KEY, MAIN_PUSH_KEY: '' } });
const jobIf = (job, ctx) => job.if === undefined || Boolean(expr(bare(job.if), ctx));

function stepsOf() {
  const jobs = Object.values(versionYml().jobs);
  const job = jobs.find((j) => (j.steps ?? []).some((s) => String(s.run ?? '').includes('git push')));
  assert.ok(job, 'в version.yml нет job с подъёмом версии');
  const bump = job.steps.findIndex((s) => String(s.run ?? '').includes('git push'));
  const rep = job.steps.findIndex((s) => String(s.run ?? '').includes(SCRIPT));
  assert.ok(rep >= 0, `в job с подъёмом нет шага, который запускает ${SCRIPT}`);
  return { job, bump, rep };
}

// origin и рабочая копия «разработчика»; Studio уже знает коммит, добавивший скрипт
function world() {
  const seed = repo();
  const origin = fresh('origin.git');
  git(TMP, 'clone', '-q', '--bare', seed.dir, origin);
  git(seed.dir, 'remote', 'add', 'origin', origin);
  const head = () => git(origin, 'rev-parse', 'main');
  const merge = (msg, files) => {
    git(seed.dir, 'fetch', '-q', 'origin', 'main');
    git(seed.dir, 'reset', '-q', '--hard', 'FETCH_HEAD');
    const sha = commit(seed.dir, msg, files);
    git(seed.dir, 'push', '-q', 'origin', 'HEAD:main');
    return sha;
  };
  const version = () => JSON.parse(git(origin, 'show', `main:${PLUGIN}`)).version;
  return { origin, added: seed.added, head, merge, version };
}

// job сценария на свежем checkout main: шаги run по порядку; после упавшего идут только с if: always() / failure()
function runJob(w, s, opts) {
  const { job } = stepsOf();
  const ctx = ctxOf(opts);
  assert.ok(jobIf(job, ctx), 'job пропущен условием');
  const dir = fresh('runner');
  git(TMP, 'clone', '-q', w.origin, dir);
  const wf = versionYml();
  let out = '';
  for (const step of job.steps) {
    if (!step.run) continue;
    const gate = step.if === undefined ? !ctx.failed : (/always\(|failure\(|cancelled\(/.test(step.if) || !ctx.failed) && Boolean(expr(bare(step.if), ctx));
    if (!gate) continue;
    const env = { ...baseEnv(s), GITHUB_REPOSITORY: ctx.github.repository, GITHUB_RUN_ID: String(ctx.github.run_id), GITHUB_REF: ctx.github.ref,
      GITHUB_ACTOR: ctx.github.actor, GITHUB_EVENT_NAME: ctx.github.event_name };
    for (const [k, v] of Object.entries({ ...wf.env, ...job.env, ...step.env })) env[k] = fill(v, ctx);
    // адрес в тесте свой: настоящий из сценария не зовётся
    if (env.TRACKER_VERDICTS_URL) env.TRACKER_VERDICTS_URL = URL_;
    const r = spawnSync('bash', ['-e', '-c', fill(step.run, ctx)], { cwd: dir, env, encoding: 'utf8', timeout: 60_000 });
    out += r.stdout + r.stderr;
    if (r.status !== 0 && String(step['continue-on-error']) !== 'true') ctx.failed = true;
  }
  noSecrets(out);
  return { failed: ctx.failed, out };
}

// ---------- AC-1 ----------
test('T-1564 AC-1: первый выпуск (записей нет) - состав от родителя коммита, который добавил скрипт; восемь полей, один номер', () => {
  const { dir } = repo({ before: [['T-1 До отчётов (#100)', { '.claude-plugin/marketplace.json': '{"a":1}\n' }]] });
  const sha = commit(dir, 'T-2 Навык ревьюера (#161)\n\nтело коммита', { [SKILL]: 'навык 2\n' });
  const s = studio();
  const out = report(dir, s);
  assert.equal(s.journal.length, 1, out);
  const [{ version, parts, prs, ...body }] = s.journal;
  assert.deepEqual(body, { repo: 'team-plugin', sha, prev: null, app_version: '0.1.0',
    run_url: 'https://github.com/TDTL-projects/team-plugin/actions/runs/51', rollback_to: null });
  assert.deepEqual(sorted(parts), sorted([SKILLS, CI]), 'маркетплейс изменён до начала отчётов - в состав не входит');
  assert.deepEqual(sorted(prs), [160, 161], 'PR - из первых строк коммитов после базы');
  assert.ok(out.includes('Номер Системы 1.0.7'), out);
  assert.ok(!warned(out), out);
  assert.deepEqual(s.calls.map((c) => [c.method, c.headers['x-verdicts-key'], c.limited]), [['GET', KEY, true], ['POST', KEY, true]], 'ключ в заголовке, у запроса есть предел времени');
});

test('T-1564 AC-1: слияние с навыком - версия поднята, записан коммит новой версии, номер один, а не два', () => {
  const w = world(), s = studio({ last: w.added });
  w.merge('T-3 Правка ревьюера (#170)', { [SKILL]: 'навык 3\n' });
  const first = runJob(w, s);
  assert.equal(first.failed, false, first.out);
  assert.equal(w.version(), '0.1.1', first.out);
  assert.equal(git(w.origin, 'log', '-1', '--format=%s', 'main'), 'Версия плагина 0.1.1 [skip ci]');
  assert.equal(s.journal.length, 1, first.out);
  const r = s.journal[0];
  assert.deepEqual([r.sha, r.app_version, r.parts, r.prs, r.prev], [w.head(), '0.1.1', [SKILLS], [170], w.added]);
  runJob(w, s);
  assert.equal(s.posts.length, 1, 'ждавший в очереди запуск второго номера не просит');
});

test('T-1564 AC-1: несколько слияний, пока сценарий ждал очереди, - один номер с общим составом; слияние без файлов плагина тоже получает номер', () => {
  const w = world(), s = studio({ last: w.added });
  w.merge('T-4 Навык (#171)', { [SKILL]: 'навык 4\n' });
  w.merge('T-5 Правила (#172)', { 'CLAUDE.md': 'правила 2\n' });
  const a = runJob(w, s);
  runJob(w, s);
  assert.equal(s.journal.length, 1, a.out);
  assert.deepEqual([sorted(s.journal[0].parts), sorted(s.journal[0].prs)], [sorted([SKILLS, RULES]), [171, 172]]);
  const sha = w.merge('T-6 Допуск (#173)', { '.github/merge-gate/merge_gate.mjs': 'export {};\n' });
  const b = runJob(w, s);
  assert.equal(w.version(), '0.1.1', 'версию плагина сценарий допуска не поднимает');
  assert.equal(s.journal.length, 2, b.out);
  assert.deepEqual([s.journal[1].sha, s.journal[1].app_version, s.journal[1].parts, s.journal[1].prs], [sha, '0.1.1', [CI], [173]]);
});

test('T-1564 AC-1: записанный коммит не входит в историю выпускаемого (старый после нового, чужой) - номера не просить, предупредить', () => {
  const { dir } = repo();
  const older = commit(dir, 'T-7 (#174)', { [SKILL]: 'x\n' });
  const newer = commit(dir, 'T-8 (#175)', { 'CLAUDE.md': 'y\n' });
  git(dir, 'checkout', '-q', older);
  for (const last of [newer, 'f'.repeat(40)]) {
    const s = studio({ last });
    const out = report(dir, s);
    assert.equal(s.posts.length, 0, out);
    assert.ok(warned(out), out);
  }
});

test('T-1564 AC-1: откат из текста коммита уходит в запись; «Откат к 0.9.20» - не номер Системы', () => {
  const { dir, added } = repo();
  commit(dir, 'T-9 Вернуть навык (#176)\n\nОткат Системы к 1.0.5', { [SKILL]: 'старое\n' });
  const s = studio({ last: added });
  report(dir, s);
  assert.equal(s.journal[0]?.rollback_to, '1.0.5');
  const prev = s.journal[0].sha;
  commit(dir, 'T-10 (#177)\n\nОткат к 0.9.20', { [SKILL]: 'новое\n' });
  report(dir, s);
  assert.deepEqual([s.journal[1]?.rollback_to, s.journal[1]?.prev], [null, prev]);
});

// ---------- AC-2 ----------
test('T-1564 AC-2: список путей и названия частей - одним местом в скрипте', async () => {
  assert.ok(existsSync(join(ROOT, SCRIPT)), `нет ${SCRIPT}`);
  const M = await import(pathToFileURL(join(ROOT, SCRIPT)).href);
  assert.deepEqual(M.PARTS, PARTS);
});

test('T-1564 AC-2: paths в version.yml - тот же список, что в скрипте', () => {
  const push = versionYml().on.push;
  assert.deepEqual(sorted(push.paths), sorted(Object.keys(PARTS).map((p) => (p.endsWith('/') ? `${p}**` : p))));
  assert.equal(push['paths-ignore'], undefined);
});

test('T-1564 AC-2: части по путям на настоящем git - кириллица, переименование наружу, вложенный .claude-plugin', () => {
  const { dir } = repo();
  const S = 'plugins/tdtl-team/skills/a';
  const cases = [
    [{ [SKILL]: 'правка\n' }, [SKILLS]],
    [{ 'plugins/tdtl-team/agents/reviewer.md': 'агент\n' }, [SKILLS]],
    [{ 'plugins/tdtl-team/.claude-plugin/other.json': '{}\n' }, [SKILLS]],
    [{ 'plugins/tdtl-team/CLAUDE.md': 'x\n' }, [SKILLS]],
    [{ [`${S}/Памятка.md`]: 'x\n' }, [SKILLS]],
    [{ [`${S}/latest_run.md`]: 'x\n', [`${S}/fixtures.md`]: 'x\n' }, [SKILLS]],
    [{ 'CLAUDE.md': 'правила 3\n' }, [RULES]],
    [{ '.github/workflows/merge-gate.yml': 'x\n' }, [CI]],
    [{ '.claude-plugin/marketplace.json': '{"b":1}\n' }, [MARKET]],
    [{ [SKILL]: 'все\n', 'CLAUDE.md': 'все\n', '.github/a.txt': 'все\n', '.claude-plugin/marketplace.json': '{"c":1}\n' }, [SKILLS, RULES, CI, MARKET]],
    [{ [SKILL]: null, 'specs/T-1/skill.md': 'все\n' }, [SKILLS]],
  ];
  for (const [files, parts] of cases) {
    const last = git(dir, 'rev-parse', 'HEAD');
    commit(dir, 'T-11 (#178)', files);
    const s = studio({ last });
    const out = report(dir, s);
    assert.deepEqual(sorted(s.journal[0]?.parts ?? []), sorted(parts), `${Object.keys(files).join(', ')}\n${out}`);
  }
});

test('T-1564 AC-2: тесты, testdata, fixtures и пути не из списка номера не дают - это видно в логе', () => {
  const { dir } = repo();
  const S = 'plugins/tdtl-team/skills/a/scripts';
  const cases = [
    { [`${S}/test_a.mjs`]: 'x\n', 'plugins/tdtl-team/hooks/test_guard.mjs': 'x\n', '.github/merge-gate/test_merge_gate.mjs': 'x\n' },
    { [`${S}/testdata/a.json`]: '{}\n', [`${S}/fixtures/b/c.txt`]: 'x\n' },
    { 'specs/T-1/spec.md': 'x\n', 'README.md': 'readme 2\n', 'docs/CLAUDE.md': 'x\n', '.gitignore': 'x\n' },
  ];
  for (const files of cases) {
    const last = git(dir, 'rev-parse', 'HEAD');
    commit(dir, 'T-12 (#179)', files);
    const s = studio({ last });
    const out = report(dir, s);
    assert.equal(s.posts.length, 0, `${Object.keys(files).join(', ')}\n${out}`);
    assert.ok(out.includes('Номер Системы не меняется'), out);
    assert.ok(!warned(out), out);
  }
});

test('T-1564 AC-2: plugin.json - смена только version частью не считается, правка другого поля - правка плагина', () => {
  const { dir } = repo();
  const cases = [
    [plugin('0.1.1'), []],
    [plugin('0.1.2', { description: 'Новое описание' }), [SKILLS]],
    [plugin('0.1.2', { description: 'Ещё новее' }), [SKILLS]],
    [plugin('0.1.2', { description: 'Ещё новее', keywords: ['a'] }), [SKILLS]],
  ];
  for (const [json, parts] of cases) {
    const last = git(dir, 'rev-parse', 'HEAD');
    commit(dir, 'T-13 (#180)', { [PLUGIN]: json });
    const s = studio({ last });
    const out = report(dir, s);
    assert.deepEqual(s.journal[0]?.parts ?? [], parts, `${json}\n${out}`);
  }
});

test('T-1564 AC-2: слияние, где менялись только тесты, - версия плагина поднята, номера Системы нет', () => {
  const w = world(), s = studio({ last: w.added });
  w.merge('T-14 Тест (#181)', { 'plugins/tdtl-team/skills/a/scripts/test_a.mjs': 'x\n' });
  const r = runJob(w, s);
  assert.equal(w.version(), '0.1.1', r.out);
  assert.equal(s.posts.length, 0, r.out);
  assert.ok(r.out.includes('Номер Системы не меняется'), r.out);
});

// ---------- AC-3 ----------
test('T-1564 AC-3: Studio не ответила, отказала или нет ключа - предупреждение, код 0, ключа и ответа в логе нет', () => {
  const { dir, added } = repo();
  commit(dir, 'T-15 (#182)', { [SKILL]: 'x\n' });
  const bad = (sha) => ({ status: 200, json: { repo: 'team-plugin', last: { version: '1.0.6', sha } } });
  const cases = [
    ['нет связи', { queue: { GET: [{ throw: `сеть ${KEY}` }] } }],
    ['чтение 500', { queue: { GET: [{ status: 500 }] } }],
    ['чтение непонятно', { queue: { GET: [{ status: 200, text: 'не json' }] } }],
    ['вместо коммита - ключ git', { queue: { GET: [bad('--output=x')] } }],
    ['запись 401', { queue: { POST: [{ status: 401 }] } }],
    ['запись 400', { queue: { POST: [{ status: 400 }] } }],
    ['запись 500', { queue: { POST: [{ status: 500 }] } }],
    ['запись без связи', { queue: { POST: [{ throw: 'сеть' }] } }],
    ['ответ непонятен', { queue: { POST: [{ status: 200, json: {} }] } }],
    ['нет ключа', {}, { TRACKER_VERDICTS_KEY: '' }],
    ['нет адреса', {}, { TRACKER_VERDICTS_URL: '' }],
  ];
  for (const [what, o, env] of cases) {
    const s = studio({ last: added, ...o });
    const out = report(dir, s, env);
    assert.ok(warned(out), `${what}: нет предупреждения\n${out}`);
    assert.ok(!/Номер Системы 1\./.test(out), `${what}: номер назван\n${out}`);
    assert.equal(s.journal.length, 0, what);
    if (env) assert.equal(s.calls.length, 0, `${what}: без ключа и адреса запросов нет`);
  }
});

test('T-1564 AC-3: 409 - прочитать заново, пересчитать состав и повторить; не больше трёх раз', () => {
  const { dir, added } = repo();
  const mid = commit(dir, 'T-16 (#183)', { 'CLAUDE.md': 'x\n' });
  commit(dir, 'T-17 (#184)', { [SKILL]: 'x\n' });
  const s = studio({ last: added, queue: { POST: [{ status: 409, setLast: { version: '1.0.7', sha: mid } }] } });
  const out = report(dir, s);
  assert.deepEqual(s.posts.map((p) => [p.body.prev, sorted(p.body.parts)]), [[added, sorted([SKILLS, RULES])], [mid, [SKILLS]]], out);
  assert.equal(s.journal.length, 1, out);
  const no = studio({ last: added, always: { POST: { status: 409 } } });
  const out2 = report(dir, no);
  assert.equal(no.posts.length, 3, out2);
  assert.ok(warned(out2), out2);
});

test('T-1564 AC-3: пропущенный выпуск входит в состав следующего', () => {
  const { dir, added } = repo();
  commit(dir, 'T-18 (#185)', { 'CLAUDE.md': 'x\n' });
  const s = studio({ last: added, queue: { GET: [{ throw: 'сеть' }] } });
  report(dir, s);
  assert.equal(s.journal.length, 0);
  commit(dir, 'T-19 (#186)', { [SKILL]: 'x\n' });
  const out = report(dir, s);
  assert.deepEqual([sorted(s.journal[0]?.parts ?? []), sorted(s.journal[0]?.prs ?? [])], [sorted([SKILLS, RULES]), [185, 186]], out);
});

test('T-1564 AC-3: не дошёл самый первый отчёт - следующий берёт состав с начала отчётов', () => {
  const { dir } = repo();
  const s = studio({ queue: { POST: [{ status: 500 }] } });
  report(dir, s);
  assert.equal(s.journal.length, 0);
  commit(dir, 'T-20 (#187)', { [SKILL]: 'x\n' });
  const out = report(dir, s);
  assert.deepEqual([s.journal[0]?.prev, sorted(s.journal[0]?.parts ?? []), sorted(s.journal[0]?.prs ?? [])], [null, sorted([SKILLS, CI]), [160, 187]], out);
});

test('T-1564 AC-3: отказ Studio job не роняет - версия плагина выпущена; упал сам скрипт - шаг всё равно зелёный и предупреждает', () => {
  const w = world(), s = studio({ last: w.added, always: { GET: { status: 500 } } });
  w.merge('T-21 (#188)', { [SKILL]: 'x\n' });
  const r = runJob(w, s);
  assert.equal(r.failed, false, r.out);
  assert.equal(w.version(), '0.1.1', r.out);
  assert.ok(warned(r.out), r.out);
  const { job, rep } = stepsOf();
  const empty = fresh('empty');
  mkdirSync(empty);
  const crash = spawnSync('bash', ['-e', '-c', fill(job.steps[rep].run, ctxOf())], { cwd: empty, env: baseEnv(), encoding: 'utf8' });
  assert.equal(crash.status, 0, `шаг отчёта уронил job:\n${crash.stdout}${crash.stderr}`);
  assert.ok(warned(crash.stdout), crash.stdout + crash.stderr);
});

test('T-1564 AC-3: подъём версии упал - о выпуске не сообщается: шаг отчёта без always() и failure()', () => {
  const w = world(), s = studio({ last: w.added });
  w.merge('T-22 (#189)', { [SKILL]: 'x\n' });
  const hook = join(w.origin, 'hooks', 'pre-receive');
  writeFileSync(hook, '#!/bin/sh\nexit 1\n');
  chmodSync(hook, 0o755);
  const r = runJob(w, s);
  assert.equal(r.failed, true, r.out);
  assert.equal(s.calls.length, 0, r.out);
});

// ---------- AC-4 ----------
test('T-1564 AC-4: повтор по тому же коммиту второго номера не даёт', () => {
  const { dir, added } = repo();
  commit(dir, 'T-23 (#190)', { [SKILL]: 'x\n' });
  const s = studio({ last: added });
  report(dir, s);
  const out = report(dir, s);
  assert.equal(s.journal.length, 1, out);
  assert.equal(s.posts.length, 1, 'уже записанный коммит повторно не отправляется');
  assert.ok(out.includes('1.0.7') && !warned(out), out);
});

test('T-1564 AC-4: отчёт - отдельный шаг после подъёма: кнопка дописывает выпуск, когда версия уже поднята, и второго номера не даёт', () => {
  const { job, bump, rep } = stepsOf();
  assert.ok(rep > bump, 'шаг отчёта - после подъёма');
  assert.ok(!job.steps[bump].run.includes(SCRIPT), 'отчёт не внутри шага подъёма: тот выходит раньше');
  const w = world(), s = studio({ last: w.added, queue: { POST: [{ status: 500 }] } });
  w.merge('T-24 (#191)', { [SKILL]: 'x\n' });
  const first = runJob(w, s);
  assert.equal(w.version(), '0.1.1', first.out);
  assert.equal(s.journal.length, 0, first.out);
  const released = w.head();
  const again = runJob(w, s, { event: 'workflow_dispatch' });
  assert.equal(w.head(), released, 'повтор версию второй раз не поднимает');
  assert.equal(s.journal.length, 1, again.out);
  assert.deepEqual([s.journal[0].sha, s.journal[0].app_version], [released, '0.1.1']);
  const third = runJob(w, s, { event: 'workflow_dispatch' });
  assert.equal(s.journal.length, 1, third.out);
});

// ---------- AC-5 ----------
test('T-1564 AC-5: в шапке сценария сказано: слияние токеном Actions его не будит, отчёт в Studio тогда шлёт кнопка', () => {
  const raw = text('.github/workflows/version.yml');
  const head = raw.slice(0, raw.search(/^name:/m)).replace(/\n#\s*/g, ' ');
  for (const re of [/Studio/, /токеном Actions/, /кнопк/i, /workflow_dispatch/]) assert.match(head, re);
  assert.ok('workflow_dispatch' in versionYml().on, 'кнопки нет');
});

// ---------- AC-6 ----------
test('T-1564 AC-6: ключ Studio отдан только шагу отчёта', () => {
  const { job, rep } = stepsOf();
  const wf = versionYml();
  assert.equal(job.steps[rep].env?.TRACKER_VERDICTS_KEY, '${{ secrets.TRACKER_VERDICTS_KEY }}');
  // весь сценарий без шага отчёта: ни на уровне сценария и job, ни в других шагах ключа нет
  const rest = JSON.stringify({ ...wf, jobs: Object.values(wf.jobs).map((j) => ({ ...j, steps: (j.steps ?? []).filter((s) => !String(s.run ?? '').includes(SCRIPT)) })) });
  assert.ok(!rest.includes('TRACKER_VERDICTS_KEY'), 'ключ виден не только шагу отчёта');
  const code = text('.github/workflows/version.yml').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  assert.deepEqual([...code.matchAll(/secrets\.(\w+)/g)].map((m) => m[1]), ['MAIN_PUSH_KEY', 'TRACKER_VERDICTS_KEY']);
  assert.doesNotMatch(code, /toJSON\(\s*secrets|secrets:\s*inherit/);
});

test('T-1564 AC-6: сценарий с отчётом работает только на main - на PR и других ветках не запускается', () => {
  const wf = versionYml();
  const { job } = stepsOf();
  assert.deepEqual(sorted(Object.keys(wf.on)), ['push', 'workflow_dispatch']);
  assert.deepEqual([wf.on.push.branches].flat(), ['main']);
  for (const event of ['push', 'workflow_dispatch']) {
    assert.equal(jobIf(job, ctxOf({ event })), true, `${event} на main`);
    assert.equal(jobIf(job, ctxOf({ event, ref: 'refs/heads/claude/T-1-x' })), false, `${event} на другой ветке`);
  }
  assert.equal(jobIf(job, ctxOf({ actor: 'github-actions[bot]' })), false, 'защита от цикла осталась');
});

// ---------- CI ----------
test('T-1564: CI запускает тест сценария из корня репозитория', () => {
  const steps = yaml(text('.github/workflows/ci.yml')).jobs.checks.steps;
  const step = steps.find((s) => String(s.run ?? '').includes('node .github/system-release/test_system_release.mjs'));
  assert.ok(step, 'в job checks сценария ci.yml нет запуска нового теста');
  assert.equal(step['working-directory'], '.');
});
