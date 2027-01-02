// node --test plugins/tdtl-team/skills/take-task/scripts/test_t1373_take_task_slim.mjs
// T-1373 часть 2: take-task короче — потолки сумм чтения (спека specs/T-1373/spec.md, «Часть 2», запас ~2 КБ),
// правила «что сливается без Ерлана» байт в байт как в main 4dbd77b, номера шагов и разделы те же, прежние потолки не подняты.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dir, f), "utf8");
const sum = (list) => list.reduce((a, f) => a + Buffer.byteLength(read(f), "utf8"), 0);

test("T-1373 AC-8: чтение take-task — всегда (SKILL.md + steps.md) ≤ 54 800, запуск Паровоза (+ schedule.md) ≤ 61 400, весь навык ≤ 72 300 байт", () => {
  const always = sum(["SKILL.md", "steps.md"]);
  const run = sum(["SKILL.md", "steps.md", "schedule.md"]);
  const all = sum(["SKILL.md", "steps.md", "stop.md", "schedule.md"]);
  assert.ok(always <= 54800, `всегда: ${always}`);
  assert.ok(run <= 61400, `запуск Паровоза: ${run}`);
  assert.ok(all <= 72300, `весь навык: ${all}`);
});

// Правила «что сливается без Ерлана» (SKILL.md, абзац «Кто даёт «да» в TradeLab»): таблица линий, этот абзац,
// строка «да» и пункт «Вердикты засчитываются…» «Меток», steps.md п.9–10, stop.md п.4 — плюс строка «Вне линий» таблицы.
// Хеш и длина — отрезков из main 4dbd77b, первого и «п.9–10» — после T-1629 (D-0209: кнопка только на права и программы слияния); правка любого байта — красный тест.
// T-2241: в таблице и в пункте «Вердикты…» линия ТД+XP — SP-32 вместо всего P-08; кто даёт «да» и чей вердикт засчитан — прежнее.
const cut = (t, a, b) => {
  const i = t.indexOf(a);
  if (i < 0) return null;
  const j = b ? t.indexOf(b, i) : t.length;
  return t.slice(i, j < 0 ? undefined : j);
};
const lineOf = (t, start) => t.split("\n").find((l) => l.startsWith(start)) ?? null;
test("T-1373 AC-9: правила «что сливается без Ерлана» — байт в байт как в main", () => {
  const S = read("SKILL.md"), P = read("steps.md"), T = read("stop.md");
  const spans = [
    ["SKILL.md: таблица линий и «Кто даёт «да» в TradeLab»", cut(S, "| Линия | Проекты |", "\n\n**Вне линий"), "38b28c85734a4921d586bc456e4ac27c60ebe7935d14306ec40459793327114f", 3724],
    ["SKILL.md: строка «Вне линий»", lineOf(S, "**Вне линий: module_dt_check"), "6efeeb36c95520ed3607fb72863daa1c852f7dbc8ba5a467b1930649a58aeaf7", 370],
    ["SKILL.md: строка «да» таблицы меток", lineOf(S, "| «да» |"), "9783a1605ce5aba08d2fb07fed297b1c25031b6dad8c7ac18cd965cc4014694e", 807],
    ["SKILL.md: пункт «Вердикты засчитываются…»", lineOf(S, "- Вердикты засчитываются"), "e0a42039925f56eaba10ec8bcd6eff98bf481a4fb9bdbf38d35ae164498809ca", 1195],
    ["steps.md: п.9–10 до конца файла", cut(P, "## 9. Правки проверок и стоп-список"), "b4d7a3eaa9890a8c415c7eef6534f27c4f4a992303e4457dee683ae6107b701c", 8104],
    ["stop.md: п.4 до конца файла", cut(T, "4. Вернуться можно"), "0b1e9e9d031fb91f453ac9caff46b28b5b8b18a6e79b8437c518cdcfe3e8674c", 5755],
  ];
  for (const [name, s, hash, len] of spans) {
    assert.ok(s !== null, `нет отрезка: ${name}`);
    assert.equal(Buffer.byteLength(s, "utf8"), len, `длина: ${name}`);
    assert.equal(createHash("sha256").update(s).digest("hex"), hash, `текст: ${name}`);
  }
});

test("T-1373 AC-10: номера шагов и названия разделов — как в main (на них ссылаются dedal-dev, asterion, munin, агенты)", () => {
  const heads = (f) => read(f).split("\n").filter((l) => l.startsWith("## "));
  assert.deepEqual(heads("steps.md"), [
    "## 1. Взять", "## 2. Ветка, зерно, факты", "## 3. Спека и тесты до кода", "## 4. Код", "## 5. Проверки у себя",
    "## 6. Ревьюер", "## 7. PR и CI", "## 8. Демо", "## 9. Правки проверок и стоп-список", "## 10. Слияние",
  ]);
  assert.deepEqual(heads("SKILL.md"), ["## Линии", "## Метки в журнале", "## Файлы навыка (T-0508)"]);
  assert.deepEqual(heads("stop.md"), ["## Остановка"]);
  assert.deepEqual(heads("schedule.md"), ["## Запуск по расписанию"]);
  const items = (f) => read(f).split("\n").filter((l) => /^\s*\d+\. /.test(l)).map((l) => l.match(/^\s*\d+\./)[0].trim());
  assert.deepEqual(items("stop.md"), ["1.", "2.", "3.", "4."]);
  assert.deepEqual(items("schedule.md"), ["1.", "2.", "3.", "4."]);
  assert.deepEqual(items("steps.md"), ["1.", "2.", "3.", "4.", "1.", "2.", "3."], "случаи п.4 — 1–4, пункты п.9 — 1–3");
  for (const label of ["**Кому вопрос**", "**Как читать отметку**", "**Полоса и проверки скриптом (T-1200).**", "**Круг 2 и дальше**", "**Подтягивание базы после ревьюера**", "**Гоняешь своё, а не всё**", "**Общие файлы с открытыми PR**"])
    assert.ok(["steps.md", "stop.md", "schedule.md"].some((f) => read(f).includes(label)), `нет ${label}`);
});

test("T-1373 AC-11: потолки прежних тестов не подняты (T-1311 take-task: 57 000, 75 500; T-1140: 80 000, 86 500, 72 500)", () => {
  const a = read("scripts/test_t1311_take_task.mjs");
  for (const n of ["57000", "75500"]) assert.match(a, new RegExp(`<= ${n}\\b`));
  const b = readFileSync(join(dir, "..", "dedal-dev", "scripts", "test_t1140_split.mjs"), "utf8");
  for (const n of ["80000", "86500", "72500"]) assert.match(b, new RegExp(`n <= ${n}\\b`));
});
