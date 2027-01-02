// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1140_split.mjs
// T-1140 п.13, T-1060: навык dedal-dev разрезан на ядро (SKILL.md, до 10 КБ — его читает каждый короткий запуск «Дедал»)
// и файлы по случаю; смысл не меняется — предписания прежнего SKILL.md на месте (проверяются якорями; история убрана по решению Ерлана, дословность снята).
// Прежний SKILL.md — снимок fixtures/SKILL.before-T-1140.txt (= origin/claude/T-1140-rules, коммит db426d6), чтобы тест не зависел от веток.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, "..");
const skills = join(dir, "..");
const before = readFileSync(join(here, "fixtures", "SKILL.before-T-1140.txt"), "utf8");
const core = readFileSync(join(dir, "SKILL.md"), "utf8");
const files = readdirSync(dir).filter((f) => f.endsWith(".md"));
const text = Object.fromEntries(files.map((f) => [f, readFileSync(join(dir, f), "utf8")]));
const caseFiles = files.filter((f) => f !== "SKILL.md");
const front = (s) => s.match(/^---\n[\s\S]*?\n---\n/)?.[0];
const heads = (s) => s.split("\n").filter((l) => l.startsWith("## ")).map((l) => l.slice(3));

// Разделы ядра — их предписания (якоря) остаются в SKILL.md.
const CORE_SECTIONS = ["Линия", "Ключи", "Режим — по риску", "Конец запуска", "Чего не делаешь"];

const sectionLines = (s, title) => {
  const i = s.indexOf(`\n## ${title}\n`);
  assert.ok(i >= 0, `в прежнем SKILL.md нет раздела «${title}»`);
  const j = s.indexOf("\n## ", i + 4);
  return s.slice(i + 1, j < 0 ? undefined : j).split("\n").slice(1).map((l) => l.replace(/\s+$/, "")).filter((l) => l.length > 40);
};

test("ядро SKILL.md — не больше 10240 байт", () => {
  const n = Buffer.byteLength(core, "utf8");
  assert.ok(n <= 10240, `SKILL.md — ${n} байт`);
});

