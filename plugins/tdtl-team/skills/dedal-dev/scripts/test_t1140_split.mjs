// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1140_split.mjs
// T-1140 п.13, T-1060: навык dedal-dev разрезан на ядро (SKILL.md, до 10 КБ — его читает каждый короткий запуск «Дедал»)
// и файлы по случаю; смысл не меняется — ни одна строка прежнего SKILL.md не потеряна.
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

// Разделы ядра — их строки остаются в SKILL.md дословно (кроме EXCEPTIONS).
const CORE_SECTIONS = ["Линия", "Ключи", "Режим — по риску", "Конец запуска", "Чего не делаешь"];
// Строки прежних разделов ядра, которые в ядре стали короткой ссылкой; каждая дословно лежит в файле по случаю.
const EXCEPTIONS = [
  "**Остановка ждёт человека или Архонта** (не Ерлана: Наиль, Даниил, Архонт — зерно; D-0132, план 04.12)",
  "**Слить не дали** (сторож среды, отказ прав, сценарий автослияния не сливает раздел стоп-списка «Нужно «да» Ерлана»",
  "**Вопрос проверяющему** (Астериону) в режиме Дедала никто не будит",
];

const oldLines = before.split("\n").map((l) => l.replace(/\s+$/, "")).filter((l) => l.length > 40);
const sectionLines = (s, title) => {
  const i = s.indexOf(`\n## ${title}\n`);
  assert.ok(i >= 0, `в прежнем SKILL.md нет раздела «${title}»`);
  const j = s.indexOf("\n## ", i + 4);
  return s.slice(i + 1, j < 0 ? undefined : j).split("\n").slice(1).map((l) => l.replace(/\s+$/, "")).filter((l) => l.length > 40);
};
const isException = (l) => EXCEPTIONS.some((e) => l.startsWith(e));

test("ядро SKILL.md — не больше 10240 байт", () => {
  const n = Buffer.byteLength(core, "utf8");
  assert.ok(n <= 10240, `SKILL.md — ${n} байт`);
});

test("frontmatter name/description цел и не изменён; у файлов по случаю frontmatter нет", () => {
  assert.ok(front(before));
  assert.equal(front(core), front(before));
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

test("ни одной строки прежнего SKILL.md не потеряно: каждая (длиннее 40 знаков) дословно в одном из dedal-dev/*.md", () => {
  const all = files.map((f) => text[f]).join("\n");
  const lost = oldLines.filter((l) => !all.includes(l));
  assert.deepEqual(lost, []);
});

test("разделы ядра остались в ядре дословно; исключения (не больше 15) — дословно в файле по случаю", () => {
  assert.ok(EXCEPTIONS.length <= 15);
  for (const t of CORE_SECTIONS) {
    for (const l of sectionLines(before, t)) {
      if (isException(l)) continue;
      assert.ok(core.includes(l), `строка раздела «${t}» ушла из ядра: ${l.slice(0, 80)}…`);
    }
  }
  for (const e of EXCEPTIONS) {
    const l = oldLines.find((x) => x.startsWith(e));
    assert.ok(l, `исключение не из прежнего SKILL.md: ${e}`);
    assert.ok(!core.includes(l), `исключение всё ещё в ядре: ${e}`);
    assert.ok(caseFiles.some((f) => text[f].includes(l)), `исключение не лежит в файле по случаю: ${e}`);
  }
});

test("ядро знает формат конца запуска и начало запуска (запись «запуск начат»)", () => {
  assert.match(core, /«Дедал: запуск закончен — остановка: <причина>»/);
  assert.match(core, /«Дедал: запуск начат — повод …, режим …, tdtl-team <версия>»/);
});
