// T-2188, ревьюер, круг 1, блокеры 2–4: CI на черновике не ждут, матрицу папки именно прогоняют, пакет в круге исправления не трогают.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (...p) => readFileSync(join(plugin, ...p), "utf8");
const packet = () => read("skills", "dedal-dev", "refs", "packet.md");
const agent = (a) => read("agents", `${a}.md`);

test("T-2188 AC-2: прогон, который повторит CI, не ждут на черновике", () => {
  const p = packet().split("\n").find((l) => l.startsWith("2. ")&& l.includes("CI")) ?? assert.fail("нет п.2");
  assert.match(p, /«Порядок с новым CI»/);
  assert.match(p, /на черновике[^.]*не ждёшь/);
});
test("T-2188 AC-2: рядом со сборкой папки — её прогон; перепись — только CI", () => {
  for (const t of [packet(), agent("dev-executor"), agent("spec-tests")]) {
    assert.match(t, /db-build\.mjs --folder <имя>` и `supabase test db db-parts\/folder-<имя>\.sql`/);
    assert.match(t, /только собирает/);
  }
  assert.match(packet(), /перепись[^.]*только CI/i);
});
test("T-2188 AC-3: после первого ревьюера пакет не правят", () => {
  assert.match(packet(), /После первой головы ревьюера пакет не правят/);
  const fix = agent("dev-executor").split("## Круг исправления")[1].split("\n## ")[0];
  assert.match(fix, /Пакет[^.]*не правишь/);
});
