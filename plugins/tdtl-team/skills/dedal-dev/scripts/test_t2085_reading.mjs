// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_*.mjs
// T-2085 AC-5: правила разведчика не входят в чтение запуска; сами пределы держат прежние тесты.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dir, f), "utf8");

test("T-2085 AC-5: правила разведчика вне чтения запуска — на них ссылается только строка таблицы ролей", () => {
  const docs = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(".md") && !/^refs[\\/]/.test(f));
  assert.deepEqual(docs.filter((f) => read(f).includes("refs/scout.md")), ["roles.md"]);
  const lines = read("roles.md").split("\n").filter((l) => /scout/i.test(l));
  assert.equal(lines.length, 1);
  assert.ok(lines[0].startsWith("|") && lines[0].includes("refs/scout.md"), lines[0]);
});
