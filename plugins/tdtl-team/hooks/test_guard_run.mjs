// node --test plugins/tdtl-team/hooks/test_guard_run.mjs
// T-1418 (часть T-1206 п.3): хук guard-run — запись трекера в запуске Дедала только после dev_run start с run_key;
// метка «автослияние» на PR tradelab-app — только после label-gate в той же команде. Люди, другие ключи, ТД+XP — без изменений.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const hook = join(here, "guard-run.mjs");
const tmp = mkdtempSync(join(tmpdir(), "guard-run-"));
const repo = (name) => {
  const d = mkdtempSync(join(tmp, name + "-"));
  execFileSync("git", ["-C", d, "init", "-q"]);
  execFileSync("git", ["-C", d, "remote", "add", "origin", `https://github.com/TDTL-projects/${name}`]);
  return d;
};
const TL = repo("tradelab-app"), PM = repo("tl-pm-demo"), DS = repo("DocsSystem");

const D = "mcp__aaaa1111__", E = "mcp__bbbb2222__";   // D — ключ «Дедал», E — ключ человека
let n = 0;
// расшифровка: пары [вызов, ответ]
function transcript(pairs) {
  const f = join(tmp, `t${++n}.jsonl`);
  const lines = [];
  for (const [name, input, text, error = false] of pairs) {
    const id = `toolu_${++n}`;
    lines.push(JSON.stringify({ type: "assistant", message: { role: "assistant", content: [{ type: "tool_use", id, name, input }] } }));
    lines.push(JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: [{ type: "text", text }], is_error: error }] } }));
  }
  writeFileSync(f, lines.join("\n") + "\n");
  return f;
}
const run = (tool, input, { tr, cwd = tmp } = {}) =>
  spawnSync("node", [hook], { input: JSON.stringify({ tool_name: tool, tool_input: input, cwd, transcript_path: tr }), encoding: "utf8" });
const denied = (r) => r.status === 2;
const ok = (r) => r.status === 0;

const WHO_D = [D + "whoami", {}, "Вы — Дедал, участник. Открытых задач на вас: 3."];
const WHO_E = [E + "whoami", {}, "Вы — Ерлан, админ. Открытых задач на вас: 12."];
const START = [D + "dev_run", { action: "start", run_key: "queue20261218T1000", task_id: "T-0901" }, "Начало запуска отмечено: T-0901, ключ queue20261218T1000"];

test("AC-1: Дедал пишет в трекер до начала запуска — отказ с подсказкой про dev_run start", () => {
  const tr = transcript([WHO_D]);
  for (const t of ["add_worklog", "add_comment", "update_task", "set_seed", "set_finding_outcome", "op_step"]) {
    const r = run(D + t, { task_id: "T-0901", done: "Дедал: PR #5 открыт" }, { tr });
    assert.ok(denied(r), t);
    assert.match(r.stderr, /dev_run action: start с run_key/);
  }
});

test("AC-1: после dev_run start с run_key — записи проходят", () => {
  const tr = transcript([WHO_D, START]);
  assert.ok(ok(run(D + "add_worklog", { task_id: "T-0901", done: "Дедал: PR #5 открыт", kind: "ход" }, { tr })));
  assert.ok(ok(run(D + "add_comment", { task_id: "T-0901", text: "Астерион, сверь после слияния …" }, { tr })));
});

test("AC-1: start без run_key или с ошибкой — не начало; dev_run без run_key — отказ", () => {
  assert.ok(denied(run(D + "add_worklog", { task_id: "T-0901", done: "x" }, { tr: transcript([WHO_D, [D + "dev_run", { action: "start", task_id: "T-0901" }, "Нужен run_key"]]) })));
  assert.ok(denied(run(D + "add_worklog", { task_id: "T-0901", done: "x" }, { tr: transcript([WHO_D, [...START.slice(0, 2), "Ошибка: run_time", true]]) })));
  const tr = transcript([WHO_D]);
  const r = run(D + "dev_run", { action: "start", task_id: "T-0901" }, { tr });
  assert.ok(denied(r));
  assert.match(r.stderr, /run_key/);
  assert.ok(ok(run(D + "dev_run", { action: "start", run_key: "queue1", task_id: "T-0901" }, { tr })));
  assert.ok(denied(run(D + "dev_run", { action: "report", role: "сессия" }, { tr: transcript([WHO_D, START]) })), "строка расхода без run_key");
});

test("AC-1: до начала можно — чтение, «не беру», «отложено», остановка, вопрос, пауза, take_for_dev", () => {
  const tr = transcript([WHO_D]);
  for (const t of ["get_task", "task_pack", "find_tasks", "dev_status"]) assert.ok(ok(run(D + t, { task_id: "T-0901" }, { tr })), t);
  assert.ok(ok(run(D + "add_worklog", { task_id: "T-0901", done: "Дедал: не беру T-0901 — нет зоны", kind: "ход" }, { tr })));
  assert.ok(ok(run(D + "add_worklog", { task_id: "T-0901", done: "Дедал: отложено до следующего запуска — веду T-0902", kind: "ход" }, { tr })));
  assert.ok(ok(run(D + "add_worklog", { task_id: "T-0901", done: "Дедал: запуск закончен — остановка: жду ответ", kind: "остановка", waiting: "Ерлан — ответ" }, { tr })));
  assert.ok(ok(run(D + "add_worklog", { task_id: "T-0901", done: "Дедал: какой вариант?", kind: "вопрос" }, { tr })));
  assert.ok(ok(run(D + "dev_pause", { action: "status" }, { tr })));
  assert.ok(ok(run(D + "take_for_dev", { task_id: "T-0901" }, { tr })));
});

