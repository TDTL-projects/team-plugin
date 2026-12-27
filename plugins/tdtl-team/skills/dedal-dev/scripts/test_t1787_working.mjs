// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1787_working.mjs
// T-1787, вердикт Астериона по PR #177: поломка работавшего и неверный результат в обычной работе держат слияние на любом круге.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(here, f), "utf8");

test("сломано работавшее или результат неверный — блокер и в навыке, и у ревьюера", () => {
  const w = /в обычной работе сломано то, что работало до PR, или результат неверный/;
  assert.match(read("refs/ceiling.md").split("Остальное —")[0], w);
  assert.match(read("../../agents/reviewer.md").split("\n").find((l) => l.startsWith("**Потолок**")).split("Прочее —")[0], w);
});
