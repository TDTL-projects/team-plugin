// node --test plugins/tdtl-team/skills/how-we-work/scripts/test_*.mjs
// T-1445 А2 (СП-195, условие 2 выпуска 1.0 СП-281): навыки Ариадны держат номера правил разделом «Правила по номерам» и ссылкой на реестр (СП-189).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const skills = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const NEED = {
  "how-we-work": ["СП-102", "СП-117", "СП-125", "СП-189"],
  pm: ["СП-21", "СП-24", "СП-203"],
  "new-task": ["СП-21", "СП-24", "СП-192", "СП-201"],
  wave: ["СП-25", "СП-66"],
  "log-work": ["СП-27", "СП-119", "СП-201"],
  "my-tasks": ["СП-38", "СП-56"],
  "publish-to-drive": ["СП-199", "СП-219"],
  "tidy-drive": ["СП-199", "СП-219"],
  "process-card": ["СП-18", "СП-266"],
};

for (const [name, ids] of Object.entries(NEED)) {
  test(`${name}: раздел «Правила по номерам» с нужными СП- и ссылкой на реестр`, () => {
    const s = readFileSync(join(skills, name, "SKILL.md"), "utf8");
    const i = s.indexOf("\n## Правила по номерам\n");
    assert.ok(i >= 0, "нет раздела «Правила по номерам»");
    const j = s.indexOf("\n## ", i + 3);
    const sec = s.slice(i, j < 0 ? undefined : j);
    for (const id of ids) assert.match(sec, new RegExp(`${id}(?!\\d)`), `нет ${id}`);
    assert.match(sec, /СП-195/);
    assert.match(sec, /get_rules/);
    assert.match(sec, /docs\/rules-registry\.md/);
  });
}
