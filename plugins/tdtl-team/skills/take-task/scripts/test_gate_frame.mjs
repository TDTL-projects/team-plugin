// node --test plugins/tdtl-team/skills/take-task/scripts/test_gate_frame.mjs
// T-1201 п.3: gate.mjs frame — дифф второго круга ревьюера не выходит за рамки блокеров прошлого круга (по именам файлов).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "./gate.mjs";

const tmp = mkdtempSync(join(tmpdir(), "t1201-frame-"));
let n = 0;
const file = (text) => { const p = join(tmp, `f${n++}.txt`); writeFileSync(p, text); return p; };
const REVIEW = [
  "Блокирует PR",
  "1. `src/lib/a.ts:12` — ошибка глотается молча; ожидали throw — получили return null; править только `src/lib/a.ts`, `src/lib/a.test.ts`",
  "2. `e2e/x.spec.ts:40` — считает по всей таблице; править только `e2e/x.spec.ts` и `specs/T-9000/tests-2.lock`",
  "3. `docs/guide/` — неверные ссылки; править только docs/guide/",
  "правки проверок: e2e/x.spec.ts — нужен вердикт проверяющего линии",
  "мелочи",
  "- `src/lib/b.ts:3` — лишний импорт",
].join("\n");
const frame = (changed, review = REVIEW, task = "T-9000") =>
  main(["frame", "--task", task, "--changed", file(changed), "--review", file(review)]);

test("T-1201 AC-3: файлы в рамках блокеров — код 0", () => {
  const r = frame("M\tsrc/lib/a.ts\nM\tsrc/lib/a.test.ts\nM\te2e/x.spec.ts\n");
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /рамка: ок/);
});

test("T-1201 AC-3: файл вне рамок — код 1, назван; мелочь не рамка", () => {
  const r = frame("M\tsrc/lib/a.ts\nM\tsrc/lib/b.ts\nA\tsrc/lib/c.ts\n");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /вне рамки: src\/lib\/b\.ts, src\/lib\/c\.ts/);
  assert.doesNotMatch(r.out, /вне рамки:[^\n]*src\/lib\/a\.ts/);
});

test("T-1201 AC-3: новый замок и уроки своей задачи и specs/LESSONS.md не в счёт; чужая папка specs — в счёт", () => {
  assert.equal(frame("A\tspecs/T-9000/tests-2.lock\nM\tspecs/T-9000/lessons.md\nM\tspecs/LESSONS.md\nM\tsrc/lib/a.ts\n").code, 0);
  const r = frame("M\tspecs/T-8000/spec.md\n");
  assert.equal(r.code, 1);
  assert.match(r.out, /вне рамки: specs\/T-8000\/spec\.md/);
});

test("T-1201 AC-3: папка в рамке пускает файлы внутри, но не соседнюю с тем же началом имени", () => {
  assert.equal(frame("M\tdocs/guide/a.md\nA\tdocs/guide/x/b.md\n").code, 0);
  assert.equal(frame("M\tdocs/guide-old/a.md\n").code, 1);
});

test("T-1201 AC-3: голое имя файла — не рамка (пути от корня); переименование — оба пути в счёте", () => {
  const r = frame("M\tsrc/other/a.test.ts\n", "Блокирует PR\n1. x — y; править только a.test.ts, `src/lib/a.ts`\n");
  assert.equal(r.code, 1);
  // вход без --no-renames: оба пути переименования проверяются
  const ren = frame("R100\tsrc/lib/a.ts\tsrc/lib/z.ts\n");
  assert.equal(ren.code, 1);
  assert.match(ren.out, /src\/lib\/z\.ts/);
});

test("T-1201 AC-3: нет рамок в итоге прошлого круга или пустой дифф — код 2 (круг целиком)", () => {
  const none = frame("M\tsrc/lib/a.ts\n", "Блокирует PR\n1. `src/lib/a.ts:1` — что-то не так\n");
  assert.equal(none.code, 2);
  assert.match(none.out, /круг целиком/);
  const empty = frame("\n");
  assert.equal(empty.code, 2);
  assert.match(empty.out, /круг целиком/);
  assert.equal(main(["frame", "--task", "T-9000", "--changed", file("M\ta\n")]).code, 2, "нет --review");
  assert.equal(main(["frame", "--changed", file("M\ta\n"), "--review", file(REVIEW)]).code, 2, "нет --task");
});

test("T-1201 AC-3: CRLF в итоге и в диффе, кавычки git и ./ — как без них", () => {
  const r = frame("M\t./src/lib/a.ts\r\nM\t\"src/lib/a.test.ts\"\r\n", REVIEW.replace(/\n/g, "\r\n"));
  assert.equal(r.code, 0, r.out);
});
