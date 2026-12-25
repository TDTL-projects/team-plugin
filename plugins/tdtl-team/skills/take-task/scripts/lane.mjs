#!/usr/bin/env node
// T-1200: полоса задачи по цене ошибки — 1 (скрипт и один ревьюер), 2 (режим «задача», проверяющий на правки проверок),
// 3 («да» владельца линии: секреты, рабочая база, вход и доступ, деньги, отправка наружу). Одни правила для трёх линий.
// Скрипт только читает файлы-аргументы: вывод git и стоп-листа ему передаёт вызывающий (внешних команд здесь нет).
//   node lane.mjs --repo <tradelab-app|tl-pm-demo|tradelab-orda|DocsSystem|team-plugin> --complexity <простая|средняя|сложная>
//                 --changed <вывод git diff --name-only> --stop-list <вывод scripts/stop-list.sh> (у team-plugin не нужен)
//                 [--fast-mode <вывод fast-mode.mjs>] [--risky <файл>]
//   --changed: лучше `git diff --name-status --no-renames` (статус A — новый файл); принимается и --name-only, и R/C с обоими путями,
//   пути в кавычках git (\ooo) и с ./ разбираются. --task T-xxxx [--root <папка>, по умолчанию корень репозитория — ближайшая вверх папка с .git]: замки specs/T-*/tests*.lock —
//   файл под замком другой задачи (team-plugin) — полоса 2, даже если ветка вписала его и в свой замок.
//   --fast-mode обязателен для tradelab-app, --risky — для team-plugin (пустой файл — «ничего не нашёл»): нет флага — код 2.
//   --risky (team-plugin): добавленные строки диффа с внешними командами, сетью или удалением файлов — их находит вызывающий
//   своим grep (правило в навыке); файл не пуст — полоса 3, «да» Ерлана по стоп-списку CLAUDE.md team-plugin.
// Вывод: «полоса N», затем «- <файл или «задача»> — <причина>». Код 0 — ответ; 2 — вход не прочитан (полосу не угадываем).
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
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
  "tradelab-orda": [
    ["Нужно «да» Ерлана — секреты", 3, "секреты — «да» владельца линии"],
    ["Нужен вердикт проверяющего", 2, "правка проверок или базы — проверяющий линии"],
    ["Без «да»", 1, ""],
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
  "tradelab-orda": "Стоп-список: «да» Ерлана не нужно — можно сливать после зелёного CI и ревьюера.",
  DocsSystem: "Чисто: правок проверок и файлов «да Наиля» нет.",
};
const PM_ADDITIVE = "Новая миграция, которая только добавляет";

/** fast-mode tradelab-app: эти причины — полоса 3, любая другая после «в режим «задача»:» — полоса 2. */
const FAST_HARD = ["секреты и стенд", "вход и правила доступа", "деньги: счета, суммы, курсы", "отправка наружу: Telegram и письма", "маска и сторож данных перед моделью"];

