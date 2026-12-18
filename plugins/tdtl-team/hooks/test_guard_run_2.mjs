// node --test plugins/tdtl-team/hooks/test_guard_run_2.mjs
// T-1418 круг 1 ревьюера (замок tests-2.lock): правило 2 видит постановку метки при создании PR и списком через запятую;
// label-gate засчитывается, только если его ненулевой код останавливает постановку («&&» без «||», «;», «|» между ними);
// команда из dedal-dev/merge.md дословно проходит; цитата в комментарии — не постановка; dev_run totals — чтение; чтение коннектора не трогается.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const hook = join(dirname(fileURLToPath(import.meta.url)), "guard-run.mjs");
const tmp = mkdtempSync(join(tmpdir(), "guard-run2-"));
const run = (tool, input, tr) => spawnSync("node", [hook], { input: JSON.stringify({ tool_name: tool, tool_input: input, cwd: tmp, transcript_path: tr }), encoding: "utf8" });
const bash = (command) => run("Bash", { command }).status;

const MERGE_MD = "N=<номер>; R=<sha>; W=<worktree>; D=${TMPDIR:-/tmp}/dedal/pr$N; mkdir -p \"$D\"; A=repos/TDTL-projects/tradelab-app; L=$(git -C \"$W\" rev-parse HEAD); gh api $A/pulls/$N > \"$D/pr.json\"; H=$(node -p \"require('$D/pr.json').head.sha\"); gh api $A/commits/$H > \"$D/head.json\"; B=$(node -p \"require('$D/pr.json').base.sha\"); git -C \"$W\" fetch -q origin \"$B\" \"$R\" 2>/dev/null || git -C \"$W\" fetch -q origin main; T=$(git -C \"$W\" merge-tree --write-tree \"$R\" \"$B\" 2>/dev/null) && T=${T%%$'\\n'*} || T=; gh api \"$A/commits/$H/check-runs?per_page=100\" > \"$D/checks.json\"; node ${CLAUDE_PLUGIN_ROOT}/skills/dedal-dev/scripts/label-gate.mjs --sha \"$R\" --local \"$L\" --pr \"$D/pr.json\" --checks \"$D/checks.json\" --head-commit \"$D/head.json\" --merge-tree \"$T\" && [ \"$(gh api $A/pulls/$N --jq .head.sha)\" = \"$H\" ] && gh api -X POST $A/issues/$N/labels -f 'labels[]=автослияние'";

test("круг 1: постановка при создании PR (--label, -l) и списком через запятую — без label-gate отказ", () => {
  for (const c of [
    "gh pr create -R TDTL-projects/tradelab-app -l автослияние",
    "gh pr create --repo TDTL-projects/tradelab-app --label автослияние --fill",
    'gh pr edit 5 --repo TDTL-projects/tradelab-app --add-label "без версии,автослияние"',
    "gh issue edit 5 --repo TDTL-projects/tradelab-app --add-label=автослияние",
  ]) assert.equal(bash(c), 2, c);
});

test("круг 1: label-gate, чей код не останавливает метку («|| true &&», «; true &&», «|»), не засчитывается", () => {
  const add = "gh api -X POST repos/TDTL-projects/tradelab-app/issues/5/labels -f 'labels[]=автослияние'";
  for (const c of [`node label-gate.mjs --sha x || true && ${add}`, `node label-gate.mjs --sha x; true && ${add}`,
    `node label-gate.mjs --sha x | cat && ${add}`, `node label-gate.mjs --sha x\n${add}`.replace("\\n", "\n")]) assert.equal(bash(c), 2, c);
  assert.equal(bash(`node label-gate.mjs --sha x && ${add}`), 0);
  assert.equal(bash(`node label-gate.mjs --sha x && [ "$(gh api x --jq .head.sha)" = "$H" ] && ${add}`), 0);
});

test("круг 1: команда метки из dedal-dev/merge.md дословно — проходит", () => {
  assert.equal(bash(MERGE_MD), 0);
});

test("круг 1: цитата метки в комментарии — не постановка; снятие — без изменений", () => {
  assert.equal(bash("gh api repos/TDTL-projects/tradelab-app/issues/5/comments -f body='метку ставит labels[]=автослияние после проверки'"), 0);
  assert.equal(bash("gh pr edit 5 --repo TDTL-projects/tradelab-app --remove-label автослияние"), 0);
});

test("круг 1: MCP с repo tl-pm-demo и упоминанием tradelab-app — без изменений; repo tradelab-app — отказ", () => {
  assert.equal(run("mcp__github__issue_write", { owner: "TDTL-projects", repo: "tl-pm-demo", issue_number: 5, labels: ["автослияние"], body: "как в tradelab-app" }).status, 0);
  assert.equal(run("mcp__github__issue_write", { owner: "TDTL-projects", repo: "tradelab-app", issue_number: 5, labels: ["автослияние"] }).status, 2);
});

test("круг 1: Дедал до начала — dev_run totals/unpriced (чтение расхода) и чтение коннектора (op_drift) проходят", () => {
  const f = join(tmp, "t.jsonl");
  writeFileSync(f, [
    JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id: "u1", name: "mcp__aa__whoami", input: {} }] } }),
    JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "u1", content: "Вы — Дедал, участник. Открытых задач на вас: 1." }] } }),
  ].join("\n") + "\n");
  assert.equal(run("mcp__aa__dev_run", { action: "totals", task_id: "T-0901" }, f).status, 0);
  assert.equal(run("mcp__aa__dev_run", { action: "unpriced" }, f).status, 0);
  assert.equal(run("mcp__aa__op_drift", {}, f).status, 0);
  assert.equal(run("mcp__aa__add_worklog", { task_id: "T-0901", done: "x" }, f).status, 2, "запись по-прежнему — после начала");
});
