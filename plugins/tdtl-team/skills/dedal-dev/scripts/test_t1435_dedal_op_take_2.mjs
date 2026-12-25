// T-1435 круг 2 ревьюера: очередь Дедала — по репозиторию зерна (tl-pm-demo 0115_op_take_repo), не по линии:
// P-08 (DocsSystem) и трекер — одна линия СТД. Повод queue назван явно — его задача не «названная».
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dir, f), "utf8");

test("AC-1: task.md п.4 — повод queue и очередь: op_take, просмотр op_queue, оба с repo своих репозиториев", () => {
  const l = read("task.md").split("\n").find((x) => x.startsWith("**4. Взять.**")) ?? "";
  assert.match(l, /Из очереди \(и повод `queue`\) — `op_take`, смотреть — `op_queue`; оба с `role: ФАБ\.ведущий`, `repo: tradelab-app, tl-pm-demo, team-plugin, tradelab-orda`/);
  assert.match(l, /`take_for_dev` и `op_step` не зовёшь/);
  assert.match(l, /Названную человеком — `take_for_dev T-…`/);
  assert.doesNotMatch(l, /line:/);
});
