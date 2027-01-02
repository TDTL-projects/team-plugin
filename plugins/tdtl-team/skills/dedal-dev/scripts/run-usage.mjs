#!/usr/bin/env node
// Навык dedal-dev (T-0776, учёт расхода T-0772): сумма токенов текущей сессии Claude Code для строки «сессия» в dev_run.
//   node run-usage.mjs [--since <ISO начала запуска>] [путь к расшифровке .jsonl]
//   node run-usage.mjs --roles --since <ISO начала запуска> [путь]   — строки ролей для dev_run (T-0871), JSON-массив
// Без аргумента — самый свежий *.jsonl из папки текущего каталога и из всех папок ~/.claude/projects/ (T-0814) (имя папки — путь cwd,
// где «/» и «.» заменены на «-»; корень настроек можно сменить переменной CLAUDE_CONFIG_DIR).
// Печатает JSON {tokens_in, tokens_out, tokens_total, tool_calls, started_at, ended_at, model, tokens_cache_read, tokens_cache_write, cost_usd}.
// tokens_cache_read и tokens_cache_write (T-2204) — кэш только ведущей, без ролей; в tokens_in он тоже входит. Ответов ведущей нет — полей нет.
// С --since (T-1603) токены, вызовы, модель, начало и конец — тоже только по записям ведущего не раньше начала (граница та же,
// что у цены; запись без отметки времени не считается). Записей нет или --since не читается — этих полей нет; null не печатаем.
// Нет cost_usd — поле no_price_reason: «среда не отдала расход», «нет цены модели» или «расход не посчитан» (в этом порядке).
// cost_usd — оценка по ценам API (PRICES ниже) на момент вызова: ответы ведущей сессии и ролей (субагенты — файлы
// <сессия>/subagents/*.jsonl) с отметкой времени не раньше --since — начала этого запуска (в одной сессии бывает несколько
// запусков: без --since цена копилась бы за всю сессию и задваивалась). Ответы после вызова и роли, которые ещё идут, в неё
// не попадают. Модель без цены, режим fast, многошаговый ответ (usage.iterations) — cost_usd нет: строка останется
// в dev_run unpriced, не выдумываем.
// Нет файла — код 0: честно, среда не отдала. Без --since печатает {}, с --since — только no_price_reason.
//
// ВНИМАНИЕ: формат расшифровки и полей message.usage в документации Claude Code не описан. Здесь — то, что видно в файлах
// на 27.11.2026; проверит проба T-0782. Что заметили:
//  - один ответ модели пишется несколькими записями type=assistant (по одной на блок content) с тем же message.id
//    и той же usage — usage берём один раз на message.id (последнюю), иначе сумма раздувается в 2–7 раз;
//  - tokens_in = input_tokens + cache_read_input_tokens + cache_creation_input_tokens; tokens_out = output_tokens;
//  - в токенах записи субагентов (isSidechain) не считаем — их пишут строками ролей; в cost_usd считаем;
//  - вызовы инструментов — блоки content с type=tool_use; длительность — от первой до последней отметки timestamp.
// Без сети, без внешних команд, файлы не пишет.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** Папка расшифровок для каталога cwd. */
export function projectDir(cwd, base = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude")) {
  return join(base, "projects", cwd.replace(/[/.]/g, "-"));
}

/** Самый свежий *.jsonl в папке (по времени изменения) или null. */
export function latestJsonl(dir) {
  if (!existsSync(dir)) return null;
  let best = null;
  let names;
  try { names = readdirSync(dir); } catch { return null; }   // не папка (.DS_Store и т.п.)
  for (const name of names) {
    if (!name.endsWith(".jsonl")) continue;
    const p = join(dir, name);
    let st;
    try { st = statSync(p); } catch { continue; }
    if (!st.isFile()) continue;
    if (!best || st.mtimeMs > best.t) best = { p, t: st.mtimeMs };
  }
  return best ? best.p : null;
}

const n = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** T-1603: общий отбор по отметке времени для токенов и цены: не раньше since (включительно), сравнивается время, а не строка;
 *  запись без отметки не проходит, кривой since не пропускает ничего; since === null — проходит всё. */
function notBefore(since) {
  if (since === null) return () => true;
  const from = Date.parse(since);
  return (o) => typeof o.timestamp === "string" && Date.parse(o.timestamp) >= from;
}

