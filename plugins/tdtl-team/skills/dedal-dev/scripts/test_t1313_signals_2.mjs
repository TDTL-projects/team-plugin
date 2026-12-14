// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1313_signals_2.mjs
// T-1313, PR 2 («да» Ерлана 12.12 09:03, п.1–2): effort у dev-checker; запись «Астерион: проблема среды: …» в навыке asterion.
// Спека — specs/T-1313/spec.md, раздел «PR 2: да Ерлана п.1–2»; замок — specs/T-1313/tests-2.lock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (...p) => readFileSync(join(plugin, ...p), "utf8");
const front = (s) => s.match(/^---\n([\s\S]*?)\n---\n/)?.[1] ?? "";

test("T-1313 AC-6: dev-checker — effort: high, модель opus на месте", () => {
  const f = front(read("agents", "dev-checker.md"));
  assert.match(f, /^effort: high$/m);
  assert.match(f, /^model: opus$/m);
});

test("T-1313 AC-7: asterion — «Астерион: проблема среды: …», вид «ход», ссылка на record-kinds.md; record-kinds называет Астериона", () => {
  const line = read("skills", "asterion", "SKILL.md").split("\n").find((l) => l.includes("«Астерион: проблема среды: …»"));
  assert.ok(line, "в asterion/SKILL.md нет записи «Астерион: проблема среды: …»");
  assert.match(line, /вид «ход»/);
  assert.match(line, /`record-kinds\.md`, «Проблема среды»/);
  const kinds = read("skills", "how-we-work", "record-kinds.md").split("\n").find((l) => l.includes("**Проблема среды**"));
  assert.ok(kinds, "нет пункта «Проблема среды»");
  assert.match(kinds, /\(T-1313; [^)]*Астерион\)/);
});
