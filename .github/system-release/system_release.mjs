// T-1564 (specs/T-1564/spec.md): плагин сообщает Studio о своём выпуске, и номер Системы растёт. Образец - scripts/system_release.ts tl-pm-demo (T-1555).
// Зовёт шаг отчёта сценария version.yml. Спрашивает у Studio последний записанный коммит (GET verdicts?release=1), по git собирает состав от него до HEAD
// и, если тронуты пути из PARTS, просит следующий номер (POST). Номер считает база, повтор даёт прежний. Выпуск не валит никогда: сбой - предупреждение
// и код 0, пропущенное войдёт в следующий номер. Ключ и тело ответа не печатаются.
//   node .github/system-release/system_release.mjs   (из корня репозитория; TRACKER_VERDICTS_URL, TRACKER_VERDICTS_KEY, GITHUB_RUN_ID)
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

// Единственное место списка: с «/» на конце - каталог от корня, без - файл. Названия - как в закрытом списке частей Studio
export const PARTS = {
  'plugins/tdtl-team/': 'навыки и агенты',
  'CLAUDE.md': 'правила репозитория',
  '.github/': 'сценарии и допуск',
  '.claude-plugin/': 'маркетплейс',
};

const REPO = 'team-plugin';
const SCRIPT = '.github/system-release/system_release.mjs';
const PLUGIN = 'plugins/tdtl-team/.claude-plugin/plugin.json';
const HEX40 = /^[0-9a-f]{40}$/;
const THREE = /^\d+\.\d+\.\d+$/;
const TRIES = 3;
const MAX_PRS = 500;

// Причина, по которой номера не будет: текст идёт в предупреждение, поэтому в нём нет ни ключа, ни ответа Studio
class Stop extends Error {}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
function read(what, ...args) {
  try {
    return git(...args);
  } catch {
    throw new Stop(`${what}: git не прочитал`);
  }
}

const pluginAt = (rev) => JSON.parse(read('plugin.json', 'show', `${rev}:${PLUGIN}`));
// смена одного поля version - сам подъём версии; всё прочее (и нечитаемый файл) - правка плагина
function onlyVersion(base, head) {
  try {
    const [{ version: a, ...was }, { version: b, ...now }] = [pluginAt(base), pluginAt(head)];
    return isDeepStrictEqual(was, now);
  } catch {
    return false;
  }
}

function counted(file, base, head) {
  const dirs = file.split('/');
  const name = dirs.pop();
  if (name.startsWith('test_') || dirs.includes('testdata') || dirs.includes('fixtures')) return false;
  return !(file === PLUGIN && onlyVersion(base, head));
}

function partsOf(files) {
  const has = (path) => files.some((f) => (path.endsWith('/') ? f.startsWith(path) : f === path));
  return Object.entries(PARTS).filter(([path]) => has(path)).map(([, part]) => part);
}

// тексты коммитов `git log --format=%B%x00`, новые сверху
const messages = (log) => log.split('\0').map((s) => s.trim()).filter(Boolean);
function prsOf(log) {
  const found = messages(log).map((m) => m.split('\n')[0]).map((s) => /\(#(\d{1,9})\)\s*$/.exec(s)?.[1] ?? /^Merge pull request #(\d{1,9})\b/.exec(s)?.[1]);
  return [...new Set(found.filter(Boolean).map(Number))].filter((n) => n > 0).slice(0, MAX_PRS).sort((a, b) => a - b);
}
// «Откат к 0.9.20» - не номер Системы; несколько откатов - берётся самый новый
function rollbackOf(log) {
  for (const m of messages(log)) {
    const v = /^[\s*-]*откат\s+(?:системы\s+к|к\s+системе)\s+(\d{1,6}\.\d{1,6}\.\d{1,6})(?!\.?\d)/im.exec(m)?.[1];
    if (v) return v;
  }
  return null;
}

// первый выпуск: состав - с коммита, который добавил этот скрипт (не дошедший первый отчёт так не теряется)
function firstBase() {
  const added = read('коммит, добавивший скрипт', 'log', '--diff-filter=A', '--format=%H', '--', SCRIPT).trim().split('\n').pop();
  if (!added) throw new Stop('не найден коммит, добавивший скрипт');
  return read('родитель коммита, добавившего скрипт', 'rev-parse', '--verify', '-q', `${added}^`).trim();
}

async function report() {
  const url = (process.env.TRACKER_VERDICTS_URL ?? '').trim();
  const key = (process.env.TRACKER_VERDICTS_KEY ?? '').trim();
  if (!url || !key) throw new Stop('нет адреса или ключа verdicts');
  const sha = read('выпускаемый коммит', 'rev-parse', 'HEAD').trim();

  const ask = async (query, body) => {
    let r;
    try {
      r = await fetch(`${url}?release=1${query}`, { method: body ? 'POST' : 'GET', headers: { 'x-verdicts-key': key, 'content-type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30_000) });
    } catch {
      throw new Stop('Studio не ответила');
    }
    return { status: r.status, json: await r.json().catch(() => null) };
  };

  for (let i = 1; i <= TRIES; i++) {
    const got = await ask(`&repo=${REPO}`);
    if (got.status !== 200) throw new Stop(`последний выпуск не прочитан, код ${got.status}`);
    const last = got.json?.last;
    if (last === undefined || (last && (!HEX40.test(String(last.sha)) || !THREE.test(String(last.version))))) throw new Stop('последний выпуск не разобран');
    if (last?.sha === sha) return console.log(`${sha.slice(0, 7)} уже записан: Система ${last.version}`);
    if (last) {
      try {
        git('merge-base', '--is-ancestor', last.sha, sha);
      } catch {
        throw new Stop(`записанный ${last.sha.slice(0, 7)} не входит в историю ${sha.slice(0, 7)} или неизвестен`);
      }
    }

    const base = last?.sha ?? firstBase();
    const files = read('изменённые файлы', '-c', 'core.quotePath=false', 'diff', '--name-only', '--no-renames', base, sha).split('\n').filter(Boolean);
    const parts = partsOf(files.filter((f) => counted(f, base, sha)));
    if (!parts.length) return console.log(`Номер Системы не меняется: от ${base.slice(0, 7)} до ${sha.slice(0, 7)} в списке путей изменений нет (файлов: ${files.length})`);
    const log = read('тексты коммитов', 'log', '--first-parent', '--format=%B%x00', `${base}..${sha}`);
    const rollback = rollbackOf(log);

    const r = await ask('', { repo: REPO, sha, prev: last?.sha ?? null, prs: prsOf(log), parts, app_version: pluginAt(sha).version,
      run_url: `https://github.com/TDTL-projects/${REPO}/actions/runs/${process.env.GITHUB_RUN_ID}`, rollback_to: rollback });
    if (r.status === 409 && i < TRIES) {
      console.log('Другой выпуск записался раньше - перечитываю');
      continue;
    }
    const version = String(r.json?.version ?? '');
    if (r.status !== 200 || !THREE.test(version)) throw new Stop(`Studio ответила кодом ${r.status}`);
    console.log(`Номер Системы ${version}${r.json.duplicate === true ? ' (уже был записан)' : ''}: ${parts.join(', ')}`);
    if (r.json.rollback_unknown === true) console.log(`::warning::Номера ${rollback}, к которому откатились, в журнале Системы нет - в записи не назван`);
    return;
  }
}

// при импорте (тест берёт PARTS) скрипт ничего не делает
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    await report();
  } catch (err) {
    console.log(`::warning::Номер Системы не записан: ${err instanceof Stop ? err.message : `сбой (${err?.name ?? 'ошибка'})`}`);
  }
}
