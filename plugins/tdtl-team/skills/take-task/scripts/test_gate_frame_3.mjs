// node --test plugins/tdtl-team/skills/take-task/scripts/test_gate_frame_3.mjs
// T-1201, ревьюер круг 2: спека своей задачи свободна только в круге, где добавлен новый замок (путь «тест, который назвал ревьюер»,
// «Проверки» было → стало); прежний замок не свободен; нумерованный заголовок «мелочи»; return.md — до первого круга ревьюера.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { main, frames } from "./gate.mjs";

const tmp = mkdtempSync(join(tmpdir(), "t1201-frame3-"));
let n = 0;
const file = (text) => { const p = join(tmp, `f${n++}.txt`); writeFileSync(p, text); return p; };
const run = (changed, review = "1. x; править только `src/a.ts`\n") =>
  main(["frame", "--task", "T-9000", "--changed", file(changed), "--review", file(review)]);

test("T-1201 AC-3: спека своей задачи свободна, только когда круг добавил новый замок", () => {
  assert.equal(run("M\tsrc/a.ts\nA\tspecs/T-9000/tests-3.lock\nM\tspecs/T-9000/spec.md\n").code, 0);
  const r = run("M\tsrc/a.ts\nM\tspecs/T-9000/spec.md\n");
  assert.equal(r.code, 1);
  assert.match(r.out, /вне рамки: specs\/T-9000\/spec\.md/);
});

test("T-1201 AC-3: правка или удаление прежнего замка — в счёте", () => {
  for (const s of ["M", "D"]) {
    const r = run(`M\tsrc/a.ts\n${s}\tspecs/T-9000/tests-2.lock\n`);
    assert.equal(r.code, 1, s);
    assert.match(r.out, /вне рамки: specs\/T-9000\/tests-2\.lock/);
  }
});

test("T-1201 AC-3: нумерованный заголовок «### 2. Мелочи» останавливает разбор рамок", () => {
  assert.deepEqual(frames("1. x; править только `src/a.ts`\n### 2. Мелочи\n- y: править только `src/b.ts`\n"), ["src/a.ts"]);
});

test("T-1201 AC-5: return.md — строка таблицы ядра про вызов ревьюера (до первого круга), не только про возврат", () => {
  const core = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dedal-dev", "SKILL.md"), "utf8");
  const row = core.split("\n").find((l) => l.startsWith("|") && l.includes("`return.md`"));
  assert.match(row, /зовёшь ревьюера/);
});