test("AC-1: вне запуска Дедала — без изменений: ключ человека, Астерион, сессия без whoami, сбой расшифровки", () => {
  const tr = transcript([WHO_D, WHO_E]);
  assert.ok(ok(run(E + "add_worklog", { task_id: "T-0901", done: "Ерлан: да" }, { tr })), "ключ человека в той же сессии");
  assert.ok(ok(run(D + "add_worklog", { task_id: "T-0901", done: "x" }, { tr: transcript([[D + "whoami", {}, "Вы — Астерион, участник. Открытых задач на вас: 0."]]) })));
  assert.ok(ok(run(D + "add_worklog", { task_id: "T-0901", done: "x" }, { tr: transcript([]) })), "whoami не звали");
  assert.ok(ok(run(D + "add_worklog", { task_id: "T-0901", done: "x" }, { tr: join(tmp, "нет.jsonl") })), "нет файла");
  assert.ok(ok(run(D + "add_worklog", { task_id: "T-0901", done: "x" })), "нет transcript_path");
  const bad = join(tmp, "bad.jsonl"); writeFileSync(bad, "{не json\n");
  assert.ok(ok(run(D + "add_worklog", { task_id: "T-0901", done: "x" }, { tr: bad })));
});

test("AC-4: линия ТД+XP — Паровоз и Мунин пишут без начала, как раньше", () => {
  for (const who of ["Паровоз", "Мунин", "Хугин"]) {
    const tr = transcript([[D + "whoami", {}, `Вы — ${who}, участник. Открытых задач на вас: 1.`]]);
    assert.ok(ok(run(D + "add_worklog", { task_id: "T-0950", done: `${who}: запуск начат` }, { tr })), who);
  }
});

const GATE = `N=5; R=abc; D=/tmp/dedal/pr5; A=repos/TDTL-projects/tradelab-app; node "$P/label-gate.mjs" --sha "$R" --local "$L" --pr "$D/pr.json" && [ "$(gh api $A/pulls/$N --jq .head.sha)" = "$H" ] && gh api -X POST $A/issues/$N/labels -f 'labels[]=автослияние'`;

test("AC-2: метка «автослияние» на PR tradelab-app без label-gate в той же команде — отказ", () => {
  for (const cmd of [
    "gh api -X POST repos/TDTL-projects/tradelab-app/issues/5/labels -f 'labels[]=автослияние'",
    "gh pr edit 5 --repo TDTL-projects/tradelab-app --add-label автослияние",
    `gh api -X POST repos/TDTL-projects/tradelab-app/issues/5/labels --input - <<< '{"labels": ["автослияние"]}'`,
    "gh api -X POST repos/TDTL-projects/tradelab-app/issues/5/labels -f 'labels[]=автослияние'; node label-gate.mjs --sha x",
  ]) {
    const r = run("Bash", { command: cmd });
    assert.ok(denied(r), cmd);
    assert.match(r.stderr, /label-gate\.mjs … &&/);
  }
  assert.ok(denied(run("Bash", { command: "gh api -X POST repos/x/issues/5/labels -f 'labels[]=автослияние'".replace("repos/x", "$A") }, { cwd: TL })), "папка tradelab-app, адрес переменной");
  assert.ok(denied(run("mcp__github__issue_write", { owner: "TDTL-projects", repo: "tradelab-app", issue_number: 5, labels: ["автослияние"] })));
});

test("AC-2: с label-gate перед меткой — можно; снятие метки, другие метки, tl-pm-demo, DocsSystem — без изменений", () => {
  assert.ok(ok(run("Bash", { command: GATE })));
  assert.ok(ok(run("Bash", { command: "gh api -X DELETE repos/TDTL-projects/tradelab-app/issues/5/labels/автослияние" })));
  assert.ok(ok(run("Bash", { command: "gh pr edit 5 --repo TDTL-projects/tradelab-app --remove-label автослияние" })));
  assert.ok(ok(run("Bash", { command: "gh api -X POST repos/TDTL-projects/tradelab-app/issues/5/labels -f 'labels[]=без версии'" })));
  assert.ok(ok(run("Bash", { command: "gh api -X POST repos/TDTL-projects/tl-pm-demo/issues/5/labels -f 'labels[]=автослияние'" })));
  assert.ok(ok(run("Bash", { command: "gh api -X POST $A/issues/5/labels -f 'labels[]=автослияние'" }, { cwd: PM })));
  assert.ok(ok(run("Bash", { command: "gh api -X POST $A/issues/5/labels -f 'labels[]=автослияние'" }, { cwd: DS })));
  assert.ok(ok(run("Bash", { command: "grep -rn автослияние skills/" })), "упоминание без постановки");
  assert.ok(ok(run("mcp__github__issue_write", { owner: "TDTL-projects", repo: "tl-pm-demo", issue_number: 5, labels: ["автослияние"] })));
});

test("AC-3: хук подключён в hooks.json на Bash и вызовы MCP, guard-tests на месте", async () => {
  const { readFileSync } = await import("node:fs");
  const cfg = JSON.parse(readFileSync(join(here, "hooks.json"), "utf8"));
  const pre = cfg.hooks.PreToolUse;
  assert.ok(pre.some((h) => h.matcher === "Edit|Write|MultiEdit" && h.hooks.some((x) => x.command.includes("guard-tests.mjs"))));
  const g = pre.find((h) => h.hooks.some((x) => x.command.includes("guard-run.mjs")));
  assert.ok(g, "нет guard-run");
  const re = new RegExp(`^(?:${g.matcher})$`);
  assert.ok(re.test("Bash") && re.test("mcp__aaaa1111__add_worklog") && !re.test("Edit"));
});
