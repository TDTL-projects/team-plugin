// node --test plugins/tdtl-team/hooks/test_guard_run_3.mjs
// T-1418 круг 2 ревьюера (замок tests-3.lock): правило о метке судит по значению флага метки в простой команде (разбор оболочки),
// а не по тексту вокруг; любой из нескольких флагов; поле до адреса; -R до подкоманды; разделители в кавычках — не разрыв;
// «&» (фон) между label-gate и меткой — разрыв; MCP repo полным именем.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const hook = join(dirname(fileURLToPath(import.meta.url)), "guard-run.mjs");
const run = (tool, input) => spawnSync("node", [hook], { input: JSON.stringify({ tool_name: tool, tool_input: input, cwd: tmpdir() }), encoding: "utf8" }).status;
const bash = (command) => run("Bash", { command });

test("круг 2: метка вторым флагом, поле до адреса, -R до подкоманды, разделители в кавычках — отказ", () => {
  for (const c of [
    "gh pr edit 5 -R TDTL-projects/tradelab-app --add-label 'без версии' --add-label автослияние",
    "gh pr create -R TDTL-projects/tradelab-app --label foo --label автослияние",
    "gh api -X POST -f 'labels[]=автослияние' repos/TDTL-projects/tradelab-app/issues/5/labels",
    "gh -R TDTL-projects/tradelab-app pr edit 5 --add-label автослияние",
    "gh pr --repo TDTL-projects/tradelab-app edit 5 --add-label автослияние",
    "gh pr create -R TDTL-projects/tradelab-app --title 'a; b' --label автослияние",
    "gh pr create -R TDTL-projects/tradelab-app --body 'x | y' -l автослияние",
    "gh pr create -R TDTL-projects/tradelab-app --body 'строка\nвторая' --label=автослияние",
  ]) assert.equal(bash(c), 2, c);
});

test("круг 2: «автослияние» в названии или теле, а метка другая — без изменений", () => {
  assert.equal(bash("gh pr create -R TDTL-projects/tradelab-app --title 'T-1 автослияние: правка' --label 'без версии'"), 0);
  assert.equal(bash("gh pr create -R TDTL-projects/tradelab-app --body 'ставь -l автослияние потом' --label 'без версии'"), 0);
  assert.equal(bash("gh api -X DELETE repos/TDTL-projects/tradelab-app/issues/5/labels/автослияние"), 0);
});

test("круг 2: фон «&» между label-gate и меткой — разрыв цепочки, отказ; цепочка && — можно", () => {
  const add = "gh api -X POST repos/TDTL-projects/tradelab-app/issues/5/labels -f 'labels[]=автослияние'";
  assert.equal(bash(`node label-gate.mjs --sha x & true && ${add}`), 2);
  assert.equal(bash(`node label-gate.mjs --sha x 2>&1 && ${add}`), 0, "2>&1 — не фон");
  assert.equal(bash(`node label-gate.mjs --sha 'a;b' && ${add}`), 0, "; в кавычках — не разрыв");
});

test("круг 2: MCP repo полным именем — тоже tradelab-app", () => {
  assert.equal(run("mcp__github__issue_write", { repo: "TDTL-projects/tradelab-app", issue_number: 5, labels: ["автослияние"] }), 2);
});
