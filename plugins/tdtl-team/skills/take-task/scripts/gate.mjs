#!/usr/bin/env node
// T-1200: проверки полосы 1 — то, что описывается без «оцени, реши», делает скрипт, а не проверяющий на Opus.
// Скрипт только читает файлы: вывод git и стоп-листа ему передаёт вызывающий (внешних команд здесь нет).
//   node gate.mjs seed-form <файл зерна>
//   node gate.mjs pr --task T-xxxx --changed <файл> --lock-diff <файл> --stop-list <файл> --repo <репо>
//                    [--fast-mode <файл>] [--complexity <…>] [--root <корень рабочей копии; по умолчанию ближайшая вверх папка с .git>]
//                    [--pr-body <описание PR>] — tradelab-app, задача по находке Голема (T-1491)
//   node gate.mjs after-merge --merged-tree <id> --expected-tree <id>
//   node gate.mjs frame --task T-xxxx [--task T-yyyy …] --changed <дифф между кругами ревьюера> --review <итог прошлого круга>
//   node gate.mjs pull --reviewed <R> --commits <git rev-list --parents R..HEAD> --before <git diff B...R> --after <git diff B...HEAD>
// Коды: 0 — чисто; 1 — стоп (или нужен проверяющий, или «да»); 2 — вход не прочитан.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { laneFromArgs, InputError, arg, read, parseChanged, repoRoot } from "./lane.mjs";
const tryRead = (path) => { try { return readFileSync(path, "utf8"); } catch { return undefined; } };
const lines = (text) => text.split("\n").map((l) => l.trim()).filter(Boolean);

// ---------- seed-form ----------
const COMMON = ["Репозиторий", "Техпроект", "Меняет базу", "Правки проверок", "Спека", "Приёмка"];

