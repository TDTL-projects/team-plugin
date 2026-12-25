// T-1435 круг 3 ревьюера: в очереди Дедала все репозитории линии TradeLab (таблица линий take-task): tradelab-app, tl-pm-demo, team-plugin, tradelab-orda (T-1639).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const dir = join(dirname(fileURLToPath(import.meta.url)), "..");

test("AC-1: task.md п.4 — repo очереди: tradelab-app, tl-pm-demo, team-plugin, tradelab-orda", () => {
  const l = readFileSync(join(dir, "task.md"), "utf8").split("\n").find((x) => x.startsWith("**4. Взять.**")) ?? "";
  assert.match(l, /`repo: tradelab-app, tl-pm-demo, team-plugin, tradelab-orda`/);
});
