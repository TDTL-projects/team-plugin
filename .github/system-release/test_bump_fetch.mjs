// node .github/system-release/test_bump_fetch.mjs - T-1564: push версии отказан, следом отказан fetch - шаг подъёма обязан упасть,
// иначе отчёт запишет в Studio коммит версии, которого в main нет. Шаги version.yml идут в bash на клоне с настоящим origin,
// git подменён обёрткой в PATH, сеть - поддельной Studio. Нужны git и bash.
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
const TMP = realpathSync(mkdtempSync(join(tmpdir(), 't1564f-')));
after(() => rmSync(TMP, { recursive: true, force: true }));

const ENV = {
  PATH: process.env.PATH, HOME: TMP, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Тест', GIT_AUTHOR_EMAIL: 'test@example.kz', GIT_COMMITTER_NAME: 'Тест', GIT_COMMITTER_EMAIL: 'test@example.kz',
};
function sh(cwd, cmd, args, env = ENV) {
  return spawnSync(cmd, args, { cwd, env, encoding: 'utf8', timeout: 60_000 });
}
function git(cwd, ...args) {
  const r = sh(cwd, 'git', args);
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}
function commit(dir, msg, files) {
  for (const [p, v] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, p)), { recursive: true });
    writeFileSync(join(dir, p), v);
  }
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', msg);
  return git(dir, 'rev-parse', 'HEAD');
}
// скрипт шага: блок run: | шага с этим именем
function runOf(name) {
  const lines = readFileSync(join(ROOT, '.github/workflows/version.yml'), 'utf8').replace(/\r/g, '').split('\n');
  let i = lines.findIndex((l) => l.trim() === `- name: ${name}`);
  assert.ok(i >= 0, `нет шага «${name}»`);
  while (i < lines.length && lines[i].trim() !== 'run: |') i++;
  const ind = lines[i].search(/\S/);
  const out = [];
  for (i++; i < lines.length && (lines[i].trim() === '' || lines[i].search(/\S/) > ind); i++) out.push(lines[i].slice(ind + 2));
  return out.join('\n');
}

test('T-1564 AC-3: push отказан, затем fetch отказан - шаг подъёма красный, отчёта нет, в Studio ничего не записано', () => {
  const seed = join(TMP, 'seed'), origin = join(TMP, 'origin.git'), runner = join(TMP, 'runner'), bin = join(TMP, 'bin');
  mkdirSync(seed);
  git(seed, 'init', '-q', '-b', 'main');
  commit(seed, 'начало', { [PLUGIN]: JSON.stringify({ name: 'tdtl-team', version: '0.1.0' }, null, 2) + '\n', [SKILL]: 'навык\n' });
  const added = commit(seed, 'T-1564 Отчёт о выпуске (#160)', { [SCRIPT]: readFileSync(join(ROOT, SCRIPT), 'utf8') });
  const merged = commit(seed, 'T-25 (#192)', { [SKILL]: 'навык 2\n' });
  git(TMP, 'clone', '-q', '--bare', seed, origin);
  git(TMP, 'clone', '-q', origin, runner);

  // поддельная Studio: знает коммит added, пишет все запросы в файл
  const calls = join(TMP, 'calls'), fake = join(TMP, 'fake.mjs');
  writeFileSync(fake, `
import { appendFileSync } from 'node:fs';
globalThis.fetch = async (url, init = {}) => {
  const method = init.method ?? 'GET';
  appendFileSync(${JSON.stringify(calls)}, method + '\\n');
  const json = method === 'GET' ? { repo: 'team-plugin', last: { version: '1.0.6', sha: ${JSON.stringify(added)} } } : { version: '1.0.7', duplicate: false };
  return new Response(JSON.stringify(json), { status: 200 });
};
`);
  // git: push отказан всегда, fetch после отказанного push - тоже
  const refusedPush = join(TMP, 'push-refused'), refusedFetch = join(TMP, 'fetch-refused');
  const real = sh(TMP, 'bash', ['-c', 'command -v git']).stdout.trim();
  mkdirSync(bin);
  writeFileSync(join(bin, 'git'), `#!/bin/sh
if [ "$1" = push ]; then : > '${refusedPush}'; exit 1; fi
if [ "$1" = fetch ] && [ -e '${refusedPush}' ]; then : > '${refusedFetch}'; exit 128; fi
exec '${real}' "$@"
`);
  chmodSync(join(bin, 'git'), 0o755);

  const env = { ...ENV, PATH: `${bin}:${ENV.PATH}`, NODE_OPTIONS: `--import ${pathToFileURL(fake).href}`, GITHUB_REPOSITORY: 'TDTL-projects/team-plugin', GITHUB_RUN_ID: '51' };
  const bump = sh(runner, 'bash', ['-e', '-c', runOf('Поднять версию, если её не подняли')], { ...env, MAIN_PUSH_KEY: '' });
  let out = bump.stdout + bump.stderr;
  // как в GitHub: следующий шаг (без always()) идёт только после зелёного
  if (bump.status === 0) {
    const rep = sh(runner, 'bash', ['-e', '-c', runOf('Сообщить Studio о выпуске')],
      { ...env, TRACKER_VERDICTS_URL: 'https://studio.example.kz/functions/v1/verdicts', TRACKER_VERDICTS_KEY: 'kluch' });
    out += rep.stdout + rep.stderr;
  }
  assert.ok(existsSync(refusedPush) && existsSync(refusedFetch), `до отказа push и fetch не дошло:\n${out}`);
  assert.notEqual(bump.status, 0, `шаг подъёма должен быть красным:\n${out}`);
  assert.ok(!existsSync(calls), `в Studio ушли запросы (${existsSync(calls) ? readFileSync(calls, 'utf8').trim() : ''}):\n${out}`);
  assert.equal(git(origin, 'rev-parse', 'main'), merged, 'main не менялся');
});
