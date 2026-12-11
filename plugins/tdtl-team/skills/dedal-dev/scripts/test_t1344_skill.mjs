// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1344_skill.mjs
// T-1344: личное сообщение Дедала — одно правило в tracker.md: только остановка линии, деньги, боевая база,
// и не шлёт, если то же уйдёт остановкой под «да». Что send_message больше нигде в навыках и агентах (кроме asterion, munin, take-task), — test_t1274_skill.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const tracker = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "tracker.md"), "utf8");

test("«Личное сообщение»: три случая и «не шлёшь, если то же уйдёт остановкой под «да»» — одной строкой", () => {
  const line = tracker.split("\n").find((l) => l.startsWith("- **Личное сообщение**"));
  assert.ok(line, "нет строки «Личное сообщение»");
  assert.match(line, /^- \*\*Личное сообщение\*\* \(`send_message`, push\) — только: стоит вся линия, деньги, боевая база\. /);
  assert.match(line, /не шлёшь, если то же уйдёт остановкой под «да»/);
  assert.equal(tracker.split("\n").filter((l) => /send_message/.test(l)).length, 1);
});
