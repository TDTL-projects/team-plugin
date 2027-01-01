// node --test plugins/tdtl-team/hooks/test_guard_wait_3.mjs
// T-2188, ревьюер, круг 1, блокер 1: ожидание узнаём по исполняемой команде, а не по слову sleep в тексте.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const hook = join(dirname(fileURLToPath(import.meta.url)), "guard-wait.mjs");
const box = () => mkdtempSync(join(tmpdir(), "t2188-"));
const call = (dir, command) => spawnSync("node", [hook], {
  input: JSON.stringify({ tool_name: "Bash", agent_type: "tdtl-team:dev-executor", agent_id: "a1", tool_input: { command } }),
  encoding: "utf8", env: { ...process.env, TMPDIR: dir, TMP: dir, TEMP: dir },
}).status;

test("T-2188 AC-1: sleep в тексте, в записи скрипта и короткая пауза рядом с циклом — не ожидание", () => {
  for (const c of [
    "for f in a b; do psql -f $f; done; sleep 1; cat out",
    "psql -c 'select 1 for update' & sleep 1; psql -c 'select 2'",
    "echo 'sleep 60' > x.sh", "printf 'sleep 60\\n' > x.sh",
    "cat > w.sh <<\\EOF\nsleep 200\nEOF", "cat > w.sh <<'END-X'\nsleep 200\nEND-X\nchmod +x w.sh",
    "tee w.sh <<'E' >/dev/null\nsleep 200\nE", "cat <<'E' > w.sh\nsleep 200\nE\nbash -n w.sh",
    "cat > w.sh <<'E'\nsleep 200\nE\nnohup bash w.sh > log 2>&1 &",
    "grep -rn 'sleep 60' scripts", "grep -rn \"sleep 60\" scripts | head",
    "git commit -m 'правка: for i in 1 2; do sleep 5; done'",
    "git commit -m \"$(cat <<'E'\nубран sleep 60\nE\n)\"", "ls # потом sleep 60",
  ]) {
    const d = box();
    for (let i = 0; i < 5; i++) assert.equal(call(d, c), 0, c);
  }
});

test("T-2188 AC-1: исполняемый текст со sleep — ожидание", () => {
  for (const c of [
    "bash <<'E'\nsleep 200\nE", "cat > w.sh <<'E'\nsleep 200\nE\nbash w.sh", "cat > w.sh <<'E'\nsleep 200\nE\nchmod +x w.sh && ./w.sh",
    "echo 'sleep 200' > w.sh; bash w.sh", "bash -c 'sleep 200'", "timeout 230 bash -c 'until [ -s out ]; do sleep 5; done'",
    "bash -lc \"sleep 200; cat out\"", "timeout 230 sleep 300", "true && sleep 100 && cat out", "( sleep 100 ); cat out",
    "while true\ndo\n  grep -q ok out && break\n  sleep 5\ndone", "sleep \"$S\"", "sleep $((60*3))",
    "for i in 1 2; do for j in 1 2; do echo $j; done; sleep 9; done", "X=$(sleep 60; cat out); echo \"$X\"",
  ]) {
    const d = box();
    assert.equal(call(d, c), 0, `первое: ${c}`);
    assert.equal(call(d, c), 2, `второе: ${c}`);
  }
});
