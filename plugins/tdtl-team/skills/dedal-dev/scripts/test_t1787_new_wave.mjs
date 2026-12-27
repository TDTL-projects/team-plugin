// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1787_new_wave.mjs
// T-1787, после ревьюера: команда свежести до первой задачи волны, кого и чем ждать у PR подтягивания, полный прогон Орды на старой ветке.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(here, f), "utf8");

test("ветки волны ещё нет — команда называет ранние волны, а не сбой", () => {
  const code = read("refs/next-wave.md").match(/```bash\n([\s\S]*?)```/)[1].replace("N=13; R=tradelab-app;", "N=4; R=x;");
  const d = mkdtempSync(join(tmpdir(), "wave-")), up = join(d, "up"), cl = join(d, "cl");
  const git = (...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.kz", ...a], { cwd: up, encoding: "utf8" }).trim();
  try {
    execFileSync("git", ["init", "-q", "-b", "main", up]); git("commit", "-q", "--allow-empty", "-m", "a");
    for (const w of ["wave/2", "wave/3", "wave/5"]) { git("checkout", "-qb", w, "main"); git("commit", "-q", "--allow-empty", "-m", w); }
    execFileSync("git", ["clone", "-q", `file://${up}`, cl]);
    writeFileSync(join(d, "gh"), "#!/bin/bash\nexit 0\n"); chmodSync(join(d, "gh"), 0o755);
    const run = () => execFileSync("bash", ["-c", code], { cwd: cl, encoding: "utf8", env: { ...process.env, PATH: `${d}:${process.env.PATH}` }, stdio: ["ignore", "pipe", "ignore"] }).trim().split("\n");
    assert.deepEqual(run(), ["wave/2 — ранняя, wave/4 ещё нет", "wave/3 — ранняя, wave/4 ещё нет", "конец"]);
    git("branch", "-D", "wave/3");
    assert.deepEqual(run(), ["wave/2 — ранняя, wave/4 ещё нет", "конец"], "удалённая ветка ранней не считается");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("PR подтягивания: с номером узла — в wave_close, без номера — перед задачей, и тогда Studio его не ждёт", () => {
  const s = read("refs/next-wave.md"), l = (w) => s.split("\n").find((x) => x.includes(w)) ?? "";
  assert.match(l("**Перед задачей**"), /без номеров[^\n]*кодом «срок»[^\n]*«PR <номер>: слияние» не пишешь/);
  assert.match(l("**В деле `wave_close`**"), /«T-<узел> Волна N: подтянуть wave\/<K>»/);
});

test("полный прогон Орды: сначала main в волну, «unrelated histories» — не красный", () => {
  assert.match(read("refs/orda-full.md"), /unrelated histories[^\n]*не «красный»: подтяни `main`/);
});
