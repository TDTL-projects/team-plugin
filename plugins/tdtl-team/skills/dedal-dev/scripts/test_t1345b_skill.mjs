// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1345b_skill.mjs
// T-1345: признак продолжения в start.md п.5 виден без журнала целиком (статус задачи или счётчик хода в «главном»);
// «Занятость»: запись до роли — «ход», после — «итог».
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const start = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "start.md"), "utf8");

test("п.5: продолжение — по статусу или счётчику хода в «главном», не по записи «запуск начат»", () => {
  const p5 = start.split("\n").find((l) => l.startsWith("5. **Пакет**"));
  assert.match(p5, /в продолжении \(задача твоя и уже не «К разработке»: «В работе», «Ожидание» или «На проверке» с открытым PR; или в «главном» счётчик хода не пуст\) — `journal: «всё»`/);
  assert.doesNotMatch(p5, /своя «запуск начат» без конца/);
});

test("«Занятость»: до роли — «ход», после — «итог»", () => {
  assert.match(start, /Запись до роли — «ход», после — «итог» \(`roles\.md`\)\./);
});
