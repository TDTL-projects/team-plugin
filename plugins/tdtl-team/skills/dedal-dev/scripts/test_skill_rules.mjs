// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_*.mjs
// T-0863: два правила навыка держатся в тексте SKILL.md — их читает ведущая сессия Дедала.
// 1) метка «автослияние» — только после кода 0 label-gate.mjs (голова PR = проверенный и запушенный коммит, CI на нём закончился);
// 2) после записи «остановка» или «вопрос» — ни одной записи без вида («запуск закончен» — в ту же запись), иначе ответ не разбудит.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const skill = readFileSync(join(here, "..", "SKILL.md"), "utf8");
const section = (title) => {
  const i = skill.indexOf(`## ${title}`);
  assert.ok(i >= 0, `нет раздела «${title}»`);
  const j = skill.indexOf("\n## ", i + 3);
  return skill.slice(i, j < 0 ? undefined : j);
};

test("правило 1: метка — после label-gate.mjs с кодом 0; скрипт на месте; голова PR перечитывается перед меткой", () => {
  const s = section("Слияние — меткой");
  assert.ok(existsSync(join(here, "label-gate.mjs")), "нет scripts/label-gate.mjs");
  const gateAt = s.indexOf("label-gate.mjs --sha"), labelAt = s.indexOf("labels[]=автослияние");
  assert.ok(gateAt >= 0, "нет вызова label-gate.mjs --sha");
  assert.ok(labelAt > gateAt, "команда метки должна идти после label-gate.mjs");
  assert.match(s, /только после последнего коммита и конца CI/);
  assert.match(s, /pulls\/<N> > pr\.json/, "голова PR перечитывается перед меткой");
  assert.match(s, /--local/, "проверка, что последний коммит запушен");
  assert.match(s, /Метку без кода 0 не ставишь/);
  // старой формулировки «CI зелёный — ставь метку» без проверки больше нет
  assert.doesNotMatch(s, /и CI зелёный, ветка свежая: `gh api -X POST/);
});

test("правило 1: повод automerge назван в начале запуска и в «Не слил»", () => {
  assert.match(section("Начало запуска"), /`automerge`/);
  assert.match(section("Слияние — меткой"), /поводом `automerge`/);
});

test("правило 2: после «остановки» или «вопроса» — ни одной записи без вида; «запуск закончен» — в той же записи", () => {
  const end = section("Конец запуска");
  assert.match(end, /После записи вида «остановка» или «вопрос» в этой задаче \(у волны — в узле\) — ни одной записи без вида/);
  assert.match(end, /«запуск закончен» — в ней же, а не следом отдельной записью/);
  assert.match(end, /T-0811/);
  assert.match(section("Запись в трекер"), /После «остановки» или «вопроса» в задаче записей без вида нет/);
});
