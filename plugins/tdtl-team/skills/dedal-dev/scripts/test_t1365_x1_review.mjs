// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1365_x1_review.mjs
// T-1365 Х1, ревьюер круг 1: прежний Б-2 T-1307 был единственным утверждением про `git push -u origin HEAD` (пуш ветки, которой ещё нет в GitHub).
// Пуш из «Подписи модели» ушёл вместе с переписыванием истории; правило осталось в take-task/steps.md п.7 «Один пуш» — его и держим.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const steps = readFileSync(join(here, "..", "..", "take-task", "steps.md"), "utf8");

test("T-1365 ревьюер: steps.md «Один пуш» — до PR ветку пушишь с upstream (`git push -u origin HEAD`)", () => {
  const l = steps.split("\n").find((x) => x.includes("**Один пуш** (T-1307)")) ?? "";
  assert.ok(l, "нет строки «Один пуш» (T-1307)");
  assert.match(l, /До PR ветку пушишь \(`git push -u origin HEAD`\)/);
});