/** team-plugin: стоп-список — раздел CLAUDE.md, здесь — по путям. */
const TP_RULES = [
  [/^plugins\/tdtl-team\/skills\/(asterion|munin)\//, 3, "правила проверяющего — вердикт Астериона"],
  [/^plugins\/tdtl-team\/hooks\//, 3, "хуки — кнопка Ф7"],
  [/(^|\/)(settings(\.local)?\.json|\.mcp\.json|marketplace\.json)$/, 3, "настройки — кнопка Ф7"],
  [/^plugins\/tdtl-team\/skills\/(take-task\/scripts\/(gate|lane)|dedal-dev\/scripts\/label-gate)\.mjs$/, 2, "программа, которая решает, что сливать, — вердикт и кнопка Ф7"],
  [/^plugins\/tdtl-team\/skills\/take-task\//, 2, "take-task — правка проверок, проверяющий линии"],
  [/^plugins\/tdtl-team\/agents\/(reviewer|spec-tests|dev-checker|dev-tester)\.md$/, 2, "ревьюер, тесты до кода, проверяющий, тестировщик — правка проверок, проверяющий линии"],
  [/^plugins\/tdtl-team\/skills\/dedal-dev\/scripts\//, 2, "сторожа и тесты dedal-dev — правка проверок, проверяющий линии"],
  [/^plugins\/tdtl-team\/skills\/dedal-dev\//, 2, "навык dedal-dev — правка проверок, проверяющий линии"],
  [/^CLAUDE\.md$/, 2, "правила репозитория — правка проверок, проверяющий линии"],
  [/^\.github\//, 2, "CI и допуск — правка проверок, проверяющий линии и кнопка Ф7"],
];

class InputError extends Error {}

/** Путь из вывода git: снять кавычки и \ooo (core.quotepath), ./ в начале. */
function unquote(p) {
  let x = p.trim();
  if (x.length > 1 && x.startsWith('"') && x.endsWith('"')) {
    const bytes = [];
    const body = x.slice(1, -1);
    const ESC = { n: 10, t: 9, r: 13, '"': 34, "\\": 92, a: 7, b: 8, f: 12, v: 11 };
    for (let i = 0; i < body.length; i++) {
      const c = body[i];
      if (c !== "\\") { bytes.push(...Buffer.from(c, "utf8")); continue; }
      const oct = body.slice(i + 1, i + 4);
      if (/^[0-7]{3}$/.test(oct)) { bytes.push(parseInt(oct, 8)); i += 3; continue; }
      const e = body[i + 1];
      if (e in ESC) { bytes.push(ESC[e]); i += 1; continue; }
      throw new InputError(`путь в кавычках не разобрался: ${p}`);
    }
    x = Buffer.from(bytes).toString("utf8");
  }
  while (x.startsWith("./")) x = x.slice(2);
  return x;
}

/** Вход --changed: строки --name-only или --name-status (статус, таб, путь; у R/C — оба пути). → [{ status, path }] */
export function parseChanged(text) {
  const out = [];
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    if (!raw.trim()) continue;
    const parts = raw.split("\t");
    if (parts.length > 1 && /^[ACDMRTUX][0-9]*$/.test(parts[0])) {
      for (const q of parts.slice(1)) out.push({ status: parts[0][0], path: unquote(q) });
    } else out.push({ status: "?", path: unquote(raw) });
  }
  return out;
}

/** Замки под <root>/specs: own — свои (пути замков и файлов в них), foreign — файл → задача чужого замка.
 *  Файл, который стоит и в чужом замке, своим не считается: ветка может вписать чужой файл в свой новый замок. */
function locks(root, task) {
  const own = new Set(), foreign = new Map();
  let dirs = [];
  try { dirs = readdirSync(join(root, "specs")).filter((d) => /^T-\d+$/.test(d)); } catch { /* нет specs — замков нет */ }
  for (const t of dirs) {
    let names = [];
    try { names = readdirSync(join(root, "specs", t)).filter((n) => /^tests(-\d+)?\.lock$/.test(n)); } catch { continue; }
    for (const name of names) {
      let text;
      try { text = readFileSync(join(root, "specs", t, name), "utf8"); } catch { continue; }
      const files = text.replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
      if (t === task) { own.add(`specs/${t}/${name}`); files.forEach((f) => own.add(f)); }
      else files.forEach((f) => { if (!foreign.has(f)) foreign.set(f, t); });
    }
  }
  for (const f of foreign.keys()) own.delete(f);
  return { own, foreign };
}

/** Корень репозитория: ближайшая вверх от start папка с .git (у worktree .git — файл); нет такой — сама start. */
export function repoRoot(start) {
  for (let d = resolve(start); ; d = dirname(d)) {
    if (existsSync(join(d, ".git"))) return d;
    if (dirname(d) === d) return resolve(start);
  }
}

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
  const lines = text.replace(/\r/g, "").split("\n");
  const out = [];
  let section = null, seen = false;
  const files = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    if (/^\s/.test(line)) {
      if (!section) continue;
      const path = unquote(line.trim().split(" — ")[0]);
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
  const t = text.replace(/\r/g, "").trim();
  if (t.startsWith("быстрый можно")) return [];
  if (!t.startsWith("в режим «задача»:")) throw new InputError("вывод fast-mode не того вида");
  const rows = t.split("\n").slice(1).filter((l) => l.startsWith("- "));
  if (!rows.length) throw new InputError("вывод fast-mode «в режим «задача»» без файлов");
  return rows.map((l) => {
    const [path, ...why] = l.slice(2).split(" — ");
    const w = why.join(" — ");
    return { lane: FAST_HARD.includes(w.trim()) ? 3 : 2, path: unquote(path), why: `fast-mode: ${w.trim()}` };
  });
}

const TP_LOCK = /^specs\/(T-\d+)\/tests[^/]*\.lock$/;
const TP_TEST = /^plugins\/tdtl-team\/(skills\/[^/]+\/scripts|hooks)\/(.*\/)?test_[^/]*$/;

function pathReasons(entries, { own, foreign }) {
  const out = [];
  for (const { status, path } of entries) {
    const r = TP_RULES.find(([re]) => re.test(path));
    if (r) { out.push({ lane: r[1], path, why: r[2] }); continue; }
    if (foreign.has(path)) { out.push({ lane: 2, path, why: `под замком другой задачи (${foreign.get(path)}) — проверяющий линии` }); continue; }
    if (TP_LOCK.test(path) && !own.has(path)) { out.push({ lane: 2, path, why: "чужой замок тестов — проверяющий линии" }); continue; }
    if (TP_TEST.test(path) && status !== "A" && !own.has(path)) out.push({ lane: 2, path, why: "тест прежней задачи — проверяющий линии" });
  }
  return out;
}

/** Полоса по входам (тексты, не пути). Бросает InputError на непонятном входе. */
export function lane({ repo, complexity, changed, stopList, fastMode, risky, task, own = new Set(), foreign = new Map() }) {
  if (!Object.hasOwn(SECTIONS, repo ?? "") && repo !== "team-plugin") throw new InputError(`репозиторий не знаю: ${repo}`);
  const reasons = [];
  if (repo === "team-plugin") {
    if (!changed.trim()) throw new InputError("--changed пуст — ветка без изменений или git не ответил");
    if (risky === undefined) throw new InputError("нет --risky (team-plugin): файл с найденными grep строками, пустой — ничего не найдено");
    reasons.push(...pathReasons(parseChanged(changed), { own, foreign }));
    if (risky.trim()) reasons.push({ lane: 3, path: "дифф", why: "скрипт с внешними командами, сетью или удалением файлов — вердикт и кнопка Ф7" });
  }
  else {
    if (stopList === undefined) throw new InputError("нет --stop-list");
    if (!stopList.trim()) throw new InputError("стоп-лист пуст");
    reasons.push(...stopReasons(repo, stopList));
  }
  if (repo === "tradelab-app" && fastMode === undefined) throw new InputError("нет --fast-mode (tradelab-app): без него вход, деньги и база стенда не видны");
  // T-1639: fast-mode.mjs в Орде нет, а вход, доступ и деньги в src/ стоп-список не видит — полосы 1 не бывает
  if (repo === "tradelab-orda") reasons.push({ lane: 2, path: "задача", why: "быстрого режима нет (tradelab-orda): вход, доступ и деньги в коде называет ревьюер" });
  // fast-mode не знает задачи: свою спеку и свои замки (с их файлами) он называет «замки тестов и спеки» — эта причина по своему не в счёт;
  // другие причины по тем же файлам (вход, деньги, сторожа) остаются: файл, вписанный в свой замок, их не прячет
  const mine = (r) => task && r.why === "fast-mode: замки тестов и спеки" && (r.path.startsWith(`specs/${task}/`) || own.has(r.path));
  if (fastMode !== undefined) reasons.push(...fastReasons(fastMode).filter((r) => !mine(r)));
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
    task: arg(argv, "--task"),
    ...locks(arg(argv, "--root") ?? repoRoot("."), arg(argv, "--task")),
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
