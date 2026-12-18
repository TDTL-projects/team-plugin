// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_*.mjs
// T-0863: два правила навыка держатся в тексте SKILL.md — их читает ведущая сессия Дедала.
// 1) метка «автослияние» — только после кода 0 label-gate.mjs (голова PR = проверенный и запушенный коммит, CI на нём закончился);
// 2) после записи «остановка» или «вопрос» — ни одной записи без вида («запуск закончен» — в ту же запись), иначе ответ не разбудит.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
// T-1140 п.13: навык разрезан на ядро SKILL.md и файлы по случаю — правила ищем во всех *.md навыка (ядро первым).
const skill = ["SKILL.md", ...readdirSync(join(here, "..")).filter((f) => f.endsWith(".md") && f !== "SKILL.md").sort()].map((f) => readFileSync(join(here, "..", f), "utf8")).join("\n");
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
  assert.match(s, /pulls\/\$N > "\$D\/pr\.json"/, "голова PR перечитывается перед меткой");
  assert.match(s, /\[ "\$\(gh api \$A\/pulls\/\$N --jq \.head\.sha\)" = "\$H" \] && gh api -X POST/, "голова сверяется ещё раз прямо перед меткой");
  assert.match(s, /--head-commit/, "путь «ветка отстала»: merge-коммит GitHub узнаётся по head.json");
  assert.match(s, /update-branch/);
  assert.match(s, /--local/, "проверка, что последний коммит запушен");
  assert.match(s, /Метку без кода 0 не ставишь/);
  // старой формулировки «CI зелёный — ставь метку» без проверки больше нет
  assert.doesNotMatch(s, /и CI зелёный, ветка свежая: `gh api -X POST/);
});

test("правило 1: ожидание слияния выходит и при снятой метке (не пишет «ждёт автослияния» на PR без метки)", () => {
  const s = section("Слияние — меткой");
  assert.match(s, /\.merged or \(\[\.labels\[\]\.name\] \| index/);
  assert.match(s, /Метки нет — «Не слил» ниже, в этом же запуске/);
});

test("правило 1: повод automerge назван в начале запуска и в «Не слил»", () => {
  assert.match(section("Начало запуска"), /`automerge`/);
  assert.match(section("Слияние — меткой"), /поводом `automerge`/);
});

// T-1417: «без вида» держит трекер (T-1415, 0112: агенту вид обязателен); правило о виде после остановки — «только остановка/вопрос с тем же waiting»
test("правило 2: после «остановки» или «вопроса» — только «остановка»/«вопрос» с тем же waiting; «запуск закончен» — в той же записи", () => {
  const end = section("Конец запуска");
  assert.match(end, /\*\*После «остановки» или «вопроса»\*\* в задаче \(у волны — в узле\), пока нет ответа, — только «остановка»\/«вопрос» с тем же `waiting`: иной вид снимает ожидание/);
  assert.match(end, /текст начинается дословно «Дедал: запуск закончен — остановка: <причина>»/);
  assert.match(end, /так же в «Слить не дали» ниже, только статус там другой/);
  assert.match(end, /`dev_run` `action: end`/);
  assert.doesNotMatch(end, /кроме «Слить не дали»/);
  // «Слить не дали»: запись вида «остановка» — она же конец запуска (T-1140 п.13: абзац — в merge.md, раздел «Слить не дали»)
  const merge = section("Слить не дали");
  assert.match(merge, /\*\*Слить не дали\*\*/);
  assert.match(merge, /она же конец запуска, отдельной «запуск закончен» после неё нет: «Дедал: запуск закончен — остановка: слить PR #N/);
  assert.match(end, /T-0811/);
  assert.match(section("Запись в трекер"), /Без вида запись агента трекер не примет \(T-1415\)/);
});
