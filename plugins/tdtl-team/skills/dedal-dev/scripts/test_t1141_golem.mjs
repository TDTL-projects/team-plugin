// T-1141 п.3 (просьба Ерлана 08.12): повод диспетчера golem_list в кодах повода и правило «неразобранный лист Голема — после
// ответов, раньше готового зерна и очереди» в dedal-dev. Запуск: node plugins/tdtl-team/skills/dedal-dev/scripts/test_t1141_golem.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const line = (f, head) => readFileSync(join(dir, f), "utf8").split("\n").find((l) => l.startsWith(head)) ?? "";

test("start.md п.2: код повода golem_list — лист Голема, шаг 4г", () => {
  assert.match(line("start.md", "2. **Повод**"), /лист Голема — `golem_list` \(4г\)/);
});

test("start.md 4г: лист — раньше зерна и очереди при любом поводе (шаги идут по порядку: после 4б), один лист за запуск", () => {
  const g = line("start.md", "4г. **Листы Голема**");
  assert.match(g, /разбери по `task\.md` п\.12 раньше зерна и очереди, при любом поводе \(один лист за запуск\)/);
  assert.match(g, /и в задаче приёмки тоже/);
});
