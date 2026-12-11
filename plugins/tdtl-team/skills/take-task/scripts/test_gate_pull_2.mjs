// node --test plugins/tdtl-team/skills/take-task/scripts/test_gate_pull_2.mjs
// T-1205, блокер ревьюера круга 1: у двоичного файла и файла с `-diff` в диффе нет кусков `@@` — строка `index` единственное,
// что отличает одно содержимое от другого; её нельзя выбрасывать. В steps.md git diff — с --binary --no-textconv.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "./gate.mjs";

const tmp = mkdtempSync(join(tmpdir(), "t1205-pull2-"));
let n = 0;
const file = (text) => { const p = join(tmp, `f${n++}.txt`); writeFileSync(p, text); return p; };
const h = (c) => c.repeat(40);
const R = h("a"), M1 = h("b"), B1 = h("d");
const TEXT = (idx, at) => `diff --git a/src/a.ts b/src/a.ts\nindex ${idx} 100644\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -${at},2 +${at},2 @@\n x\n-a\n+b\n`;
const BIN = (idx) => `diff --git a/img.bin b/img.bin\nindex ${idx} 100644\nBinary files a/img.bin and b/img.bin differ\n`;
const PATCH = (idx, data) => `diff --git a/img.bin b/img.bin\nindex ${idx} 100644\nGIT binary patch\nliteral 3\n${data}\n\nliteral 3\nKcmZ?l0000000\n\n`;
const pull = (before, after) =>
  main(["pull", "--reviewed", R, "--commits", file(`${M1} ${R} ${B1}\n`), "--before", file(before), "--after", file(after)]);

test("T-1205 AC-6: двоичный файл (Binary files … differ) — другое содержимое после подтягивания — код 1", () => {
  const r = pull(TEXT("1111111..2222222", 10) + BIN("3333333..4444444"), TEXT("5555555..6666666", 20) + BIN("3333333..7777777"));
  assert.equal(r.code, 1, r.out);
});

test("T-1205 AC-6: GIT binary patch (--binary) с другим содержимым — код 1", () => {
  const r = pull(PATCH(`${h("1")}..${h("2")}`, "KcmZ?l0000001"), PATCH(`${h("1")}..${h("3")}`, "KcmZ?l0000002"));
  assert.equal(r.code, 1, r.out);
});

test("T-1205 AC-6: файл с -diff (все файлы двоичные) — подмена строки — код 1", () => {
  const before = "diff --git a/src/code.ts b/src/code.ts\nindex 1111111..2222222 100644\nBinary files a/src/code.ts and b/src/code.ts differ\n";
  assert.equal(pull(before, before.replace("2222222", "9999999")).code, 1);
});

test("T-1205 AC-6: двоичный файл база не трогала (тот же index), текстовый подрос — код 0", () => {
  const r = pull(TEXT("1111111..2222222", 10) + BIN("3333333..4444444"), TEXT("5555555..6666666", 20) + BIN("3333333..4444444"));
  assert.equal(r.code, 0, r.out);
});

test("T-1205 AC-6: steps.md п.7 — оба git diff подтягивания с --binary --no-textconv (флаги после диапазона: строка из tests.lock не меняется)", () => {
  const steps = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "steps.md"), "utf8");
  assert.match(steps, /git diff --no-color --no-ext-diff "\$B\.\.\.\$R" --binary --no-textconv/);
  assert.match(steps, /git diff --no-color --no-ext-diff "\$B\.\.\.HEAD" --binary --no-textconv/);
});
