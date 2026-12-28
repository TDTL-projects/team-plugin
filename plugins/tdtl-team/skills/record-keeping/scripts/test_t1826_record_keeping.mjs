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

test("ожидание диспетчера учёт не снимает: комментарий вместо записи журнала", () => {
  assert.match(section("Как писать"), /«остановки» или «вопроса»[^\n]*комментарием \(`add_comment`\)/);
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
