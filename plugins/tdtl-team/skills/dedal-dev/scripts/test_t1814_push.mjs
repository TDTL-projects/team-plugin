// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1814_push.mjs
// T-1814: ветка уходит на GitHub до PR — сразу после замка и после коммитов с кодом; после открытия PR — прежний «один пуш на круг».
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const skill = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(skill, f), "utf8");
// пункты task.md от «**from.» до «**to.», не включая последний
const points = (from, to) => {
  const t = read("task.md");
  const i = t.indexOf(`\n**${from}.`);
  const j = t.indexOf(`\n**${to}.`);
  assert.ok(i >= 0 && j > i, `нет пунктов ${from}–${to} в task.md`);
  return t.slice(i + 1, j);
};
// одно предложение, в котором есть все якоря
const sentence = (text, anchors, what) => {
  const s = text.split(/\n|(?<=\.)\s+(?=[«`*А-ЯЁA-Z])/).find((x) => anchors.every((a) => a.test(x)));
  assert.ok(s, `нет предложения: ${what}`);
};
// Правило — в task.md пп.6–10 или в refs/one-session.md (на него ссылается п.6): у task.md почти нет запаса по test_t1417_skill.mjs.
const rule = () => `${points(6, 11)}\n${read("refs/one-session.md")}`;
const PUSH = /git push|пуш|отправ/i;
const LEAD = /ведущ[а-яё]+ сесси|отправляешь|пушишь/i;

test("T-1814 AC-1: «Спека и тесты» с замком — на GitHub сразу и без PR при любом порядке; названо, кто отправляет", () => {
  sentence(rule(), [/Спека и тесты|зам(о)?к/i, PUSH, LEAD, /сразу/i, /без PR/], "раздельно: ведущая сессия отправляет коммит с замком сразу, без PR");
  assert.match(read("refs/one-session.md"), /Сразу за ним — `git push` ветки, один раз, без PR/, "в одной сессии отправляет исполнитель");
});

test("T-1814 AC-2: до PR ветку отправляет ведущая сессия — после возврата роли и по таймеру; в одной сессии — сначала сверка", () => {
  sentence(
    rule(),
    [/До (открытия )?PR/i, LEAD, /возврат[а-яё]* рол/i, /нов[а-яё]+ коммит/i, /таймер/i, /пока роль (идёт|работает)/i],
    "«до PR отправляет ведущая: после каждого возврата роли с новыми коммитами и по фоновому таймеру, пока роль идёт»",
  );
  sentence(
    rule(),
    [/перв[а-яё]+ [^.]{0,25}(отправк|пуш)/i, /после сверки|только после|после того,? как/i, /голов[а-яё]+ ветки на GitHub/i, /коммит[а-яё]* с тестами/i],
    "в одной сессии первая отправка ведущей — только после сверки, что голова ветки на GitHub — коммит с тестами",
  );
});

test("T-1814 AC-3: после открытия PR — прежний «один пуш на круг», отправки по таймеру и возврату кончаются", () => {
  assert.match(points(10, 11), /один пуш на круг/);
  sentence(rule(), [/после открытия PR|PR открыт|открыт PR|с открытым PR|после PR/i, /один пуш/i], "граница новой отправки: открытый PR, дальше один пуш на круг");
});

test("T-1814 AC-4: каждый новый замок до кода отправляется сразу", () => {
  sentence(rule(), [/(кажд|нов|повторн)[а-яё]+ [^.]{0,30}зам(о)?к/i, /до кода/i, PUSH, /сразу/i], "«каждый новый замок до кода — сразу отправить»");
});
