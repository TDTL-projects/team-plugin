// node --test plugins/tdtl-team/skills/record-keeping/scripts/test_t1826_record_keeping.mjs
// T-1826: учёт без спроса — только по действующему СП-125; граница навыка; решение руководителя — D-…, не вид журнала (СП-201).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const skills = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (f) => readFileSync(join(skills, f), "utf8");
const s = read("record-keeping/SKILL.md");
const section = (h) => {
  const i = s.indexOf(`\n## ${h}\n`);
  assert.ok(i >= 0, `нет раздела «${h}»`);
  const j = s.indexOf("\n## ", i + 4);
  return s.slice(i, j < 0 ? undefined : j);
};

test("без разрешения в СП-125 навык только предлагает", () => {
  const sec = section("Можно ли писать без спроса");
  assert.match(sec, /`get_rule` СП-125/);
  assert.match(sec, /Не сказано, правило не открылось или ты сомневаешься — только предлагаешь/);
});

test("граница: не утверждает, не принимает, не включает правило, не меняет права, не удаляет, не пишет людям", () => {
  const sec = section("Чего учёт не делает");
  for (const w of ["Не утверждает и не принимает", "«Готово»", "«действует»", "права", "не удаляет", "не пишет людям"]) assert.ok(sec.includes(w), w);
  assert.match(section("Правило"), /только со `status` «предложение»/);
});

test("комментариев учёт не пишет: под ключом человека Studio примет их за его ответ (op_on_comment)", () => {
  assert.match(section("Как писать"), /\*\*Комментарии \(`add_comment`\) учёт не пишет никогда\*\*/);
  assert.equal(s.split("add_comment").length, 2, "add_comment назван где-то ещё");
});

test("в ждущую задачу не пишет ни журнал, ни комментарий: «Ждёт меня» смотрит последнюю запись (waiting.ts)", () => {
  const rule = read("how-we-work/record-kinds.md").split("\n").find((l) => l.startsWith("- **Ждущая задача"));
  assert.ok(rule, "нет правила в record-kinds.md");
  for (const w of ["«остановка», «вопрос» или с заполненным «жду», где назван участник команды", "Запись человека о своей работе (`log-work`), его ответ и записи агентов под своим ключом идут как прежде", "Туда не пишешь ни журнал, ни комментарий", "`get_task`"]) assert.ok(rule.includes(w), w);
  assert.match(section("Как писать"), /\*\*В ждущую задачу учёт не пишет\*\*[^\n]*«Ждущая задача»/);
  assert.doesNotMatch(s, /ожидания не трогает/);
  for (const f of ["log-work/SKILL.md", "new-task/SKILL.md"]) assert.match(read(f), /`record-kinds\.md`, «Ждущая задача»/, f);
});

test("ключ повтора различает инструмент и событие: одинаковый ключ молча теряет запись", () => {
  assert.ok(section("Как писать").includes("«учёт:<инструмент>:<задача>:<событие>:<отличие>», где отличие — номер D-… или PR либо дата и время события"));
});

test("правила по номерам: один абзац, номера, ссылка на реестр", () => {
  const sec = section("Правила по номерам").split("\n").slice(2).join("\n").trim();
  assert.ok(!sec.includes("\n") && sec.length < 700, `раздел: ${sec.length} знаков`);
  for (const id of ["СП-34", "СП-119", "СП-125", "СП-192", "СП-201", "СП-203"]) assert.match(sec, new RegExp(`${id}(?!\\d)`), id);
  assert.match(sec, /СП-195/);
  assert.match(sec, /get_rules/);
  assert.match(sec, /docs\/rules-registry\.md/);
});

test("решение руководителя в журнале — «записано решение D-…», а не вид «решение»", () => {
  for (const f of ["log-work/SKILL.md", "new-task/SKILL.md", "how-we-work/record-kinds.md"]) assert.match(read(f), /«?записано решение D-…»/, f);
  assert.doesNotMatch(read("log-work/SKILL.md"), /выбор из вариантов — «решение»/);
  assert.doesNotMatch(read("new-task/SKILL.md"), /по пути, — вид «решение»/);
});

test("паспорт ускорения: инструменты названы, «мало данных» не пишется замером «после», вывод — после слова руководителя", () => {
  const sec = section("Ускорение");
  for (const w of ["`list_speedups`", "`set_speedup`", "`add_speedup_measure`", "это ещё не замер «после»", "после слова руководителя"]) assert.ok(sec.includes(w), w);
  assert.doesNotMatch(s, /в коннекторе ещё нет/);
  assert.match(sec, /вместе с ним заводишь задачу «Замерить: [^\n]*`create_task`[^\n]*срок — дата замера/);
  assert.match(sec, /задача на замер та же/);
  const check = section("Сверка");
  for (const w of ["`list_speedups`", "«нет цифры до»", "«замер просрочен»", "«ждёт вывода»"]) assert.ok(check.includes(w), w);
});

test("правило в решении — строкой, которую сверяет база (tl-pm-demo, rules_guard)", () => {
  const sec = section("Правило");
  for (const w of ["`СП-83: «полный текст»`", "`СП-5, СП-6: отменить`", "`СП-6: заменить на СП-7`", "`СП-5: среды ФАБ, ОРД`"]) assert.ok(sec.includes(w), w);
  assert.match(sec, /Учёт этого не делает/);
});