/** Пропущенные строки раздела «Для разработки (Дедал|Хугин)»; null — раздела нет. */
export function seedForm(raw) {
  const text = raw.replace(/\r/g, "");
  const m = text.match(/^## Для разработки \((Дедал|Хугин)\)[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m);
  if (!m) return null;
  const have = new Map();
  for (const l of m[2].split("\n")) {
    const x = l.replace(/[*`«»"]/g, "").match(/^\s*-\s*([^:]+?)\s*:(.*)$/);
    if (x && x[2].trim()) have.set(x[1].trim(), x[2].trim());
  }
  const need = [...COMMON];
  const tech = have.get("Техпроект");
  // Хугин (ТД+XP) — раздел всегда полный, и в волне (навык dedal).
  if (m[1] === "Хугин" || (tech && /^нет(?!\p{L})/iu.test(tech))) need.push("Затрагивает", "Чем проверяется");
  else if (tech && tech.startsWith("docs/waves/")) need.push("Порядок");
  return need.filter((n) => !have.has(n));
}

function seedFormCmd(argv) {
  const missing = seedForm(read(argv[0], "файл зерна"));
  if (missing === null) return { code: 1, out: "форма зерна: раздела «## Для разработки (Дедал)» или «(Хугин)» нет" };
  if (missing.length) return { code: 1, out: `форма зерна: нет строк — ${missing.join(", ")}` };
  return { code: 0, out: "форма зерна: ок" };
}

// ---------- pr ----------
// T-1890: строка спеки «урок <среда>/<номер>@<версия>: применён — …» без теста и без причины — предупреждение, не стоп.
const APPLIED = /^\s*(?:(?:[-*+]|\d+[.)])[ \t]+)?урок[ \t]+([^\s:]+\/(?:\d+|T-\d{4,}\p{L}?(?:\.\d+)?)(?:@\d+)?)[ \t]*:[ \t]*примен[её]н(?!\p{L})(.*)$/u;
const HAS_TEST = /;[ \t]*тест[ \t]+[`'"]?[^\s`'"«»]*[/.]/u;
const HAS_REASON = /;[ \t]*теста нет:[ \t]*\S/u;

/** Номера уроков «применён», у которых нет ни теста, ни причины. */
export function bareLessons(spec) {
  return spec.split("\n").flatMap((l) => {
    const m = l.replace(/\r$/, "").match(APPLIED);
    return m && !HAS_TEST.test(m[2]) && !HAS_REASON.test(m[2]) ? [m[1]] : [];
  });
}
const NOT_COUNTED = (task, p) => p.startsWith(`specs/${task}/`) || p === "plugins/tdtl-team/.claude-plugin/plugin.json";

/** Раздел «## <имя>» текста; нет раздела — undefined. */
function section(text, name) {
  const m = text.match(new RegExp(`^## ${name}[^\\n]*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, "m"));
  return m ? m[1] : undefined;
}

/** Номера AC из раздела «Готово, когда» (нет раздела — из всего текста). */
const acIds = (text) => allAc(section(text, "Готово, когда") ?? text);
const allAc = (text) => [...new Set([...text.matchAll(/\bAC-(\d+)\b/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);

/** Строки раздела «Проверки» спеки. */
function checksSection(spec) {
  return (section(spec, "Проверки") ?? "").split("\n");
}

/** Слова текста, похожие на пути: для сверки «названа папка-предок». */
function tokens(text) {
  return new Set(text.split(/[\s`'"«»(),;]+/).map((t) => t.replace(/[.:]+$/, "").replace(/\/+$/, "")).filter(Boolean));
}

/** Назван ли путь в тексте: сам путь подстрокой или папка-предок отдельным словом. */
function named(path, text, toks) {
  if (text.includes(path)) return true;
  const parts = path.split("/");
  for (let i = parts.length - 1; i > 1; i--) if (toks.has(parts.slice(0, i).join("/"))) return true;
  return false;
}

// T-1491: находка Голема — строка с id прогона golem-ГГГГ-ММ-ДД-ЧЧММ и после него F<n> отдельным словом.
const GOLEM = /(golem-\d{4}-\d{2}-\d{2}-\d{4})(?!\d)[^\n]*?(?<![\p{L}\d])(F\d+)(?![\p{L}\d])/u;

/** Первая находка Голема в текстах задачи: «golem-… F<n>»; нет — undefined. */
export function golemFinding(text) {
  const m = text.match(GOLEM);
  return m ? `${m[1]} ${m[2]}` : undefined;
}

/** Сверка описания PR по находке Голема (T-1202, T-1491): строка вывода и стоп (или undefined). */
function golemCheck(finding, body, lockFiles) {
  const head = `находка Голема: ${finding}`;
  if (body === undefined) return { out: `${head} — описание PR не передано или не прочитано (--pr-body: до PR — файл будущего описания, на голове — gh pr view <N> --json body --jq .body)`, stop: "находка Голема без тест-повтора (нет --pr-body)" };
  for (const l of body.replace(/\r/g, "").split("\n")) {
    const m = l.match(/^[\s>*_-]*тест-повтор:\s*[`'"«]?([^\s`'"»]+)/);
    if (!m || !/красный на main\s+[0-9a-f]{6,40}(?![0-9a-z])/i.test(l)) continue;
    const path = m[1].replace(/[.,;:]+$/, "").replace(/:\d+(-\d+)?$/, "").replace(/^\.\//, "");
    if (lockFiles.includes(path)) return { out: `${head}\nтест-повтор: ок (${path})` };
  }
  if (body.split("\n").some((l) => /находка не воспроизводится/i.test(l) && GOLEM.test(l)))
    return { out: `${head} — в описании PR: не воспроизводится` };
  return { out: `${head} — в описании PR нет строки «тест-повтор: <файл под замком задачи> — …, красный на main <хеш>»`, stop: "находка Голема без тест-повтора" };
}

function prCmd(argv) {
  const task = arg(argv, "--task");
  if (!/^T-\d{4,}$/.test(task ?? "")) throw new InputError("нет --task T-xxxx");
  const root = arg(argv, "--root") ?? repoRoot(".");
  const changed = [...new Set(parseChanged(read(arg(argv, "--changed"), "--changed")).map((e) => e.path))];
  if (!changed.length) throw new InputError("--changed пуст — ветка без изменений или git не ответил");
  const lockDiff = lines(read(arg(argv, "--lock-diff"), "--lock-diff"));
  const lane = laneFromArgs(argv); // тот же расчёт, что lane.mjs: стоп-лист, fast-mode, сложность
  const dir = join(root, "specs", task);
  const spec = tryRead(join(dir, "spec.md"));
  const seed = tryRead(join(dir, "seed.md")) ?? "";
  // все замки задачи (tests.lock, tests-N.lock без верхней границы), как locks() в lane.mjs
  let lockNames = [];
  try { lockNames = readdirSync(dir).filter((n) => /^tests(-\d+)?\.lock$/.test(n)); } catch { /* нет папки — замков нет */ }
  const num = (n) => Number(n.match(/-(\d+)\./)?.[1] ?? 1);
  const lockText = lockNames.sort((a, b) => num(a) - num(b)).map((n) => tryRead(join(dir, n)) ?? "").join("\n");
  const lockFiles = lines(lockText);

  const out = [], stops = [];
  // замок
  if (lockDiff.length) { out.push(`замок изменён: ${lockDiff.join(", ")}`); stops.push("замок изменён"); }
  else out.push("замок: ок");
  // AC ↔ тест
  const acSrc = spec && acIds(spec).length ? spec : seed;
  const ids = acIds(acSrc);
  const testText = lockFiles.map((p) => tryRead(join(root, p)) ?? "").join("\n");
  const checks = spec ? checksSection(spec) : [];
  // T-1531: «T-xxxx AC-1, AC-2» — каждый пункт списка; между метками не \s: список не переходит на следующую строку
  const lists = testText.matchAll(new RegExp(`${task} AC-\\d+\\b(?:[ \\t]*,[ \\t]*AC-\\d+\\b)*`, "g"));
  const tested = new Set([...lists].flatMap((m) => allAc(m[0])));
  const noTest = ids.filter((n) => {
    if (tested.has(n)) return false;
    return !checks.some((l) => new RegExp(`\\bAC-${n}\\b`).test(l) && /существующ\S*\s+(\S+\s+)?набор/i.test(l));
  });
  if (!ids.length) { out.push("AC: в спеке и зерне нет AC-n"); stops.push("нет AC"); }
  else if (noTest.length) { for (const n of noTest) out.push(`AC-${n} без теста`); stops.push("AC без теста"); }
  else out.push(`AC ↔ тест: ок (${ids.length})`);
  // файлы вне спеки — не стоп, строка ревьюеру
  const text = [spec ?? "", seed, lockText].join("\n");
  const toks = tokens(text);
  const outside = changed.filter((p) => !NOT_COUNTED(task, p) && !named(p, text, toks));
  out.push(outside.length ? `вне спеки: ${outside.join(", ")}` : "вне спеки: нет");
  for (const ref of bareLessons(spec ?? "")) out.push(`предупреждение: урок ${ref} применён — нет ни теста, ни причины`);
  // находка Голема (T-1491) — правило тест-повтора есть только в dedal-dev для tradelab-app
  const finding = arg(argv, "--repo") === "tradelab-app"
    ? golemFinding([seed, tryRead(join(dir, "data.md")) ?? "", spec ?? ""].join("\n")) : undefined;
  if (finding) {
    const bodyPath = arg(argv, "--pr-body");
    const g = golemCheck(finding, bodyPath === undefined ? undefined : tryRead(bodyPath), lockFiles);
    out.push(g.out);
    if (g.stop) stops.push(g.stop);
  }
  // полоса
  out.push(`полоса ${lane.lane}${lane.reasons.length ? ":" : ""}`, ...lane.reasons.map((r) => `  - ${r.path} — ${r.why}`));
  if (lane.lane === 2) stops.push("полоса 2 — нужен проверяющий линии");
  if (lane.lane === 3) stops.push("полоса 3 — нужно «да» владельца линии");

  if (stops.length) return { code: 1, out: [...out, `стоп: ${stops.join("; ")}`].join("\n") };
  return { code: 0, out: [...out, "полоса 1: ревьюер смотрит смысл"].join("\n") };
}

// ---------- after-merge ----------
function afterMergeCmd(argv) {
  const merged = arg(argv, "--merged-tree"), expected = arg(argv, "--expected-tree");
  if (!merged || !expected) throw new InputError("нужны --merged-tree и --expected-tree");
  if (merged === expected) return { code: 0, out: "сверка после слияния: слито то, что проверено" };
  return { code: 1, out: `сверка после слияния: дерево слитого ${merged} не равно проверенному ${expected} — после проверки менялось` };
}

// ---------- frame (T-1201) ----------
/** Рамки «править только …» блокеров из итога ревьюера (до списка «мелочи» или «можно позже»): полные пути от корня до « — » или «;»;
 *  голое имя файла — не рамка, `:строка` срезается. */
export function frames(review) {
  const out = new Set();
  for (const l of review.replace(/\r/g, "").split("\n")) {
    if (/^[\s#*_«\d.-]*(мелочи|можно позже)(?!\p{L})/iu.test(l)) break;
    const m = l.match(/править только(.*)$/iu);
    if (!m) continue;
    const tail = m[1].split(/\s[—–]\s|;/)[0];
    for (const t of tail.split(/[\s`'"«»(),]+/)) {
      const p = t.replace(/[.:,]+$/, "").replace(/:\d+(-\d+)?$/, "").replace(/^\.\//, "").replace(/\/+$/, "");
      if (p.includes("/")) out.add(p);
    }
  }
  return [...out];
}

function frameCmd(argv) {
  const tasks = argv.flatMap((a, i) => (argv[i - 1] === "--task" ? [a] : []));
  if (!tasks.length || !tasks.every((t) => /^T-\d{4,}$/.test(t))) throw new InputError("нет --task T-xxxx");
  const entries = parseChanged(read(arg(argv, "--changed"), "--changed"));
  const changed = [...new Set(entries.map((e) => e.path))];
  const list = frames(read(arg(argv, "--review"), "--review"));
  if (!changed.length) return { code: 2, out: "рамка: дифф между кругами пуст — круг целиком" };
  if (!list.length) return { code: 2, out: "рамка: в блокерах прошлого круга нет «править только <файлы>» — круг целиком" };
  // не в счёт: уроки, новый замок задачи круга (статус A) и её спека, только если круг добавил новый замок
  // (тест, который назвал ревьюер: «Проверки» было → стало); прежний замок и спека без нового замка — в счёте
  const newLock = (t) => entries.some((e) => e.status === "A" && new RegExp(`^specs/${t}/tests-\\d+\\.lock$`).test(e.path));
  const freeIn = (t, p) => p === `specs/${t}/lessons.md` || (newLock(t) && (p === `specs/${t}/spec.md`
    || entries.some((e) => e.path === p && e.status === "A" && new RegExp(`^specs/${t}/tests-\\d+\\.lock$`).test(p))));
  const free = (p) => p === "specs/LESSONS.md" || tasks.some((t) => freeIn(t, p));
  const inFrame = (p) => list.some((f) => p === f || p.startsWith(`${f}/`));
  const outside = changed.filter((p) => !free(p) && !inFrame(p));
  const head = `рамки: ${list.join(", ")}`;
  if (outside.length) return { code: 1, out: `${head}\nвне рамки: ${outside.join(", ")}\nстоп: правка вне рамки блокеров — блокер круга` };
  return { code: 0, out: `${head}\nрамка: ок (${changed.length})` };
}

// ---------- pull (T-1205) ----------
/** Дифф для сверки: без номеров строк в заголовках кусков и без строк `index <хэш>..<хэш>` — только у частей файла с кусками `@@`
 *  (у двоичного файла, `-diff`, `GIT binary patch` хэш — единственное, что отличает содержимое, он остаётся); остальное — побайтно. */
export function pullNorm(diff) {
  return diff.split(/(?=^diff --git )/m).map((part) => {
    const lines = part.split("\n");
    if (!lines.some((l) => l.startsWith("@@ "))) return part;
    return lines.filter((l) => !/^index [0-9a-f]+\.\.[0-9a-f]+( \d+)?$/.test(l))
      .map((l) => l.replace(/^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/, "@@ @@")).join("\n");
  }).join("");
}

function pullCmd(argv) {
  const r = arg(argv, "--reviewed");
  if (!/^[0-9a-f]{7,40}$/.test(r ?? "")) throw new InputError("--reviewed — хэш головы, которую смотрел ревьюер (7–40 знаков)");
  const rows = read(arg(argv, "--commits"), "--commits").replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean)
    .map((l) => l.split(/\s+/));
  if (rows.some((c) => !c.every((h) => /^[0-9a-f]{40}$/.test(h)))) throw new InputError("--commits — не вывод git rev-list --parents");
  const before = read(arg(argv, "--before"), "--before"), after = read(arg(argv, "--after"), "--after");
  if (!before.trim()) throw new InputError("--before пуст — дифф, который читал ревьюер, не получен");
  const round = (why) => ({ code: 1, out: `подтягивание: ${why} — круг ревьюера (steps.md п.6)` });
  // rev-list — новые сверху; цепочка первых родителей от R: самый старый — от R, каждый следующий — от предыдущего
  let prev = r;
  for (const [c, first, ...rest] of rows.reverse()) {
    if (!rest.length) return round(`после ревьюера коммит не подтягивание (не merge): ${c.slice(0, 7)}`);
    if (!first.startsWith(prev)) return round(`merge ${c.slice(0, 7)} не от ${prev.slice(0, 7)} (первый родитель ${first.slice(0, 7)})`);
    prev = c;
  }
  if (pullNorm(before) !== pullNorm(after)) return round("дифф ветки против базы не тот, что читал ревьюер");
  return { code: 0, out: rows.length
    ? `подтягивание: после ревьюера только merge-коммиты базы (${rows.length}), дифф ветки тот же — ревьюер не нужен`
    : "подтягивание: после ревьюера коммитов нет — ревьюер не нужен" };
}

/** @returns {{code: number, out: string}} */
export function main(argv) {
  const [cmd, ...rest] = argv;
  try {
    if (cmd === "seed-form") return seedFormCmd(rest);
    if (cmd === "pr") return prCmd(rest);
    if (cmd === "after-merge") return afterMergeCmd(rest);
    if (cmd === "frame") return frameCmd(rest);
    if (cmd === "pull") return pullCmd(rest);
    throw new InputError(`команда не знаю: ${cmd ?? "(нет)"} — seed-form, pr, after-merge, frame, pull`);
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
