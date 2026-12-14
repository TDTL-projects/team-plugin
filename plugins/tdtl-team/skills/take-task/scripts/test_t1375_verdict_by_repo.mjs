// node --test plugins/tdtl-team/skills/take-task/scripts/test_t1375_verdict_by_repo.mjs
// T-1375: в take-task вердикт по PR — по репозиторию PR («Метки в журнале», #120): «вердикт Мунина» — только для PR в DocsSystem (спека specs/T-1375/spec.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dir, f), "utf8");
const FILES = ["SKILL.md", "steps.md", "stop.md", "schedule.md"];

test("T-1375 AC-1: «вердикт Мунина» (кроме зерна) — только рядом с DocsSystem и ссылкой на «Метки в журнале»", () => {
  const bad = [];
  for (const f of FILES) {
    for (const line of read(f).split("\n")) {
      for (const m of line.matchAll(/вердикт Мунина(?! по зерну)/g)) {
        const near = line.slice(Math.max(0, m.index - 120), m.index + 120);
        if (!near.includes("DocsSystem") || !line.includes("«Метки в журнале»")) bad.push(`${f}: …${line.slice(Math.max(0, m.index - 60), m.index + 40)}…`);
      }
    }
  }
  assert.deepEqual(bad, [], "требование «вердикт Мунина» по PR вне DocsSystem");
});

test("T-1375 AC-2: причины остановки ТД+XP в stop.md называют «вердикт Астериона по PR #N»", () => {
  const line = read("stop.md").split("\n").find((l) => l.trim().startsWith("- ТД+XP:"));
  assert.ok(line, "нет строки причин ТД+XP");
  assert.ok(line.includes("«вердикт Астериона по PR #N»"), line);
  assert.ok(line.includes("«Метки в журнале»"), line);
});

test("T-1375 AC-3: вердикт Мунина по зерну и по PR в DocsSystem на месте", () => {
  for (const f of ["steps.md", "stop.md"]) {
    assert.ok(read(f).includes("«вердикт Мунина по PR #N»"), `${f}: «вердикт Мунина по PR #N»`);
    assert.ok(read(f).includes("«вердикт Мунина по зерну»"), `${f}: «вердикт Мунина по зерну»`);
  }
});