/** Сумма по строкам расшифровки. Пустой результат — {}. sidechain: true — считать и записи субагента (файл роли). */
export function summarize(text, { sidechain = false, since = null } = {}) {
  const inRange = notBefore(since);
  const usage = new Map(); // message.id → {usage, model}
  let anon = 0;
  const tools = new Set();
  let toolsNoId = 0;
  let first = null, last = null;
  for (const line of String(text).split("\n")) {
    if (!line.trim()) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (!o || typeof o !== "object") continue;
    if (o.isSidechain === true && !sidechain) continue;
    if (!inRange(o)) continue;
    if (typeof o.timestamp === "string" && !Number.isNaN(Date.parse(o.timestamp))) {
      if (!first || Date.parse(o.timestamp) < Date.parse(first)) first = o.timestamp;
      if (!last || Date.parse(o.timestamp) > Date.parse(last)) last = o.timestamp;
    }
    if (o.type !== "assistant" || !o.message || typeof o.message !== "object") continue;
    const m = o.message;
    if (m.usage && typeof m.usage === "object") usage.set(m.id ? `id:${m.id}` : `anon:${anon++}`, { u: m.usage, model: m.model });
    if (Array.isArray(m.content)) {
      for (const c of m.content) {
        if (c && c.type === "tool_use") c.id ? tools.add(c.id) : toolsNoId++;
      }
    }
  }
  if (!usage.size && !first) return {};
  let tin = 0, tout = 0;
  const models = new Map();
  for (const { u, model } of usage.values()) {
    tin += n(u.input_tokens) + n(u.cache_read_input_tokens) + n(u.cache_creation_input_tokens);
    tout += n(u.output_tokens);
    if (typeof model === "string" && model && !model.startsWith("<")) models.set(model, (models.get(model) ?? 0) + 1);
  }
  const model = [...models.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
  return { tokens_in: tin, tokens_out: tout, tokens_total: tin + tout, tool_calls: tools.size + toolsNoId,
    started_at: first, ended_at: last, model };
}

/** T-2204: чтение и запись кэша ведущей сессии; отбор тот же, что у summarize (без субагентов, usage один раз на message.id).
 *  Ответов нет — {}: «не знаем», а не ноль. */
function cacheTokens(text, since) {
  const usage = new Map();
  let anon = 0;
  const inRange = notBefore(since);
  for (const line of String(text).split("\n")) {
    if (!line.trim()) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (!o || o.type !== "assistant" || o.isSidechain === true || !inRange(o)) continue;
    const m = o.message;
    if (m && typeof m === "object" && m.usage && typeof m.usage === "object") usage.set(m.id ? `id:${m.id}` : `anon:${anon++}`, m.usage);
  }
  if (!usage.size) return {};
  let read = 0, write = 0;
  for (const u of usage.values()) { read += n(u.cache_read_input_tokens); write += n(u.cache_creation_input_tokens); }
  return { tokens_cache_read: read, tokens_cache_write: write };
}

/** Самый свежий *.jsonl ведущей сессии во всех папках проектов (T-0814): расшифровка лежит в папке каталога, где сессия
 *  началась (в облаке — /home/user), а Дедал к концу запуска стоит в рабочей копии — поиск по cwd давал {}.
 *  Субагенты пишут в <папка>/<сессия>/subagents/ — туда не заходим. */
export function latestAnyJsonl(base = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude")) {
  const root = join(base, "projects");
  if (!existsSync(root)) return null;
  let best = null;
  let dirs;
  try { dirs = readdirSync(root); } catch { return null; }
  for (const name of dirs) {
    const p = latestJsonl(join(root, name));
    if (!p) continue;
    let t;
    try { t = statSync(p).mtimeMs; } catch { continue; }
    if (!best || t > best.t) best = { p, t };
  }
  return best ? best.p : null;
}

// Цены API за 1 млн токенов: [ввод, вывод, чтение кэша]; запись в кэш — 1,25× ввода (5 минут) и 2× (час).
// Источник — справочник claude-api в Claude Code (таблица моделей и prompt-caching.md, кэш от 10.12.2026);
// поменялись цены или модель — поправить здесь и в тесте. Haiku 5.5 дороже на запросах длиннее 100 тыс. токенов;
// чтение кэша Haiku 5.5 (0,01 и 0,05) отдельно в справочнике не названо — допущение по общему «~0,1× ввода».
export const PRICES = {
  "claude-opus-5-6": [4, 20, 0.2],
  "claude-sonnet-5-6": [2, 10, 0.1],
  "claude-opus-5-5": [4, 20, 0.2],
  "claude-sonnet-5-5": [2, 10, 0.1],
  "claude-haiku-5-5": [0.1, 0.5, 0.01],
  "claude-fable-5-2": [8, 40, 0.2],
};
const HAIKU_LONG = [0.5, 2.5, 0.05];

const modelId = (model) => String(model ?? "").replace(/\[.*\]$/, "");

/** Цена одного ответа модели в долларах или null (модели нет в PRICES). */
export function priceOf(model, u) {
  const id = modelId(model);
  let p = PRICES[id];
  if (!p) return null;
  if (u.speed && u.speed !== "standard") return null;                                   // fast — другая цена
  if (Array.isArray(u.iterations) && u.iterations.length > 1) return null;              // шаги на стороне сервера
  const cc = u.cache_creation && typeof u.cache_creation === "object" ? u.cache_creation : null;
  let w5 = cc ? n(cc.ephemeral_5m_input_tokens) : n(u.cache_creation_input_tokens);
  const w1 = cc ? n(cc.ephemeral_1h_input_tokens) : 0;
  if (cc && !w5 && !w1) w5 = n(u.cache_creation_input_tokens);
  const prompt = n(u.input_tokens) + n(u.cache_read_input_tokens) + w5 + w1;
  if (id === "claude-haiku-5-5" && prompt > 100_000) p = HAIKU_LONG;
  const [pin, pout, pread] = p;
  return (n(u.input_tokens) * pin + n(u.output_tokens) * pout + n(u.cache_read_input_tokens) * pread
    + w5 * pin * 1.25 + w1 * pin * 2) / 1e6;
}

/** Ответы моделей из расшифровок (ведущая + субагенты): usage — один раз на message.id во всех файлах,
 *  записи isSidechain считаются (это роли). Кривой since — пусто. */
function answers(texts, since) {
  const inRange = notBefore(since);
  const seen = new Map();
  let anon = 0;
  for (const text of texts) {
    for (const line of String(text).split("\n")) {
      if (!line.trim()) continue;
      let o;
      try { o = JSON.parse(line); } catch { continue; }
      if (!o || o.type !== "assistant" || !o.message || typeof o.message !== "object") continue;
      const m = o.message;
      if (!m.usage || typeof m.usage !== "object") continue;
      if (!inRange(o)) continue;
      if (typeof m.model === "string" && m.model.startsWith("<")) continue; // служебные ответы без модели
      seen.set(m.id ? `id:${m.id}` : `anon:${anon++}`, { model: m.model, u: m.usage });
    }
  }
  return [...seen.values()];
}

/** T-1593: модели этого запуска, которых нет в PRICES: из-за одной такой вся сессия остаётся без цены. */
export function unpriced(texts, since = null) {
  return [...new Set(answers(texts, since).map((a) => modelId(a.model) || "(без имени)").filter((id) => !Object.hasOwn(PRICES, id)))].sort();
}

/** Цена сессии по текстам расшифровок. Модель без цены, кривой since, нет ни одного ответа — null. */
export function sessionCost(texts, since = null) {
  const list = answers(texts, since);
  if (!list.length) return null;
  let sum = 0;
  for (const { model, u } of list) {
    const c = priceOf(model, u);
    if (c === null) return null;
    sum += c;
  }
  return Math.round(sum * 10000) / 10000;
}

/** Тексты расшифровок субагентов этой сессии: <файл без .jsonl>/subagents/*.jsonl. */
export function subagentTexts(file) {
  const dir = join(file.replace(/\.jsonl$/, ""), "subagents");
  if (!existsSync(dir)) return [];
  let names;
  try { names = readdirSync(dir); } catch { return []; }
  const out = [];
  for (const name of names) {
    if (!name.endsWith(".jsonl")) continue;
    try { out.push(readFileSync(join(dir, name), "utf8")); } catch { /* нечитаемый — пропускаем */ }
  }
  return out;
}

// T-0871: агент → роль dev_run (имя с плагином и без). Другие агенты (Explore и т.п.) — не роль, строки нет.
export const ROLE_OF = Object.fromEntries(Object.entries({ "spec-tests": "тесты", "dev-executor": "исполнитель", reviewer: "ревьюер",
  "dev-checker": "проверяющий", "dev-tester": "тестировщик" }).flatMap(([a, r]) => [[a, r], [`tdtl-team:${a}`, r]]));

/** T-0871: строки ролей этого запуска — по одной на вызов роли (файл <сессия>/subagents/agent-<id>.jsonl, тип — agentType из
 *  agent-<id>.meta.json), начатый не раньше since. Модель — та, на которой роль отвечала (из ответов), а не та, что просили.
 *  Строки — по времени начала. Нет папки — []. */
export function roleRows(file, since) {
  return roleScan(file, since).rows;
}

/** T-0871 (доделка 01.12): строки ролей и что не прочиталось. missing — расшифровки субагентов этого запуска без читаемого meta
 *  (тип роли не узнать) и нечитаемые файлы: их число уходит в roles_error, и коннектор оставит комментарий в задаче, а не тишину. */
export function roleScan(file, since) {
  const from = Date.parse(since ?? "");
  if (!file || Number.isNaN(from)) return { rows: [], missing: 0, unreadable: 0, error: null };
  const dir = join(file.replace(/\.jsonl$/, ""), "subagents");
  if (!existsSync(dir)) return { rows: [], missing: 0, unreadable: 0, error: null };
  let names;
  try { names = readdirSync(dir); } catch { return { rows: [], missing: 0, unreadable: 0, error: "папка расшифровок ролей не читается" }; }
  const rows = [];
  let missing = 0, unreadable = 0;   // ревью PR #58: нечитаемый файл - не «без типа роли», отдельный счёт
  for (const name of names) {
    if (!name.endsWith(".jsonl")) continue;
    let meta = null, text;
    try { text = readFileSync(join(dir, name), "utf8"); } catch { unreadable++; continue; }
    const u = summarize(text, { sidechain: true });
    if (!u.started_at || Date.parse(u.started_at) < from) continue;
    try { meta = JSON.parse(readFileSync(join(dir, name.replace(/\.jsonl$/, ".meta.json")), "utf8")); } catch { missing++; continue; }
    const role = ROLE_OF[meta?.agentType];
    if (!role) continue;
    rows.push({ role, agent: meta.agentType, model: u.model, tokens_in: u.tokens_in, tokens_out: u.tokens_out, tokens_total: u.tokens_total,
      tool_calls: u.tool_calls, started_at: u.started_at, ended_at: u.ended_at });
  }
  rows.sort((a, b) => Date.parse(a.started_at) - Date.parse(b.started_at));
  return { rows, missing, unreadable, error: null };
}

export function main(argv) {
  // самый свежий из папки каталога и из всех папок: в папке рабочей копии может лежать старая расшифровка
  const mt = (p) => { try { return p ? statSync(p).mtimeMs : -1; } catch { return -1; } };
  argv = [...argv];
  let since = null;
  const ri = argv.indexOf("--roles");
  const roles = ri >= 0;
  if (roles) argv.splice(ri, 1);
  const si = argv.indexOf("--since");
  if (si >= 0) { since = argv[si + 1] ?? ""; argv.splice(si, 2); }                    // без значения — без цены
  let file = argv[0];
  if (!file) { const here = latestJsonl(projectDir(process.cwd())), any = latestAnyJsonl(); file = mt(any) > mt(here) ? any : here; }
  if (roles && (since === null || Number.isNaN(Date.parse(since)))) { console.error("как вызвать: node run-usage.mjs --roles --since <ISO начала запуска> [путь]"); return 2; }
  if (roles) { console.log(JSON.stringify(file && existsSync(file) ? roleRows(file, since) : [])); return 0; }
  let text;
  try { text = file ? readFileSync(file, "utf8") : null; } catch { text = null; }
  const out = text === null ? {} : { ...summarize(text, { since }), ...cacheTokens(text, since) };
  if (since !== null && out.model === null) delete out.model;                           // dev_run не принимает null
  let lost = [];
  // с --since у ведущего может не быть записей после начала, а цена и роли есть
  if (text !== null && (since !== null || Object.keys(out).length)) {
    const texts = [text, ...subagentTexts(file)];
    const cost = sessionCost(texts, since);
    if (cost !== null) out.cost_usd = cost;
    lost = cost === null ? unpriced(texts, since) : [];
    if (lost.length) console.error(`цены нет: в PRICES (run-usage.mjs) нет модели ${lost.join(", ")}`);   // не в JSON: он целиком уходит в dev_run
    // T-0871: с --since — строки ролей этого запуска тем же выводом (строка «сессия» уходит в dev_run одним вызовом)
    if (since !== null && !Number.isNaN(Date.parse(since))) {
      const r = roleScan(file, since);
      out.roles = r.rows;
      const err = [r.error, r.missing ? `расшифровок ролей без типа роли: ${r.missing}` : null,
        r.unreadable ? `расшифровок ролей не читаются: ${r.unreadable}` : null].filter(Boolean).join("; ");
      if (err) out.roles_error = err;
    }
  }
  if (since !== null && !("cost_usd" in out)) {
    out.no_price_reason = text === null ? "среда не отдала расход" : lost.length ? "нет цены модели" : "расход не посчитан";
  }
  console.log(JSON.stringify(out));
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)));
