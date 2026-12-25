// T-1515 (волна 1 автономной Фабрики, договор C): статус «Studio: допуск» на голове PR team-plugin.
// Сценарий .github/workflows/merge-gate.yml берёт этот файл из main; код PR не запускается, список файлов PR - через REST API.
// need_review - по стоп-списку CLAUDE.md (правки проверок и правила проверяющих); Studio - функция verdicts ?gate=1 (ключ TRACKER_VERDICTS_KEY).
// T-1538: статус - «можно сливать» целиком: success только при допуске Studio и законченном зелёном CI на этом SHA (headStatus).
// Нет ключа или Studio не ответила - статус pending или failure, никогда success. Автослияния в team-plugin нет.
//   node .github/merge-gate/merge_gate.mjs <PR>   (GH_TOKEN, GITHUB_REPOSITORY, TRACKER_VERDICTS_URL, TRACKER_VERDICTS_KEY, RUN_URL, RUN_SHA)

export const CONTEXT = 'Studio: допуск';
// имя job сценария merge-gate.yml: своя проверка в счёт CI не входит
const GATE_JOB = 'Studio — допуск';
// имя job сценария ci.yml: по этой проверке узнаётся набор CI
const CI_JOB = 'checks';

// CLAUDE.md, «Стоп-список»: навыки asterion и munin, take-task, dedal-dev, агенты reviewer и spec-tests, CI и сценарии, хуки, настройки,
// сам CLAUDE.md (в нём стоп-список). Это правки проверок - нужен вердикт проверяющего на этот SHA.
const REVIEW = [
  [/^plugins\/tdtl-team\/skills\/(asterion|munin)\//, 'правила проверяющих'],
  [/^plugins\/tdtl-team\/skills\/(take-task|dedal-dev)\//, 'правила конвейера и Дедала'],
  [/^plugins\/tdtl-team\/agents\/(reviewer|spec-tests)\.md$/, 'агенты проверки'],
  [/^\.github\//, 'сценарии GitHub'],
  [/^plugins\/tdtl-team\/hooks\//, 'хуки'],
  [/(^|\/)(settings(\.local)?\.json|\.mcp\.json|marketplace\.json)$/, 'настройки'],
  [/^CLAUDE\.md$/, 'стоп-список'],
];
// Кнопка человека (need_yes) - только права и то, что решает о слиянии (CLAUDE.md, «Стоп-список»; СП-89, D-0209). Остальные правки
// проверок держит вердикт. Тесты программ (.github/<папка>/test_*.mjs|js|py) кнопки не ждут: их ослабление видит вердикт.
// В workflows/ исключения нет: GitHub запустит там файл с любым именем.
const KEY = [
  /^plugins\/tdtl-team\/hooks\//,
  /(^|\/)(settings(\.local)?\.json|\.mcp\.json|marketplace\.json)$/,
  /^\.github\/(?!(?!workflows\/)[^/]+\/test_[^/]*\.(mjs|js|py)$)/,
  /^plugins\/tdtl-team\/skills\/(take-task\/scripts\/(gate|lane)|dedal-dev\/scripts\/label-gate)\.mjs$/,
];
const paths = (f) => [f.filename, f.previous_filename].filter(Boolean);
export const needYes = (files) => (files ?? []).some((f) => paths(f).some((p) => KEY.some((re) => re.test(p))));

// files - [{filename, previous_filename?}] из GET /pulls/N/files: переименование считается и по старому пути (увести файл из-под правила нельзя).
export function needReview(files) {
  const why = [];
  for (const f of files ?? []) {
    for (const p of paths(f)) {
      const hit = REVIEW.find(([re]) => re.test(p));
      if (hit) { why.push(`${p} — ${hit[1]}`); break; }
    }
  }
  return { need: why.length > 0, why };
}

export const short = (s) => { const t = String(s).replace(/\s+/g, ' ').trim(); return t.length > 140 ? t.slice(0, 139) + '…' : t; };

export function gateState(data, sha) {
  const blockers = Array.isArray(data?.blockers) ? data.blockers.map(String) : [];
  const checks = Array.isArray(data?.checks) ? data.checks : [];
  const bad = (d) => ({ allowed: false, state: 'failure', description: short(d), blockers: blockers.length ? blockers : [d] });
  if (!data || typeof data !== 'object' || typeof data.allowed !== 'boolean') return bad('Studio ответила непонятно — допуска нет');
  if (data.sha && String(data.sha).toLowerCase() !== sha.toLowerCase()) return bad(`Studio ответила про другой коммит ${String(data.sha).slice(0, 7)}`);
  if (data.allowed === true && !blockers.length) return { allowed: true, state: 'success', description: 'допуск есть', blockers: [] };
  const first = blockers[0] ?? 'допуска нет';
  const rejected = checks.some((c) => c?.status === 'rejected');
  return { allowed: false, state: rejected ? 'failure' : 'pending', description: short(first), blockers: blockers.length ? blockers : [first] };
}

export async function callGate({ url, key, body, fetch: f = globalThis.fetch, timeoutMs = 15000 }) {
  const no = (state, d) => ({ allowed: false, state, description: short(d), blockers: [d] });
  if (!key) return no('pending', 'нет ключа Studio (секрет TRACKER_VERDICTS_KEY) — допуска нет');
  if (!url) return no('pending', 'нет адреса Studio — допуска нет');
  if (!/^[0-9a-f]{40}$/.test(body.sha)) return no('failure', 'нужен полный SHA головы PR');
  // проверку заводят по задаче: номера нет ни в ветке, ни в названии PR - Studio не зовём (она ответила бы отказом), ждём правки названия
  if (body.need_review && !body.task_id) return no('pending', 'в названии PR нет номера задачи T-… — проверку правки проверок не завести');
  let res;
  try {
    res = await f(`${url}?gate=1`, { method: 'POST', headers: { 'x-verdicts-key': key, 'content-type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    const late = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    return no('failure', late ? 'Studio не ответила: предел времени — допуска нет' : 'Studio не ответила: сеть — допуска нет');
  }
  if (res.status !== 200) return no('failure', `Studio не ответила: ${res.status} — допуска нет`);
  let data;
  try { data = JSON.parse(await res.text()); } catch { return no('failure', 'Studio ответила непонятно — допуска нет'); }
  return gateState(data, body.sha);
}

export const taskOf = (head, title) => String(head ?? '').match(/T-[0-9]{4,}/)?.[0] ?? String(title ?? '').match(/^\s*(T-[0-9]{4,})\b/)?.[1] ?? null;

// ---------- T-1538: статус на голове PR = Studio + CI ----------
const GREEN = new Set(['success', 'skipped', 'neutral']);
// чужие приложения висят в queued навсегда - это не CI
const ours = (x) => x?.app?.slug === 'github-actions';

// CI на SHA по check-suites и check-runs головы. Набор CI - последний набор с проверкой checks.
function ciState(suites, runs) {
  const all = (runs ?? []).filter(ours);
  const inSuite = (id) => all.filter((r) => r.check_suite?.id === id);
  const ciId = Math.max(0, ...all.filter((r) => r.name === CI_JOB).map((r) => Number(r.check_suite?.id) || 0));
  const actions = (suites ?? []).filter(ours);
  // новый CI, у которого проверки checks ещё нет: итог прежнего уже не годится
  const newer = actions.some((s) => s.id > ciId && s.status !== 'completed' && !inSuite(s.id).some((r) => r.name === GATE_JOB));
  if (newer) return { state: 'pending', description: 'ждём CI: новый запуск' };
  const suite = actions.find((s) => s.id === ciId);
  if (!suite) return { state: 'pending', description: `ждём CI: проверки ${CI_JOB} ещё нет` };
  const mine = inSuite(ciId).filter((r) => r.name !== GATE_JOB);
  const red = mine.filter((r) => r.status === 'completed' && !GREEN.has(r.conclusion)).map((r) => r.name);
  if (red.length) return { state: 'failure', description: `CI красный: ${red.join(', ')}` };
  const going = mine.filter((r) => r.status !== 'completed').map((r) => r.name);
  if (suite.status !== 'completed' || going.length) return { state: 'pending', description: `ждём CI: ${going.join(', ') || 'набор проверок ещё идёт'}` };
  if (!GREEN.has(suite.conclusion)) return { state: 'failure', description: `CI: ${suite.conclusion}` };
  if (!mine.some((r) => r.name === CI_JOB && r.conclusion === 'success')) return { state: 'failure', description: `CI: ${CI_JOB} не зелёный` };
  return { state: 'success', description: 'CI зелёный' };
}

// Что писать в статус: худшее из Studio и CI; в описании - причина Studio, затем CI.
export function headStatus(gate, suites, runs) {
  const ci = ciState(suites, runs);
  const studio = gate.allowed && gate.state === 'success' ? 'success' : gate.state === 'failure' ? 'failure' : 'pending';
  const states = [studio, ci.state];
  const state = states.includes('failure') ? 'failure' : states.includes('pending') ? 'pending' : 'success';
  const why = [studio === 'success' ? '' : gate.description, ci.state === 'success' ? '' : ci.description].filter(Boolean);
  return { state, description: short(why.join('; ') || 'допуск есть, CI зелёный') };
}

// Причина не ставить статус: PR закрыт или конец CI был не на голове PR.
export function skipStatus({ open, head, runSha }) {
  if (!open) return 'PR закрыт';
  if (runSha && runSha !== head) return `CI кончился на ${runSha.slice(0, 7)}, а голова PR уже ${head.slice(0, 7)}`;
  return null;
}

async function main() {
  const repo = process.env.GITHUB_REPOSITORY || 'TDTL-projects/team-plugin';
  const token = process.env.GH_TOKEN || '';
  const n = Number(process.argv[2] ?? process.env.PR);
  if (!token) throw new Error('нет GH_TOKEN');
  if (!Number.isInteger(n) || n <= 0) throw new Error('нет номера PR');
  const gh = async (method, path, body) => {
    const res = await fetch(`https://api.github.com/repos/${repo}${path}`, { method, body: body ? JSON.stringify(body) : undefined,
      headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' } });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${data?.message ?? ''}`);
    return data;
  };
  const pr = await gh('GET', `/pulls/${n}`);
  const sha = pr.head.sha;
  const skip = skipStatus({ open: pr.state === 'open', head: sha, runSha: process.env.RUN_SHA });
  if (skip) { console.log(`PR #${n}: ${skip} — статус не ставлю`); return; }
  const files = [];
  for (let page = 1; page <= 30; page++) {
    const part = await gh('GET', `/pulls/${n}/files?per_page=100&page=${page}`);
    files.push(...part);
    if (part.length < 100) break;
  }
  // GitHub отдаёт не больше 3000 файлов: больше - допуск не выдаём вслепую
  if (files.length >= 3000) throw new Error('в PR больше 3000 файлов — список неполный');
  // голова сдвинулась, пока читали файлы, - статус на неё поставит следующий запуск (synchronize)
  if ((await gh('GET', `/pulls/${n}`)).head.sha !== sha) { console.log(`PR #${n}: голова сдвинулась — жду следующего запуска`); return; }
  const review = needReview(files);
  const gate = await callGate({ url: process.env.TRACKER_VERDICTS_URL ?? '', key: (process.env.TRACKER_VERDICTS_KEY ?? '').trim(),
    body: { repo: repo.split('/').pop(), pr: n, sha, need_review: review.need, need_yes: needYes(files), task_id: taskOf(pr.head.ref, pr.title) ?? undefined } });
  console.log(`PR #${n} ${sha.slice(0, 7)}: need_review=${review.need}${review.why.length ? ` (${review.why.join('; ')})` : ''}; Studio: ${gate.state} — ${gate.description}`);
  // все страницы: на голове после перезапусков CI проверок может быть больше сотни
  const pages = async (path, key) => {
    const out = [];
    for (let page = 1; page <= 30; page++) {
      const part = (await gh('GET', `${path}?per_page=100&page=${page}`))[key];
      out.push(...part);
      if (part.length < 100) return out;
    }
    throw new Error(`${path}: список проверок неполный`);
  };
  // проверки читаем после ответа Studio - как можно ближе к записи статуса
  const suites = await pages(`/commits/${sha}/check-suites`, 'check_suites');
  const runs = await pages(`/commits/${sha}/check-runs`, 'check_runs');
  const status = headStatus(gate, suites, runs);
  console.log(`PR #${n}: статус ${status.state} — ${status.description}`);
  await gh('POST', `/statuses/${sha}`, { state: status.state, context: CONTEXT, description: status.description, target_url: process.env.RUN_URL || undefined });
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });
