// node --test plugins/tdtl-team/hooks/test_guard_run_4.mjs
// T-1566 AC-7: op_take выдаёт задачу и операцию — без них начать запуск нечем, хук пускает его до dev_run start;
// остальные записи до начала — как раньше (прежние случаи — test_guard_run*.mjs, замки T-1418).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const hook = join(dirname(fileURLToPath(import.meta.url)), "guard-run.mjs");
const tmp = mkdtempSync(join(tmpdir(), "guard-run4-"));
const D = "mcp__aaaa1111__";
let n = 0;
// расшифровка: пары [вызов, вход, ответ, ошибка]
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
const run = (tool, input, tr) => spawnSync("node", [hook], { input: JSON.stringify({ tool_name: tool, tool_input: input, cwd: tmp, transcript_path: tr }), encoding: "utf8" }).status;

const WHO = [D + "whoami", {}, "Вы — Дедал, участник. Открытых задач на вас: 1."];
const TAKE = [D + "op_take", { role: "ФАБ.ведущий" }, "Взято O-0070 по T-0901 (разработка, попытка 1)"];
const start = (more) => [D + "dev_run", { action: "start", run_key: "queue20261223T1000", task_id: "T-0901", ...more }];
const REFUSED = [...start({ op_id: "O-0070" }), "Операция O-0070 закрыта (done) — запуск можно начать без операции: no_op_reason «отказ по операции»", true];
const STARTED = [...start({ no_op_reason: "отказ по операции" }), "Начало запуска отмечено: T-0901, ключ queue20261223T1000, без операции: отказ по операции"];
const NOTE = { task_id: "T-0901", done: "Дедал: начало с операцией отклонено — O-0070 закрыта", kind: "ход" };

test("T-1566 AC-7: op_take проходит до начала запуска; op_step, журнал и прочие записи до начала по-прежнему закрыты", () => {
  assert.equal(run(D + "op_take", { role: "ФАБ.ведущий", repo: "team-plugin" }, transcript([WHO])), 0, "op_take до dev_run start");
  const taken = transcript([WHO, TAKE]);   // выдача задачи — ещё не начало запуска
  for (const [t, input] of [["op_step", { id: "O-0070", action: "wait" }], ["add_worklog", NOTE], ["add_comment", { task_id: "T-0901", text: "x" }],
    ["update_task", { id: "T-0901" }], ["open_op", { task_id: "T-0901" }]]) assert.equal(run(D + t, input, taken), 2, t);
  // отказ начала — не начало: сначала повтор с причиной, потом запись об отказе
  assert.equal(run(D + "add_worklog", NOTE, transcript([WHO, TAKE, REFUSED])), 2, "запись после отказанного начала");
  assert.equal(run(...start({ no_op_reason: "отказ по операции" }), transcript([WHO, TAKE, REFUSED])), 0, "повтор начала с тем же run_key");
  assert.equal(run(D + "add_worklog", NOTE, transcript([WHO, TAKE, REFUSED, STARTED])), 0, "запись после удачного начала");
  // шапка хука называет op_take среди того, что можно до начала
  const src = readFileSync(hook, "utf8");
  assert.match(src.slice(0, src.indexOf("\nimport ")), /До начала можно[\s\S]*`op_take`/);
});
