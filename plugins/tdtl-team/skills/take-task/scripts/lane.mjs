#!/usr/bin/env node
// T-1200: полоса задачи по цене ошибки — 1 (скрипт и один ревьюер), 2 (режим «задача», проверяющий на правки проверок),
// 3 («да» владельца линии: секреты, рабочая база, вход и доступ, деньги, отправка наружу). Одни правила для трёх линий.
// Скрипт только читает файлы-аргументы: вывод git и стоп-листа ему передаёт вызывающий (внешних команд здесь нет).
//   node lane.mjs --repo <tradelab-app|tl-pm-demo|DocsSystem|team-plugin> --complexity <простая|средняя|сложная>
//                 --changed <вывод git diff --name-only> --stop-list <вывод scripts/stop-list.sh> (у team-plugin не нужен)
//                 [--fast-mode <вывод fast-mode.mjs>] [--risky <файл>]
//   --risky (team-plugin): добавленные строки диффа с внешними командами, сетью или удалением файлов — их находит вызывающий
//   своим grep (правило в навыке); файл не пуст — полоса 3, «да» Ерлана по стоп-списку CLAUDE.md team-plugin.
// Вывод: «полоса N», затем «- <файл или «задача»> — <причина>». Код 0 — ответ; 2 — вход не прочитан (полосу не угадываем).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Разделы стоп-листов: начало заголовка → полоса. Заголовок — строка без отступа, кончается на «:». */
const SECTIONS = {
  "tradelab-app": [
    ["Нужно «да» Ерлана — секреты", 3, "секреты — «да» владельца линии"],
    ["Нужен вердикт проверяющего", 2, "правка проверок — проверяющий линии"],
    ["Без «да»", 1, ""],
  ],
  "tl-pm-demo": [
    ["Нужно «да» Ерлана — база рабочая", 3, "рабочая база трекера — «да» владельца линии"],
    ["Нужно «да» Ерлана — изменены или удалены строки теста", 3, "строки теста под чужим замком — «да» владельца линии"],
  ],
  DocsSystem: [
    ["да Наиля", 3, "боевой сервер — «да» владельца линии"],
    ["правки проверок", 2, "правка проверок — проверяющий линии"],
  ],
};
/** Строка «чисто» своего репозитория — стоп-лист прочитан, файлов нет. */
const CLEAN = {
  "tradelab-app": "Стоп-список: «да» Ерлана не нужно — можно сливать после зелёного CI, ревьюера и демо.",
  "tl-pm-demo": "Стоп-список: «да» Ерлана не нужно — можно сливать после зелёного CI и ревьюера.",
  DocsSystem: "Чисто: правок проверок и файлов «да Наиля» нет.",
};
const PM_ADDITIVE = "Новая миграция, которая только добавляет";

/** fast-mode tradelab-app: эти причины — полоса 3, любая другая после «в режим «задача»:» — полоса 2. */
const FAST_HARD = ["секреты и стенд", "вход и правила доступа", "деньги: счета, суммы, курсы", "отправка наружу: Telegram и письма", "маска и сторож данных перед моделью"];

