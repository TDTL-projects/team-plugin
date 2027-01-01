// node --test plugins/tdtl-team/hooks/test_guard_wait_2.mjs
// T-2188 AC-1: роль не ждёт дважды подряд и больше трёх раз за час. Команды взяты из живого запуска T-1680.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const hook = join(dirname(fileURLToPath(import.meta.url)), "guard-wait.mjs");
const box = () => mkdtempSync(join(tmpdir(), "t2188-"));
const call = (dir, command, { agent = "a1", type = "tdtl-team:dev-executor", ...input } = {}) => spawnSync("node", [hook], {
  input: JSON.stringify({ tool_name: "Bash", ...(type ? { agent_type: type, agent_id: agent } : {}), tool_input: { command, ...input } }),
  encoding: "utf8", env: { ...process.env, TMPDIR: dir, TMP: dir, TEMP: dir },
});
const LOOP = 'for i in $(seq 23); do grep -q "== races" rest4.out && break; sleep 10; done; tail -5 rest4.out';
const WAITS = ["sleep 237; cat rest2.out", LOOP, "until [ -s out ]; do sleep 3; done", "sleep 4m", "tail -f run.log", "tail --pid=12 -f /dev/null", "gh run watch 12", "S=60; sleep $S; cat out"];

test("T-2188 AC-1: второе ожидание подряд — отказ с советом", () => {
  for (const w of WAITS) {
    const d = box();
    assert.equal(call(d, w, { timeout: 240000 }).status, 0, `первое: ${w}`);
    const x = call(d, LOOP, { timeout: 240000 });
    assert.equal(x.status, 2, `второе после: ${w}`);
    assert.match(x.stderr, /подряд/);
    assert.match(x.stderr, /ведущей сессии/);
    assert.equal(call(d, LOOP).status, 2, "третье подряд — тоже отказ");
  }
});

test("T-2188 AC-1: между ожиданиями — другая команда; за час не больше трёх", () => {
  const d = box();
  for (let i = 0; i < 3; i++) {
    assert.equal(call(d, LOOP).status, 0, `ожидание ${i + 1}`);
    assert.equal(call(d, "tail -5 out.txt").status, 0);
  }
  const x = call(d, LOOP);
  assert.equal(x.status, 2);
  assert.match(x.stderr, /за час/);
  assert.equal(call(d, "git status").status, 0, "работать дальше можно");
});

test("T-2188 AC-1: у каждого агента свой счёт", () => {
  const d = box();
  assert.equal(call(d, LOOP).status, 0);
  assert.equal(call(d, LOOP, { agent: "b2" }).status, 0);
});

test("T-2188 AC-1: не ожидание — сколько угодно раз", () => {
  const SCRIPT = "cat > rest.sh <<'E'\nfor i in 1 2 3; do sleep 60; done\nE\nchmod +x rest.sh";
  for (const c of ["sleep 2; cat out", "pnpm typecheck", "grep -n wait a.sql", "tail -5 out", "echo sleepy 300", SCRIPT]) {
    const d = box();
    for (let i = 0; i < 5; i++) assert.equal(call(d, c).status, 0, c);
  }
  const d = box();
  for (let i = 0; i < 5; i++) assert.equal(call(d, LOOP, { run_in_background: true }).status, 0, "в фоне");
});

test("T-2188 AC-1: после записи скрипта ожидание той же командой видно", () => {
  const d = box();
  const c = "cat > a.sh <<'E'\necho 1\nE\nsleep 120; cat out";
  assert.equal(call(d, c).status, 0);
  assert.equal(call(d, c).status, 2);
});

test("T-2188 AC-1: ведущей сессии, чужим агентам и при недоступной папке хук не мешает", () => {
  const d = box();
  for (let i = 0; i < 5; i++) {
    assert.equal(call(d, LOOP, { type: null }).status, 0);
    assert.equal(call(d, LOOP, { type: "general-purpose" }).status, 0);
  }
  const file = join(box(), "не-папка");
  writeFileSync(file, "");
  for (let i = 0; i < 3; i++) assert.equal(call(file, LOOP).status, 0);
});
