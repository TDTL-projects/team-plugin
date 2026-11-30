// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_*.mjs
// T-0863: метка «автослияние» — только когда голова PR = проверенный и запушенный коммит, а CI на нём закончился зелёным.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gate, main, LIGHT_CI } from "./label-gate.mjs";

const HEAD = "ea6b1ac0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6";
const OLD = "167761d0aaaabbbbccccddddeeeeffff00001111";
const pr = (more = {}) => ({ state: "open", merged: false, draft: false, head: { sha: HEAD, ref: "claude/T-0853-goods" }, ...more });
const run = (id, name, status, conclusion, more = {}) => ({ id, name, status, conclusion, head_sha: HEAD, app: { slug: "github-actions" }, ...more });
const green = () => ({ total_count: 3, check_runs: [run(1, LIGHT_CI, "completed", "success"), run(2, "Изменения", "completed", "success"), run(3, "База", "completed", "skipped")] });

test("голова PR = проверенный и запушенный коммит, CI закончился зелёным — можно", () => {
  assert.equal(gate({ pr: pr(), checks: green(), sha: HEAD, local: HEAD }).ok, true);
  assert.equal(gate({ pr: pr(), checks: green(), sha: HEAD.slice(0, 7) }).ok, true, "короткий sha");
});

test("случай PR #204: CI на последнем коммите ещё идёт — нельзя, метку после конца CI", () => {
  const checks = { check_runs: [run(1, LIGHT_CI, "in_progress", null), run(2, "Изменения", "completed", "success")] };
  const r = gate({ pr: pr(), checks, sha: HEAD, local: HEAD });
  assert.equal(r.ok, false);
  assert.match(r.reason, /CI ещё идёт/);
  assert.equal(gate({ pr: pr(), checks: { check_runs: [run(1, LIGHT_CI, "queued", null)] }, sha: HEAD }).ok, false);
});

test("в ветке новый коммит после проверки (голова PR ≠ проверенный) — нельзя", () => {
  const r = gate({ pr: pr(), checks: green(), sha: OLD, local: HEAD });
  assert.equal(r.ok, false);
  assert.match(r.reason, /не проверенный коммит/);
});

test("последний коммит не запушен (HEAD worktree ≠ голова PR) — нельзя", () => {
  const r = gate({ pr: pr(), checks: green(), sha: HEAD, local: OLD });
  assert.equal(r.ok, false);
  assert.match(r.reason, /не запушен/);
});

test("красные проверки, нет лёгкого CI, проверки не той головы — нельзя", () => {
  assert.match(gate({ pr: pr(), checks: { check_runs: [run(1, LIGHT_CI, "completed", "failure")] }, sha: HEAD }).reason, /красные/);
  assert.match(gate({ pr: pr(), checks: { check_runs: [run(2, "Изменения", "completed", "success")] }, sha: HEAD }).reason, /нет зелёного лёгкого CI/);
  assert.match(gate({ pr: pr(), checks: { check_runs: [] }, sha: HEAD }).reason, /нет зелёного лёгкого CI/);
  assert.match(gate({ pr: pr(), checks: { check_runs: [run(1, LIGHT_CI, "completed", "success", { head_sha: OLD })] }, sha: HEAD }).reason, /не для головы PR/);
});

test("перезапуск: в счёт последняя проверка по имени; автослияние и чужие приложения не в счёт", () => {
  const checks = { check_runs: [run(1, LIGHT_CI, "completed", "failure"), run(5, LIGHT_CI, "completed", "success"),
    run(6, "Автослияние", "in_progress", null), run(7, "Автослияние — новый коммит", "completed", "failure"),
    { id: 8, name: "Vercel", status: "in_progress", conclusion: null, head_sha: HEAD, app: { slug: "vercel" } }] };
  assert.equal(gate({ pr: pr(), checks, sha: HEAD }).ok, true);
});

test("PR закрыт, слит, черновик, нет ответа — нельзя", () => {
  assert.equal(gate({ pr: pr({ state: "closed" }), checks: green(), sha: HEAD }).ok, false);
  assert.equal(gate({ pr: pr({ merged: true }), checks: green(), sha: HEAD }).ok, false);
  assert.equal(gate({ pr: pr({ draft: true }), checks: green(), sha: HEAD }).ok, false);
  assert.equal(gate({ pr: {}, checks: green(), sha: HEAD }).ok, false);
  assert.equal(gate({ pr: pr(), checks: {}, sha: HEAD }).ok, false);
});

test("main: коды 0, 1, 2; файлы только читает", () => {
  const files = { "pr.json": JSON.stringify(pr()), "ok.json": JSON.stringify(green()), "going.json": JSON.stringify({ check_runs: [run(1, LIGHT_CI, "in_progress", null)] }) };
  const read = (p) => { if (!(p in files)) throw new Error(`нет ${p}`); return files[p]; };
  const quiet = (fn) => { const l = console.log, e = console.error; console.log = () => {}; console.error = () => {}; try { return fn(); } finally { console.log = l; console.error = e; } };
  assert.equal(quiet(() => main(["--sha", HEAD, "--local", HEAD, "--pr", "pr.json", "--checks", "ok.json"], read)), 0);
  assert.equal(quiet(() => main(["--sha", HEAD, "--pr", "pr.json", "--checks", "going.json"], read)), 1);
  assert.equal(quiet(() => main(["--sha", HEAD, "--pr", "pr.json", "--checks", "missing.json"], read)), 1);
  assert.equal(quiet(() => main(["--pr", "pr.json"], read)), 2);
});
