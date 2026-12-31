// node --test plugins/tdtl-team/hooks/test_guard_wait.mjs
// T-2158 AC-1: роль не ждёт одной командой дольше 4 минут; остальным хук не мешает.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const run = (o) => spawnSync("node", [join(here, "guard-wait.mjs")], { input: typeof o === "string" ? o : JSON.stringify(o), encoding: "utf8" });
const bash = (agent_type, tool_input) => ({ tool_name: "Bash", ...(agent_type ? { agent_type } : {}), tool_input: { command: "sleep 590", ...tool_input } });

test("T-2158 AC-1: долгое ожидание роли — отказ с советом", () => {
  for (const r of ["spec-tests", "dev-executor", "dev-tester", "reviewer"]) for (const p of ["", "tdtl-team:"]) {
    const x = run(bash(p + r, { timeout: 600000 }));
    assert.equal(x.status, 2, p + r);
    assert.match(x.stderr, /run_in_background/);
  }
  assert.equal(run(bash("dev-executor", { timeout: 240001 })).status, 2);
});

test("T-2158 AC-1: 4 минуты, фон, без timeout, ведущая сессия, чужие агенты и сбой разбора — проходят", () => {
  for (const o of [bash("dev-executor", { timeout: 240000 }), bash("dev-executor", {}), bash("dev-executor", { timeout: 600000, run_in_background: true }),
    bash(null, { timeout: 600000 }), bash("general-purpose", { timeout: 600000 }), { tool_name: "Read", agent_type: "reviewer", tool_input: { timeout: 600000 } }, "{", "null"]) {
    assert.equal(run(o).status, 0, JSON.stringify(o));
  }
});

test("T-2158 AC-1: хук подключён к Bash", () => {
  const pre = JSON.parse(readFileSync(join(here, "hooks.json"), "utf8")).hooks.PreToolUse;
  assert.ok(pre.some((h) => new RegExp(`^(?:${h.matcher})$`).test("Bash") && h.hooks.some((x) => x.command.includes("guard-wait.mjs"))));
});
