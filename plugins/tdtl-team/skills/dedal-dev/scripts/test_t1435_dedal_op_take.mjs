// T-1435 (тред «Довести Систему 1.0», 18.12): Дедал берёт задачи очередью — op_take со своими линиями (tl-pm-demo 0115),
// а не take_for_dev по задаче повода (ревьюер прошлой ветки: путь queue шёл мимо правил линий; «не беру» оставлял задачу на Дедале; op_step не запрещён).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dir, f), "utf8");

// AC-1 (линии) заменён: очередь делится по репозиторию — test_t1435_dedal_op_take_2.mjs (круг 2 ревьюера).

test("AC-2: start.md «Ранний выход» — выданная op_take уже твоя: «остановка», не «не беру»; следующую — op_take, не find_tasks «К разработке»", () => {
  const l = read("start.md").split("\n").find((x) => x.includes("**Ранний выход**")) ?? "";
  assert.match(l, /Выданная `op_take` уже твоя — «остановка» с причиной, не «не беру»/);
  assert.match(l, /Следующую — `op_take`/);
  assert.match(l, /ведёт другая живая сессия/);
  assert.doesNotMatch(l, /find_tasks/);
});

test("AC-3: start.md — «нет зоны» идёт «Ранним выходом»; «Готовое зерно» смотрит очередь op_queue, не берёт её", () => {
  const s = read("start.md");
  assert.match(s, /Нет зоны — «Ранний выход» с причиной «нет зоны»/);
  const z = s.split("\n").find((x) => x.includes("**Готовое зерно**")) ?? "";
  assert.match(z, /очередь \(`op_queue`, `task.md` п\.4\) пуста/);
});

test("AC-4: take-task/steps.md п.1 — Дедал при общем файле идёт «Ранним выходом», без «карточку не трогает»", () => {
  const t = readFileSync(join(dir, "..", "take-task", "steps.md"), "utf8");
  assert.match(t, /Дедал — «Ранний выход» \(`dedal-dev\/start\.md`, п\.5\)/);
  assert.doesNotMatch(t, /Дедал карточку не трогает/);
});
