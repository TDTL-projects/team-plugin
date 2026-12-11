// node --test plugins/tdtl-team/skills/take-task/scripts/test_gate_frame_2.mjs
// T-1201, ревьюер круг 1 (мелочи, взяты в работу): рамки — только из блокеров и только пути до « — »; регистр, `:строка`;
// спека своей задачи — не «свободна»; несколько задач круга (цепочка волны).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main, frames } from "./gate.mjs";

const tmp = mkdtempSync(join(tmpdir(), "t1201-frame2-"));
let n = 0;
const file = (text) => { const p = join(tmp, `f${n++}.txt`); writeFileSync(p, text); return p; };
const run = (changed, review, tasks = ["T-9000"]) =>
  main(["frame", ...tasks.flatMap((t) => ["--task", t]), "--changed", file(changed), "--review", file(review)]);

test("T-1201 AC-3: рамки — только из блокеров; строки после «мелочи» не рамка", () => {
  const r = "## Блокирует PR\n1. x; править только `src/a.ts`\n\n## Мелочи\n- пример: «править только `src/b.ts`»\n";
  assert.deepEqual(frames(r), ["src/a.ts"]);
});

test("T-1201 AC-3: рамка кончается на « — » и «;»: пути из пояснения после неё — не рамка", () => {
  assert.deepEqual(frames("1. y; править только `src/a.ts` — урок: тест `e2e/flow.spec.ts` не ловил\n"), ["src/a.ts"]);
  assert.deepEqual(frames("1. y; править только `src/a.ts`, `src/b.ts`; урок `e2e/c.ts`\n"), ["src/a.ts", "src/b.ts"]);
});

test("T-1201 AC-3: «Править только» с большой буквы и `путь:строка` — рамка распознаётся", () => {
  assert.deepEqual(frames("Править только src/a.ts:12, `src/b.ts:3-9`.\n"), ["src/a.ts", "src/b.ts"]);
});

test("T-1201 AC-3: своя спека не свободна — в счёте, если блокер её не назвал", () => {
  const r = run("M\tspecs/T-9000/spec.md\nM\tsrc/a.ts\n", "1. x; править только `src/a.ts`\n");
  assert.equal(r.code, 1);
  assert.match(r.out, /вне рамки: specs\/T-9000\/spec\.md/);
  assert.equal(run("M\tspecs/T-9000/spec.md\n", "1. x; править только `specs/T-9000/spec.md`\n").code, 0);
});

test("T-1201 AC-3: несколько задач круга — уроки и новые замки каждой не в счёт", () => {
  const ch = "M\tsrc/a.ts\nA\tspecs/T-9001/lessons.md\nA\tspecs/T-9002/lessons.md\nA\tspecs/T-9002/tests-2.lock\n";
  assert.equal(run(ch, "1. x; править только `src/a.ts`\n", ["T-9001", "T-9002"]).code, 0);
  assert.equal(run(ch, "1. x; править только `src/a.ts`\n", ["T-9001"]).code, 1);
});
