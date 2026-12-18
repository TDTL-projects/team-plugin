// node --test plugins/tdtl-team/skills/how-we-work/scripts/test_*.mjs
// T-1445 А2, круг ревьюера 1: раздел «Правила по номерам» - один абзац без текста правил (п.2), строка в CLAUDE.md плагина (п.3),
// старшинство не меняется - до задачи на переход ведут по навыку (п.4).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const skills = join(here, "..", "..");
const root = join(skills, "..", "..", "..");
const NAMES = ["how-we-work", "pm", "new-task", "wave", "log-work", "my-tasks", "publish-to-drive", "tidy-drive", "process-card"];
const section = (name) => {
  const s = readFileSync(join(skills, name, "SKILL.md"), "utf8");
  const i = s.indexOf("\n## Правила по номерам\n");
  assert.ok(i >= 0, `${name}: нет раздела`);
  const j = s.indexOf("\n## ", i + 3);
  return s.slice(i + "\n## Правила по номерам\n".length, j < 0 ? undefined : j).trim();
};

for (const name of NAMES) {
  test(`${name}: раздел - один абзац, номера без текста правил; до перехода - по навыку`, () => {
    const sec = section(name);
    assert.ok(!sec.includes("\n"), "раздел больше одного абзаца");
    assert.ok(sec.length < 700, `раздел длинный (${sec.length}): похоже на пересказ правил`);
    assert.doesNotMatch(sec, /главнее/);
    assert.match(sec, /до отдельной задачи на переход ведёшь по навыку/);
    assert.match(sec, /СП-195\)/);
  });
}

test("CLAUDE.md плагина: номера правил, СП-195, раздел «Правила по номерам»", () => {
  const c = readFileSync(join(root, "CLAUDE.md"), "utf8");
  assert.match(c, /СП-195/);
  assert.match(c, /«Правила по номерам»/);
  assert.match(c, /СП-189/);
});
