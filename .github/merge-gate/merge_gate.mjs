// T-1515 (волна 1 автономной Фабрики, договор C): статус «Studio: допуск» на голове PR team-plugin.
// Сценарий .github/workflows/merge-gate.yml берёт этот файл из main; код PR не запускается, список файлов PR - через REST API.
// need_review - по стоп-списку CLAUDE.md (правки проверок и правила проверяющих); Studio - функция verdicts ?gate=1 (ключ TRACKER_VERDICTS_KEY).
// Нет ключа или Studio не ответила - статус pending или failure, никогда success. Автослияния в team-plugin нет.
//   node .github/merge-gate/merge_gate.mjs <PR>   (GH_TOKEN, GITHUB_REPOSITORY, TRACKER_VERDICTS_URL, TRACKER_VERDICTS_KEY, RUN_URL)

export const CONTEXT = 'Studio: допуск';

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
// files - [{filename, previous_filename?}] из GET /pulls/N/files: переименование считается и по старому пути (увести файл из-под правила нельзя).
export function needReview(files) {
  const why = [];
  for (const f of files ?? []) {
    for (const p of [f.filename, f.previous_filename].filter(Boolean)) {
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
  if (pr.state !== 'open') { console.log(`PR #${n} закрыт — статус не ставлю`); return; }
  const sha = pr.head.sha;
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
    body: { repo: repo.split('/').pop(), pr: n, sha, need_review: review.need, need_yes: review.need, task_id: taskOf(pr.head.ref, pr.title) ?? undefined } });
  console.log(`PR #${n} ${sha.slice(0, 7)}: need_review=${review.need}${review.why.length ? ` (${review.why.join('; ')})` : ''}; ${gate.state} — ${gate.description}`);
  await gh('POST', `/statuses/${sha}`, { state: gate.state, context: CONTEXT, description: gate.description, target_url: process.env.RUN_URL || undefined });
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });
