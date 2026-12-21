// T-1435 волна 7, часть 4: Паровоз берёт задачи очередью Studio (op_take) — участок, полоса 3 по одной и предел линии (D-0188)
// проверяет только выдача из очереди; take_next_for_dev — запасной путь, когда op_take в коннекторе нет.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dir, f), "utf8");

test("AC-1: schedule.md п.2 — новая задача через op_take роли ФАБ.ведущий по проекту линии, take_for_dev после него не зовётся", () => {
  const s = read("schedule.md");
  const line = s.split("\n").find((l) => l.includes("`op_take`")) ?? "";
  assert.match(line, /`role: ФАБ\.ведущий`/);
  assert.match(line, /`project`/);
  assert.match(line, /участок задачи и предел линии считает трекер/);
  assert.match(line, /`take_for_dev` не зовёшь/);
});

test("AC-2: take_next_for_dev — только когда op_take в коннекторе нет (schedule.md, steps.md, stop.md)", () => {
  assert.match(read("schedule.md"), /Нет `op_take` в коннекторе — `take_next_for_dev`/);
  assert.match(read("steps.md"), /Следующую по очереди — `op_take`[^\n]*нет его в коннекторе — `take_next_for_dev`/);
  assert.match(read("stop.md"), /Следующую выдаёт трекер \(`op_take`, без него — `take_next_for_dev`\)/);
});
