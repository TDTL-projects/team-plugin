// node plugins/tdtl-team/skills/dedal-dev/scripts/test_t1491_skill.mjs
// T-1491: dedal-dev task.md — по находке Голема gate.mjs pr с --pr-body (п.8а), без стопа «находка Голема» — условие слияния (п.14).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const task = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "task.md"), "utf8");
const point = (n) => task.match(new RegExp(`^\\*\\*${n}\\. [^\\n]*`, "m"))?.[0] ?? "";

test("T-1491 AC-7: task.md п.8а — находка Голема: gate.mjs pr с --pr-body, стоп «находка Голема» — строка в PR или назад к п.6", () => {
  const p = point("8а");
  assert.match(p, /[Нн]аходка Голема[^\n]*`--pr-body/);
  assert.match(p, /gh pr view <N> --json body --jq \.body/);
  assert.match(p, /стоп «находка Голема»[^\n]*п\.6/);
});

test("T-1491 AC-7: task.md п.14 — последний gate.mjs pr с --pr-body без стопа «находка Голема» в условиях слияния", () => {
  const p = point("14");
  assert.match(p, /gate\.mjs pr[^\n]*`--pr-body`[^\n]*без стопа «находка Голема»/);
});
