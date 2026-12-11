// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1204_group_checks.mjs
// T-1204, блокеры ревьюера круга 1: группа листа Голема в `main` не берёт послаблений конца волны из wave.md п.9
// (вердикт на цепочку, тестировщик и сверка в конце волны) и называет режим смешанной группы.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dd = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dd, f), "utf8");
const p3 = () => read("golem-sheet.md").split("\n").find((l) => l.startsWith("3. **Ветка и PR.**")) ?? "";

test("T-1204 Б-1: группа в режиме «задача» — из wave.md п.9 только ветка и PR на цепочку; вердикт на голову PR, «да», тестировщик и сверка — по task.md", () => {
  const s = p3();
  assert.match(s, /не берёшь[^\n]*вердикт один на цепочку/);
  assert.match(s, /тестировщик и сверка в конце волны/);
  assert.match(s, /`task\.md` пп\.8а–15 по каждой задаче/);
  assert.match(s, /вердикт на голову PR и «да» \(п\.11\)/);
  assert.match(s, /тестировщик \(п\.12\)/);
  assert.match(s, /сверка \(п\.15\)/);
});

test("T-1204 Б-2: режим смешанной группы — хоть одна «задача» — вся группа в режиме «задача»; в fast.md — только быстрая задача с отметкой", () => {
  const s = p3();
  assert.match(s, /все её задачи[^\n]*режима «быстрый» — пачка `fast\.md`/);
  assert.match(s, /хоть одна «задача» — вся группа в режиме «задача»/);
  const f = read("fast.md");
  assert.match(f, /задача режима «быстрый» с отметкой группы листа Голема — пачка по `golem-sheet\.md`/);
});
