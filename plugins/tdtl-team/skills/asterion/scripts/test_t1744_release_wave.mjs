// node --test plugins/tdtl-team/skills/asterion/scripts/test_t1744_release_wave.mjs
// T-1744 часть 2, D-0221: волна утверждённого релиза идёт без «да»; что раньше держало «да», держат список вопросов и проверка Астериона.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const read = (f) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../..", f), "utf8");
const w = read("wave/release-wave.md");
const LIST = "Решено по рекомендации, волна N:";

test("вопрос человеку — ровно шесть видов", () => {
  const from = w.indexOf("**2. Вопрос человеку"), to = w.indexOf("Не ясно, из этого ли списка, — вопрос.");
  assert.ok(from > 0 && to > from);
  assert.deepEqual(w.slice(from, to).split("\n").filter((l) => l.startsWith("- ")), [
    "- деньги и потолки расходов;",
    "- выпуск клиентам;",
    "- доступ к уже существующим данным шире прежнего (права на новые объекты самой волны сюда не входят: их даёт таблица «роль × действие», проверяет Астерион);",
    "- удаление прежних данных;",
    "- секреты и боевая база;",
    "- рост состава релиза, а также отказ от того, что заказ обещает.",
  ]);
});

test("ответ человека не запускает волну с прежним текстом", () => {
  assert.match(w, /проверку у Астериона просишь после ответа и правок по нему/);
  assert.match(w, /Рекомендация спорит с действующим решением D-… или правилом СП-… — не решаешь/);
});

test("список решённого: одна метка у того, кто пишет, проверяет и шлёт сводку", () => {
  for (const f of ["wave/release-wave.md", "asterion/1-tech-and-seeds.md", "asterion/7-questions.md"]) assert.ok(read(f).includes(LIST), f);
});

test("Астерион проверяет деление, открытый вопрос узла держит, несостоявшееся слияние снимает «проверен»", () => {
  const a = read("asterion/1-tech-and-seeds.md");
  assert.match(a, /### Волна утверждённого релиза \(D-0221, T-1744\)/);
  assert.match(a, /спорит с действующим решением — «держит»: это вопрос Ерлану/);
  assert.match(a, /не держит только у волны вне утверждённого релиза/);
  assert.match(a, /сразу новый вердикт в узел «Астерион: техпроект не готов — PR #N: не слился/);
});

test("запуск узнают по записям трекера дословно, «да» агент не пишет", () => {
  assert.ok(w.includes("«Трекер: волна запущена по утверждённому релизу — …»"));
  assert.ok(w.includes("«Трекер: волна не запущена — …»"));
  assert.match(w, /запасной путь только на этот случай; сам его не пишешь/);
  assert.match(read("asterion/7-questions.md"), /«волна запущена по утверждённому релизу», `in`: «журнал»/);
});

test("навыки, которые ведут волну, ссылаются на порядок, вне релиза «да» остаётся", () => {
  for (const f of ["wave/SKILL.md", "dedal-dev/wave.md", "dedal-architect/release.md"]) assert.ok(read(f).includes("release-wave.md"), f);
  assert.doesNotMatch(read("dedal-architect/release.md"), /«Да» на волну — отдельное/);
  assert.match(read("wave/SKILL.md"), /\*\*Где «да»\.\*\*/);
});
