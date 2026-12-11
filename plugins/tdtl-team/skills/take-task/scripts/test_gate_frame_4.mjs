// node --test plugins/tdtl-team/skills/take-task/scripts/test_gate_frame_4.mjs
// T-1201, решение Грю по мелочи ревьюера круга 3: список «можно позже» (заголовок прежнего ревьюера) тоже кончает рамки —
// иначе «править только …» из него расширит рамку.
import { test } from "node:test";
import assert from "node:assert/strict";
import { frames } from "./gate.mjs";

test("T-1201 AC-3: заголовок «Можно позже» (в любом виде) останавливает разбор рамок", () => {
  for (const h of ["## Можно позже", "### 2. Можно позже", "**Можно позже:**", "«можно позже»", "- можно позже"]) {
    assert.deepEqual(frames(`## Блокирует PR\n1. x; править только \`src/a.ts\`\n${h}\n- y; править только \`src/b.ts\`\n`), ["src/a.ts"], h);
  }
});

test("T-1201 AC-3: «мелочи» по-прежнему останавливает; «можно позже» внутри строки блокера — не заголовок", () => {
  assert.deepEqual(frames("1. x; править только `src/a.ts`\n**Мелочи**\n- y; править только `src/b.ts`\n"), ["src/a.ts"]);
  assert.deepEqual(frames("1. x — можно позже не откладывать; править только `src/a.ts`\n2. y; править только `src/c.ts`\n"), ["src/a.ts", "src/c.ts"]);
});
