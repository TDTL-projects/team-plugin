// node --test plugins/tdtl-team/hooks/test_guard_wait_4.mjs
// T-2188, ревьюер, круг 2, блокер 1: ожидание видно с перенаправлениями, ключами оболочки и обёртками; команда в фоне через & — не ожидание.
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
const W = "cat > w.sh <<'E'\nsleep 200\nE\n";

test("T-2188 AC-1: записал и запустил, ключи, обёртки, условие цикла — ожидание", () => {
  for (const c of [
    ...["bash w.sh > out 2>&1", "bash w.sh > out 2>&1; tail -5 out", "bash w.sh 2>&1 | tail -5", "chmod +x w.sh && ./w.sh > out 2>&1",
      "bash w.sh &> out", "bash -e w.sh", "bash -x w.sh", "bash \"w.sh\"", "bash w.sh & wait", "bash ./w.sh", ". w.sh"].map((r) => W + r),
    "bash -euo pipefail <<'E'\nsleep 200\nE", "cat <<'E' | bash\nsleep 200\nE", "/bin/bash <<'E'\nsleep 200\nE", "echo 'sleep 200' | sh", "bash <<< 'sleep 200'",
    "timeout -k 5 230 sleep 200", "timeout --foreground 200 sleep 300", "while sleep 5; do grep -q ok out && break; done",
    "LC_ALL=C sleep 200", "env A=1 sleep 60", "command sleep 60", "exec sleep 60", "nice sleep 60", "nice -n 5 sleep 60", "/bin/sleep 60", "! sleep 60",
    "bash -o pipefail -c 'sleep 200'", "bash -euo pipefail -c 'sleep 200'", "/bin/bash -c 'sleep 200'", "bash -c $'sleep 200'", "case $x in a) sleep 60;; esac",
    "sleep \"60\"", "sleep infinity", "sleep 10 10 10", "sleep \\\n  60", "tail -fn5 out", "echo `sleep 60`", "gh pr checks 5 --watch",
    "if [ -f a ]; then sleep 60; fi", "f() { sleep 60; }; f", "pnpm start > log 2>&1 & sleep 30; curl x",
    "for i in 1 2; do bash -c 'sleep 9'; done",
  ]) {
    const d = box();
    assert.equal(call(d, c), 0, `первое: ${c}`);
    assert.equal(call(d, c), 2, `второе: ${c}`);
  }
});

test("T-2188 AC-1: запуск в фоне через & и слово sleep в данных — не ожидание", () => {
  for (const c of [
    "nohup bash -c 'until [ -s a ]; do sleep 5; done; pnpm test' > log 2>&1 &", `${W}nohup bash w.sh > log 2>&1 &`, `${W}bash w.sh > log 2>&1 & sleep 2; cat log`,
    "for i in 1 2; do sleep 50; done > log &", "(sleep 60; kill $P) & pnpm test", "sleep 60 &", "tail -f out > x &",
    "tail -5 $(ls -f)", "python3 - <<'E'\nimport time\ntime.sleep(60)\nE", "psql <<'E'\n-- sleep 60\nselect 1;\nE",
    "gh api x -f body='ждём: sleep 60; потом' 2>&1 | tail -3", "sed -i 's/sleep 60/sleep 5/' a.sh && bash -n a.sh", "echo it\\'s; echo \"sleep 60; done\"", "echo ${x#a}; echo $#; echo done",
  ]) {
    const d = box();
    for (let i = 0; i < 5; i++) assert.equal(call(d, c), 0, c);
  }
});

test("T-2188 AC-1: длинная или незакрытая команда разбирается быстро", () => {
  for (const c of ["echo 'a' ".repeat(20000), "tail a ".repeat(20000), "sleep 1; '" + "a".repeat(200000), "$(".repeat(20000) + "sleep 1", "<<E ".repeat(20000), "bash -c ".repeat(20000) + "sleep 1"]) {
    const t = Date.now();
    assert.equal(call(box(), c), 0);
    assert.ok(Date.now() - t < 3000, c.slice(0, 20));
  }
});