test("frontmatter name/description цел и не изменён; у файлов по случаю frontmatter нет", () => {
  assert.ok(front(before));
  assert.equal(front(core), front(before).replace("DocsSystem, P-08)", "DocsSystem, SP-32)"));   // T-2241: в P-08 чужая только старая СЭД
  assert.match(front(core), /\nname: dedal-dev\n/);
  assert.match(front(core), /\ndescription: "/);
  for (const f of caseFiles) assert.equal(front(text[f]), undefined, f);
});

test("файлы, на которые ссылается ядро, существуют", () => {
  const refs = [...core.matchAll(/`([a-z0-9-]+(?:\/[a-z0-9-]+)?\.md)`/g)].map((m) => m[1]);
  assert.ok(refs.length > 0);
  for (const r of new Set(refs)) {
    if (r === "CLAUDE.md" || r.endsWith("/CLAUDE.md")) continue;
    // путь с папкой — ссылка на другой навык (`asterion/8-evening.md`); пути репозиториев (`docs/…`) не навыки
    if (r.includes("/") && !existsSync(join(skills, r.split("/")[0], "SKILL.md"))) continue;
    const p = r.includes("/") ? join(skills, r) : join(dir, r);
    assert.ok(existsSync(p), `ядро ссылается на ${r}, файла нет`);
  }
});

test("ядро называет, какой файл читать в каком случае: таблица «случай → файл» с каждым файлом по случаю", () => {
  const rows = core.split("\n").filter((l) => l.startsWith("|"));
  const hdr = rows.findIndex((l) => /Случай/.test(l) && /Файл/.test(l));
  assert.ok(hdr >= 0, "нет таблицы «Случай | Файл»");
  const table = [];
  for (let k = hdr; k < rows.length && core.includes(rows[k]); k++) table.push(rows[k]);
  for (const f of caseFiles) assert.ok(table.some((r) => r.includes(`\`${f}\``)), `в таблице нет ${f}`);
  // каждый прежний раздел, которого нет в ядре, — строкой таблицы рядом с файлом, где он лежит
  for (const h of heads(before)) {
    if (heads(core).includes(h)) continue;
    const home = caseFiles.find((f) => heads(text[f]).includes(h));
    assert.ok(home, `раздел «${h}» не найден ни в одном файле навыка`);
    assert.ok(table.some((r) => r.includes(h) && r.includes(`\`${home}\``)), `в таблице нет строки «${h}» → ${home}`);
  }
});

// Владелец решил убрать историю из навыка: дословность строк больше не требуется, остаются якоря-предписания прежнего SKILL.md.
const ANCHORS = [
  // T-1417: «Дедал: запуск начат» (начало — вызов dev_run start, T-1415) и «Дедал: лист Голема разобран» (исходы находок в трекере) убраны
  "Дедал: запуск закончен — остановка: <причина>", "Дедал: запуск закончен", "полный прогон <ветка>",
  "Дедал: не беру T-…", "Дедал: сверка после слияния", "Дедал: починено по листу Голема",
  "Дедал: полный прогон", "PR #N с меткой, ждёт автослияния", "Автослияние: не слил", "routine-fire-payload",
  "Начало запуска", "Занятость", "Ранний выход", "Готовое зерно", "Быстрая задача", "Свои PR после метки", "Ответы первыми",
  "Сверка после слияния", "Листы Голема", "Прогон без итога", "Слить не дали", "Вопрос проверяющему", "Расход — в конце запуска",
  "Запись в трекер", "Что идёт Ерлану", "Пункт зерна вынесен в отдельную задачу", "Остановка ждёт человека",
  "Слияние — меткой (tradelab-app, T-0769)", "Слияние — меткой (tl-pm-demo, T-1065)", "Полный прогон — только на чекпоинтах",
  "готово к разработке", "да Ерлана", "автослияние", "`run_broken`", "`dev_pause`", "`task_pack`",
  "`ready_seed`", "`merged`", "`answer`", "`run_done`", "label-gate.mjs", "check-commits.mjs", "check-text.mjs", "run-usage.mjs",
  "Co-Authored-By: Claude", "whoami", "вид «остановка»", "waiting_for", "Чего не делаешь",
];

test("якоря-предписания прежнего SKILL.md: каждый есть в прежнем и хотя бы в одном файле навыка", () => {
  assert.ok(ANCHORS.length >= 30 && ANCHORS.length <= 60);
  const all = files.map((f) => text[f]).join("\n");
  const missingBefore = ANCHORS.filter((a) => !before.includes(a));
  assert.deepEqual(missingBefore, [], "якорь не из прежнего SKILL.md");
  const lost = ANCHORS.filter((a) => !all.includes(a));
  assert.deepEqual(lost, []);
});

// Якорь → файл: сроки, метки и условия поводов лежат в одном названном месте (сверено с прежним SKILL.md).
const PINNED = {
  "golem-sheet.md": ["30 дней назад"],   // T-1417: «повтор Големом» — из start.md 4г в golem-sheet.md
  "start.md": ["три дня назад", "семь дней назад", "90 минут", "не больше трёх раз", "Астерион: после слияния", "Дедал: идёт <роль>"],
  "merge.md": ["9,5 минут", "Астерион: проверка не ослаблена — PR #N (коммит X)", "НЕ СЛИВАТЬ", "среда не дала"],
  "cost.md": ["строки ролей — вручную"],
  "run-checks.md": ["main перед волной"],
  "SKILL.md": ["main перед волной", "вопрос закрыт"],
};
test("сроки и метки — в названном файле и были в прежнем SKILL.md", () => {
  for (const [f, list] of Object.entries(PINNED)) {
    for (const a of list) {
      assert.ok(text[f].includes(a), `в ${f} нет «${a}»`);
      assert.ok(before.includes(a), `«${a}» не из прежнего SKILL.md`);
    }
  }
});

// Что читает рабочий запуск в режиме волны: ядро, start, wave, merge (в нём «Экраны» — свои экраны до каждой метки) и мелкие файлы.
// run-checks.md — только перед полным прогоном (wave.md п.8, п.12), потому не входит; task.md и fast.md — другие режимы.
// T-1205 Х18: return.md читается до первого круга ревьюера в каждом режиме (task.md п.9, fast.md п.6, wave.md) — в счёте;
// потолки — размер в PR T-1205 плюс запас не меньше 2 КБ, вверх до 500 байт (спека T-1205, «Бюджет чтения»).
const RUN = ["SKILL.md", "start.md", "merge.md", "roles.md", "tracker.md", "cost.md", "return.md"];
const WAVE_RUN = [...RUN, "wave.md"];
const bytes = (list) => list.reduce((a, f) => a + Buffer.byteLength(text[f], "utf8"), 0);
test("рабочий запуск волны читает не больше 80 000 байт (в main — SKILL.md + wave.md)", () => {
  const n = bytes(WAVE_RUN);
  assert.ok(n <= 80000, `${n} байт`);
});
test("T-1205 AC-5: рабочий запуск режима «задача» читает не больше 86 500 байт (SKILL.md + task.md + return.md)", () => {
  const n = bytes([...RUN, "task.md"]);
  assert.ok(n <= 86500, `${n} байт`);
});
test("T-1205 AC-5: рабочий запуск быстрого режима читает не больше 72 500 байт (SKILL.md + fast.md + return.md)", () => {
  const n = bytes([...RUN, "fast.md"]);
  assert.ok(n <= 72500, `${n} байт`);
});
test("T-1205 AC-5: return.md — в счёте каждого режима, файлы счёта существуют", () => {
  assert.ok(WAVE_RUN.includes("return.md"));
  for (const f of [...RUN, "wave.md", "task.md", "fast.md"]) assert.ok(text[f] !== undefined, `нет ${f}`);
});

// Разделы ядра и их предписания остаются в ядре; дословность снята — Ерлан велел убрать историю (T-1140, 07.12).
const CORE_ANCHORS = {
  "Линия": ["tradelab-app", "tl-pm-demo", "SP-32", "Репозиторий: DocsSystem", "не берёшь никогда", "автослияние", "Слить не дали"],
  "Ключи": ["whoami", "«Дедал»", "«Астерион»", "Нет «Дедал» — ничего не пишешь"],
  "Режим — по риску": ["быстрый", "задача", "волна", "fast.md", "task.md", "wave.md"],
  "Конец запуска": ["Дедал: запуск закончен — ", "Дедал: запуск закончен — остановка: <причина>", "«Ожидание»", "полный прогон <ветка>",
    "готово к разработке", "`dev_run` `action: end`", "тем же `waiting`", "`answer`", "вопрос закрыт", "закрытие вопроса не разбудит", "строка расхода"],
  "Чего не делаешь": ["Вердикты за проверяющего", "`main` без PR", "слияние красного", "«да» Ерлана"],
};
test("разделы ядра на месте в ядре, их предписания (якоря) — в своём разделе", () => {
  assert.deepEqual(Object.keys(CORE_ANCHORS), CORE_SECTIONS);
  for (const [t, anchors] of Object.entries(CORE_ANCHORS)) {
    const body = sectionLines(core, t).join("\n");
    assert.ok(body.length > 0, `раздела «${t}» нет в ядре`);
    for (const a of anchors) assert.ok(body.includes(a), `в разделе «${t}» ядра нет «${a}»`);
  }
});

// T-1417: начало запуска — вызов dev_run start (T-1415), не запись «запуск начат»
test("ядро знает формат конца запуска и начало запуска (вызов dev_run start)", () => {
  assert.match(core, /«Дедал: запуск закончен — остановка: <причина>»/);
  assert.match(core, /начало — вызов `dev_run` `action: start` до первой роли/);
});

test("таблица ядра: свои экраны до метки — у merge.md, у run-checks.md — только полный прогон", () => {
  const row = (f) => core.split("\n").find((l) => l.startsWith("|") && l.includes("`" + f + "`") && !l.includes("`fast.md`"));
  assert.ok(row("merge.md").includes("свои экраны до метки"), "строка merge.md без своих экранов");
  assert.ok(!row("run-checks.md").includes("свои экраны"), "строка run-checks.md снова шлёт за своими экранами");
});