/** team-plugin: стоп-список — раздел CLAUDE.md, здесь — по путям. */
const TP_RULES = [
  [/^plugins\/tdtl-team\/skills\/(asterion|munin)\//, 3, "правила проверяющего — «да» Ерлана"],
  [/^plugins\/tdtl-team\/hooks\//, 3, "хуки — «да» Ерлана"],
  [/(^|\/)(settings\.json|\.mcp\.json|marketplace\.json)$/, 3, "настройки — «да» Ерлана"],
  [/^plugins\/tdtl-team\/skills\/take-task\//, 2, "take-task — правка проверок, проверяющий линии"],
  [/^plugins\/tdtl-team\/agents\/(reviewer|spec-tests)\.md$/, 2, "ревьюер и тесты до кода — правка проверок, проверяющий линии"],
  [/^CLAUDE\.md$/, 2, "правила репозитория — правка проверок, проверяющий линии"],
];

class InputError extends Error {}

export function arg(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : undefined;
}

export function read(path, name) {
  if (!path) throw new InputError(`нет ${name}`);
  try { return readFileSync(path, "utf8"); } catch { throw new InputError(`${name}: файл не прочитан — ${path}`); }
}

/** Разбор стоп-листа: [{ lane, why, path }]. Неизвестный заголовок или ни одного известного — InputError. */
function stopReasons(repo, text) {
  const known = SECTIONS[repo];
  const lines = text.split("\n");
  const out = [];
  let section = null, seen = false;
  const files = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    if (/^\s/.test(line)) {
      if (!section) continue;
      const path = line.trim().split(" — ")[0];
      files.push({ section, path });
      continue;
    }
    section = null;
    if (line.trim() === CLEAN[repo]) { seen = true; continue; }
    if (!line.trimEnd().endsWith(":")) continue;
    const s = known.find(([head]) => line.startsWith(head));
    if (!s) throw new InputError(`стоп-лист не того вида: раздел «${line.trim()}» не знаю для ${repo}`);
    section = s;
    seen = true;
  }
  if (!seen) throw new InputError(`стоп-лист не того вида для ${repo}: нет ни раздела, ни строки «чисто»`);
  // tl-pm-demo, D-0140 п.6: в разделе «база рабочая» только новые миграции и строка о них есть — вердикт без «да»
  const base = files.filter((f) => f.section[0] === known[0][0]);
  const additive = repo === "tl-pm-demo" && text.includes(PM_ADDITIVE) && base.length > 0 && base.every((f) => f.path.startsWith("supabase/migrations/"));
  for (const f of files) {
    if (additive && f.section === base[0].section) { out.push({ lane: 2, path: f.path, why: "новая миграция — только ли добавляет, решает проверяющий по scripts/migration_additive.ts (D-0140 п.6)" }); continue; }
    if (f.section[1] > 1) out.push({ lane: f.section[1], path: f.path, why: f.section[2] });
  }
  return out;
}

function fastReasons(text) {
  const t = text.trim();
  if (t.startsWith("быстрый можно")) return [];
  if (!t.startsWith("в режим «задача»:")) throw new InputError("вывод fast-mode не того вида");
  const rows = t.split("\n").slice(1).filter((l) => l.startsWith("- "));
  if (!rows.length) throw new InputError("вывод fast-mode «в режим «задача»» без файлов");
  return rows.map((l) => {
    const [path, ...why] = l.slice(2).split(" — ");
    const w = why.join(" — ");
    return { lane: FAST_HARD.includes(w) ? 3 : 2, path, why: `fast-mode: ${w}` };
  });
}

function pathReasons(changed) {
  const out = [];
  for (const path of changed.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const r = TP_RULES.find(([re]) => re.test(path));
    if (r) out.push({ lane: r[1], path, why: r[2] });
  }
  return out;
}

/** Полоса по входам (тексты, не пути). Бросает InputError на непонятном входе. */
export function lane({ repo, complexity, changed, stopList, fastMode, risky }) {
  if (!(repo in SECTIONS) && repo !== "team-plugin") throw new InputError(`репозиторий не знаю: ${repo}`);
  const reasons = [];
  if (repo === "team-plugin") {
    if (!changed.trim()) throw new InputError("--changed пуст — ветка без изменений или git не ответил");
    reasons.push(...pathReasons(changed));
    if (risky !== undefined && risky.trim()) reasons.push({ lane: 3, path: "дифф", why: "скрипт с внешними командами, сетью или удалением файлов — «да» Ерлана" });
  }
  else {
    if (stopList === undefined) throw new InputError("нет --stop-list");
    if (!stopList.trim()) throw new InputError("стоп-лист пуст");
    reasons.push(...stopReasons(repo, stopList));
  }
  if (fastMode !== undefined) reasons.push(...fastReasons(fastMode));
  if (complexity !== "простая") reasons.push({ lane: 2, path: "задача", why: `сложность ${complexity ?? "не задана"}` });
  const n = Math.max(1, ...reasons.map((r) => r.lane));
  return { lane: n, reasons };
}

export function format({ lane: n, reasons }) {
  return [`полоса ${n}`, ...reasons.map((r) => `- ${r.path} — ${r.why}`)].join("\n");
}

/** Читает файлы-аргументы и считает полосу; InputError — наружу. Общая часть с gate.mjs. */
export function laneFromArgs(argv) {
  const repo = arg(argv, "--repo");
  const changed = read(arg(argv, "--changed"), "--changed");
  const sl = arg(argv, "--stop-list");
  const fm = arg(argv, "--fast-mode");
  return lane({
    repo,
    complexity: arg(argv, "--complexity"),
    changed,
    stopList: repo === "team-plugin" ? undefined : sl === undefined ? undefined : read(sl, "--stop-list"),
    fastMode: fm === undefined ? undefined : read(fm, "--fast-mode"),
    risky: arg(argv, "--risky") === undefined ? undefined : read(arg(argv, "--risky"), "--risky"),
  });
}

export { InputError };

/** @returns {{code: number, out: string}} */
export function main(argv) {
  try {
    return { code: 0, out: format(laneFromArgs(argv)) };
  } catch (e) {
    if (e instanceof InputError) return { code: 2, out: `вход не прочитан: ${e.message}` };
    throw e;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = main(process.argv.slice(2));
  console.log(r.out);
  process.exitCode = r.code;
}
