// T-1435 круг 1: после op_take операцию ведёт статус задачи (tl-pm-demo 0106) — op_step Паровоз не зовёт (из-за этого закрыт #126).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
test("AC-3: schedule.md — после op_take op_step не зовёшь, операцию ведёт статус", () => {
  const line = readFileSync(join(dir, "schedule.md"), "utf8").split("\n").find((l) => l.includes("`op_take`")) ?? "";
  assert.match(line, /`op_step` тоже \(ведёт статус\)/);
});
