// Хук PreToolUse (T-1418, часть T-1206 п.3): два правила учёта, которые навык dedal-dev держал только текстом.
// 1) Запуск Дедала: пишущий вызов трекера ключом «Дедал» — только после начала запуска `dev_run` `action: start` с run_key
//    в этой сессии (T-1415); любой `dev_run` этим ключом — только с run_key. До начала можно: «Дедал: не беру …», «Дедал: отложено …»,
//    «остановка» и «вопрос» (ранний выход, start.md), `dev_pause`, `take_for_dev`. Сессия Дедала — `whoami` этого подключения ответил «Дедал»
//    (по расшифровке сессии, transcript_path). Люди, Астерион, Паровоз, Мунин и другие ключи — без изменений.
// 2) Метка «автослияние» на PR tradelab-app — только в той же команде после `label-gate.mjs … &&` (dedal-dev/merge.md); снятие метки
//    и другие метки — без изменений; tl-pm-demo (своё автослияние, label-gate нет) и DocsSystem — без изменений.
// Читает JSON со stdin и файл расшифровки сессии. Сеть, запись файлов и внешние команды не используются. Сбой разбора — пропускает (код 0).
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

function deny(text) {
  process.stderr.write(text + "\n");
  process.exit(2);
}

const LABEL = "автослияние";
// Пишущие инструменты коннектора трекера (writes: true в mcp/tools.ts tl-pm-demo, 18.12); остальное — чтение, его хук не смотрит
const WRITES = new Set(["create_task", "update_task", "add_worklog", "add_comment", "add_finding", "set_finding_outcome", "send_message", "add_note",
  "update_note", "link_document", "unlink_document", "set_seed", "take_for_dev", "take_next_for_dev", "dev_pause", "dev_run", "set_dev", "set_priority",
  "decide_suggestion", "add_term", "update_term", "set_rule", "set_decision_item", "link_notes", "add_system_version", "add_assistant_version",
  "request_approval", "revoke_approval", "end_approval", "open_op", "op_step", "op_take", "op_out_of_turn", "op_limit", "op_area", "op_hot",
  "set_process", "set_catalog_status", "set_role"]);
const BEFORE_START = new Set(["dev_pause", "take_for_dev", "take_next_for_dev"]);

// Расшифровка: вызовы и ответы. Ответ — текст результата (строка или блоки text).
export function readTranscript(path) {
  const uses = [], results = new Map();
  if (typeof path !== "string" || !path || !existsSync(path)) return { uses, results };
  for (const line of readFileSync(path, "utf8").split("\n")) {
    if (!line.trim()) continue;
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    const content = e?.message?.content;
    if (!Array.isArray(content)) continue;
    for (const b of content) {
      if (b?.type === "tool_use") uses.push({ id: b.id, name: String(b.name || ""), input: b.input || {} });
      else if (b?.type === "tool_result") {
        const c = b.content;
        const text = typeof c === "string" ? c : Array.isArray(c) ? c.map((x) => (typeof x?.text === "string" ? x.text : "")).join("\n") : "";
        results.set(b.tool_use_id, { text, error: !!b.is_error });
      }
    }
  }
  return { uses, results };
}

const split = (name) => {
  const m = /^mcp__(.+)__([a-z_]+)$/.exec(name);
  return m ? { server: m[1], tool: m[2] } : null;
};

// Подключения, на чей whoami пришёл «Дедал» (ответ коннектора трекера: «Вы — Дедал, участник. …»).
export function dedalServers(tr) {
  const out = new Set();
  for (const u of tr.uses) {
    const s = split(u.name);
    if (!s || s.tool !== "whoami") continue;
    const r = tr.results.get(u.id);
    if (r && !r.error && /^\s*Вы — Дедал(,|\.|\s*$)/mu.test(r.text)) out.add(s.server);   // коннектор: «Вы — <имя>, участник.»
  }
  return out;
}

export function started(tr, server) {
  return tr.uses.some((u) => {
    const s = split(u.name);
    if (!s || s.server !== server || s.tool !== "dev_run" || u.input?.action !== "start") return false;
    const r = tr.results.get(u.id);
    return typeof u.input?.run_key === "string" && u.input.run_key.trim() !== "" && !!r && !r.error;
  });
}

