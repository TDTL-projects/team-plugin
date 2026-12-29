// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t2040_order_2.mjs
// T-2040, блокер ревьюера 1: после снятия черновика берут самый новый запуск, пустой запуск — не тупик,
// проверка, по которой запуск зелёный, названа по имени. Выборка берётся из текста refs/short-checks.md
// и разбирается здесь же: без jq, сети и внешних программ.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const skill = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Кусок «Порядок с новым CI» — построчно. */
function order() {
  const ls = readFileSync(join(skill, "refs/short-checks.md"), "utf8").split("\n");
  const i = ls.findIndex((l) => /^### .*нов[а-яё]* CI/i.test(l));
  assert.ok(i >= 0, "нет куска с порядком для нового CI");
  const j = ls.findIndex((l, k) => k > i && /^#{2,4} /.test(l));
  return ls.slice(i, j < 0 ? undefined : j);
}
/** Выражение --jq из команды поиска запуска по голове. */
function selection() {
  const l = order().find((x) => x.includes("head_sha=<голова>") && x.includes("--jq"));
  assert.ok(l, "нет команды поиска запуска по head_sha=<голова>");
  const m = /--jq "([^"]+)"/.exec(l);
  assert.ok(m, "в команде поиска нет выражения --jq");
  return m[1];
}

// Что jq делает с отобранным списком; порядок списка — как в ответе GitHub. Другое выражение — красное.
const PICK = {
  "first": (a) => a[0],
  "last": (a) => a.at(-1),
  ".[0]": (a) => a[0],
  ".[-1]": (a) => a.at(-1),
  "max_by(.id)": (a) => [...a].sort((x, y) => x.id - y.id).at(-1),
  "min_by(.id)": (a) => [...a].sort((x, y) => x.id - y.id)[0],
  "sort_by(.id) | last": (a) => [...a].sort((x, y) => x.id - y.id).at(-1),
};
/** Номер запуска, который отдаст выражение на ответе с этими номерами; пусто — "". */
function run(expr, ids, p) {
  const m = /^\[\.workflow_runs\[\] \| select\(\.id > <P>\)\] \| (.+) \| \.id \/\/ empty$/.exec(expr);
  assert.ok(m, `выборку не разобрать: ${expr}`);
  const pick = PICK[m[1]];
  assert.ok(pick, `неизвестный выбор из списка: ${m[1]}`);
  const found = pick(ids.filter((id) => id > p).map((id) => ({ id })));
  return found ? String(found.id) : "";
}
// Два новых запуска и <P>: от новых к старым, и тот же ответ с переставленными запусками одной секунды.
const ANSWERS = [[300, 200, 100], [200, 300, 100]];
const newest = (expr) => ANSWERS.every((ids) => run(expr, ids, 100) === "300");

test("T-2040 AC-3: из двух новых запусков берут самый новый, в каком бы порядке они ни пришли", () => {
  const expr = selection();
  for (const ids of ANSWERS) assert.equal(run(expr, ids, 100), "300", `ответ ${ids}: ${expr}`);
});

test("T-2040 AC-3: нет запуска новее <P> — выборка пустая", () => {
  const expr = selection();
  assert.equal(run(expr, [], 100), "");
  assert.equal(run(expr, [100, 90], 100), "");
});

test("T-2040 AC-3: проверка выборки ловит last и first, а max_by(.id) пропускает", () => {
  const as = (pick) => `[.workflow_runs[] | select(.id > <P>)] | ${pick} | .id // empty`;
  assert.equal(newest(as("last")), false);
  assert.equal(newest(as("first")), false);
  assert.equal(newest(as("max_by(.id)")), true);
});

test("T-2040 AC-3: пустой или отменённый запуск — искать новее, нет — остановка «среда»; зелёный на этой голове остаётся", () => {
  const o = order();
  const l = o.find((x) => /пуст/i.test(x) && /отмен[её]н/i.test(x));
  assert.ok(l, "не сказано, что делать с пустым или отменённым запуском");
  assert.match(l, /(ищи|искать)[^.;]{0,60}?нов(ее|ый)/i, "не сказано искать запуск новее");
  assert.match(l, /нет[^.;]{0,30}?остановк[^.;]{0,30}?сред/i, "новее нет — не названа остановка «среда»");
  assert.match(l, /кроме|случа[йе][^.;]{0,20}?ниже|уже есть/i, "остановка перебивает случай «зелёный на этой голове уже есть»");
  assert.ok(o.some((x) => /уже есть[^\n]{0,40}?зел[её]н/i.test(x) && /итог[^\n]{0,20}?по нему/i.test(x)),
    "пропал случай «зелёный на этой голове уже есть — итог по нему»");
});

test("T-2040 AC-3: для Nexus и Studio названа проверка, которая обязана быть success", () => {
  const l = order().find((x) => /обязан/i.test(x) && /`success`/.test(x));
  assert.ok(l, "не названа проверка, которая обязана быть success");
  assert.match(l, /(Nexus|tradelab-app)[^;]{0,20}?«Линт, типы, юнит-тесты, сторож данных»/, "проверка Nexus");
  assert.match(l, /(Studio|tl-pm-demo)[^;]{0,20}?`deno`/, "проверка Studio");
});
