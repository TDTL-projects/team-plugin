// node --test plugins/tdtl-team/skills/asterion/scripts/test_t2204_rashod.mjs
// T-2204 AC-1: Астерион в каждом вызове от Studio пишет свой расход. Спека — specs/T-2204/spec.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const S9 = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "9-studio-call.md"), "utf8");
const part = (t) => {
  const i = t.indexOf("**Расход запуска**");
  assert.ok(i >= 0, "нет абзаца о расходе");
  const j = t.indexOf("\n\n", i);
  return t.slice(i, j < 0 ? undefined : j);
};
const order = (t, ...marks) => marks.reduce((at, m) => {
  const i = t.indexOf(m, at);
  assert.ok(i >= 0, `нет «${m}» или стоит не на месте`);
  return i + m.length;
}, 0);
const start = (t) => order(part(t), "все виды вызова", "Сразу после `claim_op`", "`date -u`", "`dev_run` `action: start`", "`run_key`", "`task_id`", "`op_id` = `op`",
  "нет `task_id`", "без `op_id`", "`no_op_reason` «отказ по операции»");
const end = (t) => order(part(t), "на любом выходе после `claim_op`", "run-usage.mjs --since <начало>", "целиком", "`dev_run` `action: report`", "`role: сессия`", "`reason` «check»",
  "`session_id` — `$CLAUDE_CODE_REMOTE_SESSION_ID`", "нет `task_id` — без него", "`action: end`", "те же `run_key` и `task_id`");
const except = (t) => order(part(t), "После отказа по прежней попытке", "ничего не пишешь");
const soft = (t) => order(part(t), "Отказ `start`, `report` или `end`", "не держит", "не повторяешь");
const spoil = (rule, ...marks) => {
  rule(S9);
  for (const m of marks) assert.throws(() => rule(S9.replaceAll(m, "")), `проверка не видит пропажи «${m}»`);
};

test("T-2204 AC-1: начало — сразу после взятой попытки, с операцией; отказ по операции — без неё", () =>
  spoil(start, "Сразу после `claim_op`", "`op_id` = `op`", "`no_op_reason` «отказ по операции»"));
test("T-2204 AC-1: строка «сессия» — на любом выходе, с поводом check", () =>
  spoil(end, "на любом выходе после `claim_op`", "`reason` «check»", "`role: сессия`", "нет `task_id` — без него"));
test("T-2204 AC-1: после отказа по прежней попытке — ничего", () => spoil(except, "ничего не пишешь"));
test("T-2204 AC-1: сбой записи расхода проверку и вердикт не держит", () => spoil(soft, "не держит"));
test("T-2204 AC-1: абзац общий — после взятия попытки и до разделов по видам вызова", () => {
  const i = S9.indexOf("**Расход запуска**");
  assert.ok(S9.indexOf("**Взять попытку первым делом**") < i && i < S9.indexOf("\n### "));
});
