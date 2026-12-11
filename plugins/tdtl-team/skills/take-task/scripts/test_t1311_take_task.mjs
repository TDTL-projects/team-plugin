// node --test plugins/tdtl-team/skills/take-task/scripts/test_t1311_take_task.mjs
// T-1311 часть 2: тексты take-task короче — суммы чтения с запасом 2–3 КБ (спека specs/T-1311/spec.md, «Часть 2»),
// «Часть N из M» в PR не на всю задачу (T-1308), устаревших веток нет, границы на месте.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dir, f), "utf8");
const sum = (list) => list.reduce((a, f) => a + Buffer.byteLength(read(f), "utf8"), 0);
const MD = ["SKILL.md", "steps.md", "stop.md", "schedule.md"];
const steps = read("steps.md");
const part = (head) => {
  const i = steps.indexOf(`\n## ${head}`);
  assert.ok(i >= 0, `нет раздела «${head}»`);
  const j = steps.indexOf("\n## ", i + 4);
  return steps.slice(i, j < 0 ? undefined : j);
};

test("T-1311 AC-7: читается всегда (SKILL.md и steps.md) — не больше 57 000 байт; весь навык — не больше 73 500", () => {
  assert.ok(sum(["SKILL.md", "steps.md"]) <= 57000, `всегда: ${sum(["SKILL.md", "steps.md"])}`);
  assert.ok(sum(MD) <= 73500, `весь навык: ${sum(MD)}`);
});

test("T-1311 AC-8: steps.md п.7 — PR не на всю задачу: «Часть N из M» (N < M) в названии или первой строкой описания (T-1308)", () => {
  const s = part("7. PR и CI");
  assert.match(s, /«Часть N из M» \(N < M\) в названии PR или первой строкой описания/);
  assert.match(s, /T-1308/);
  assert.match(s, /«На проверке»/);
});

test("T-1311 AC-9: устаревших веток нет — записи до 18.11, пауза TradeLab у Паровоза, разводка вопросов конвейера TradeLab", () => {
  for (const f of MD) assert.doesNotMatch(read(f), /до 18\.11\.2026/, f);
  assert.doesNotMatch(read("schedule.md"), /\*\*Пауза разработки\*\*/);
  assert.doesNotMatch(read("stop.md"), /Сейчас правило не срабатывает/);
  assert.doesNotMatch(read("stop.md"), /Любой другой — проверяющему линии/);
  assert.doesNotMatch(read("SKILL.md"), /запуск «Конвейер» устарел/);
});

test("T-1311 AC-10: границы на месте — четыре случая правки теста в п.4, автор не проверяет своё и два круга в п.6", () => {
  const p4 = part("4. Код");
  for (const c of ["**Противоречивый тест своей задачи**", "**Тест, который назвал ревьюер**", "**Тесты прежних задач**", "**Тест под чужим замком: поменялись только имена кнопок или селекторы**"])
    assert.ok(p4.includes(c), c);
  assert.match(p4, /только в четырёх случаях/);
  assert.match(p4, /ничего не удаляешь и не отключаешь/);
  const p6 = part("6. Ревьюер");
  assert.match(p6, /автор не проверяет своё/);
  assert.match(p6, /после двух кругов блокеры остались — «Остановка»/);
});