// Правило 1. Возвращает текст отказа или null.
export function runRule(name, input, tr) {
  const s = split(name);
  if (!s || !WRITES.has(s.tool)) return null;
  if (!dedalServers(tr).has(s.server)) return null;
  if (s.tool === "dev_run") {
    if (["totals", "unpriced"].includes(input?.action)) return null;   // чтение расхода (wave.md п.14)
    if (typeof input?.run_key === "string" && input.run_key.trim()) return null;
    return "dev_run без run_key: у запуска Дедала один ключ (start.md, шаг 1, — код повода и время, например queue20261127T1000). Укажи run_key запуска.";
  }
  if (started(tr, s.server) || BEFORE_START.has(s.tool)) return null;
  if (s.tool === "add_worklog") {
    if (["остановка", "вопрос"].includes(input?.kind)) return null;
    if (/^\s*Дедал:\s+(не беру|отложено)/u.test(String(input?.done ?? ""))) return null;
  }
  return `Запись в трекер (${s.tool}) до начала запуска: сначала dev_run action: start с run_key и задачей (dedal-dev, start.md шаг 7). ` +
    "До начала можно только «Дедал: не беру …», «Дедал: отложено …», «остановку» или «вопрос» (ранний выход).";
}

// tradelab-app ли рабочая папка (как guard-tests: .git/config, без команд).
function cwdTradelab(start) {
  try {
    let dir = realpathSync(start);
    for (;;) {
      const g = join(dir, ".git");
      if (existsSync(g)) {
        let gitdir = g;
        if (statSync(g).isFile()) {
          const m = /^gitdir:\s*(.+)$/m.exec(readFileSync(g, "utf8"));
          if (!m) return false;
          gitdir = m[1].trim().startsWith("/") ? m[1].trim() : join(dir, m[1].trim());
          const cd = join(gitdir, "commondir");
          if (existsSync(cd)) gitdir = join(gitdir, readFileSync(cd, "utf8").trim());
        }
        return /^\s*url\s*=\s*\S*[\/:]TDTL-projects\/tradelab-app(\.git)?\/?\s*$/im.test(readFileSync(join(gitdir, "config"), "utf8"));
      }
      const up = dirname(dir);
      if (up === dir) return false;
      dir = up;
    }
  } catch {
    return false;
  }
}

// Правило 2. Возвращает текст отказа или null.
export function labelRule(name, input, cwd) {
  const GATE = "Метка «автослияние» на PR tradelab-app — только в той же команде после `label-gate.mjs … &&` (dedal-dev/merge.md, «Слияние — меткой»): сначала проверка метки, код 0, сверка головы.";
  if (name === "Bash") {
    const cmd = String(input?.command ?? "");
    if (!cmd.includes(LABEL)) return null;
    // ставит метку: gh api …/labels с labels[]= или "labels": [ ] в теле; gh pr|issue create|edit с --label, -l, --add-label (и списком через запятую)
    const q = `(?:"[^"\n]*"|'[^'\n]*'|[^\\s"';&|]+)`;
    const re = new RegExp(`(?:/labels\\b[^\\n;&|]*?(?:labels\\[\\]=${q}|"labels"\\s*:\\s*\\[[^\\]]*\\]))|(?:\\bgh\\s+(?:pr|issue)\\s+(?:create|edit)\\b[^\\n;&|]*?(?:--add-label|--label|-l)[= ]${q})`, "g");
    let m, at = -1;
    while ((m = re.exec(cmd))) if (m[0].includes(LABEL)) { at = m.index; break; }
    if (at < 0) return null;
    const tl = /TDTL-projects\/tradelab-app\b/i.test(cmd) || (!/TDTL-projects\/[\w.-]+/i.test(cmd) && cwdTradelab(cwd));
    if (!tl) return null;
    // label-gate — в той же цепочке «&&» перед меткой: между ним и меткой нет «||», «;», «|», перевода строки
    const before = cmd.slice(0, at);
    const g = before.lastIndexOf("label-gate.mjs");
    if (g < 0) return GATE;
    const between = before.slice(g);
    return /&&/.test(between) && !/\|\||;|(^|[^|])\|(?!\|)|\n/.test(between.replace(/&&/g, "")) ? null : GATE;
  }
  const s = split(name);
  if (!s) return null;
  const blob = JSON.stringify(input ?? {});
  if (!blob.includes(LABEL)) return null;
  if (input?.repo ? input.repo !== "tradelab-app" : !/tradelab-app/.test(blob)) return null;
  if (/remove|delete|unlabel/i.test(s.tool) || input?.method === "remove") return null;
  return /label/i.test(s.tool) || Array.isArray(input?.labels) ? GATE : null;
}

const main = async () => {
  let data;
  try {
    let raw = "";
    for await (const c of process.stdin) raw += c;
    data = JSON.parse(raw);
  } catch {
    process.exit(0);
  }
  let why = null;
  try {
    const name = String(data?.tool_name ?? "");
    const input = data?.tool_input ?? {};
    const cwd = typeof data?.cwd === "string" && data.cwd ? data.cwd : process.cwd();
    why = labelRule(name, input, cwd);
    const s = split(name);
    if (!why && s && WRITES.has(s.tool)) why = runRule(name, input, readTranscript(data?.transcript_path));
  } catch {
    process.exit(0);
  }
  if (why) deny(why);
  process.exit(0);
};

if (process.argv[1] && process.argv[1].endsWith("guard-run.mjs")) await main();
