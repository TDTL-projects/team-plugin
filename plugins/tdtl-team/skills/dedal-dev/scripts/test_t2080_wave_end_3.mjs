// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t2080_wave_end_3.mjs
// T-2080, вердикт O-1423: инструмент Bash исполняет блок как `eval '…' && …`, а там set -e не действует —
// отказ должен держаться на явном выходе. Блок поиска из refs/orda-full.md здесь исполняется так же, с заглушкой gh.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, chmodSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const H = "fe059f73defe687c667ad2fe1626191fa6bd5654";

const searchBlock = () => {
  const s = readFileSync(join(here, "..", "refs", "orda-full.md"), "utf8");
  const own = [...s.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]).filter((b) => b.startsWith("B=wave/<N>;"));
  assert.equal(own.length, 1, "refs/orda-full.md: нет блока поиска");
  return own[0].replace("B=wave/<N>;", "B=wave/7;");
};

const run = (id, hour, { conclusion = "success", database = "success", by = "golem-tdtl" } = {}) => ({
  run: { id, status: "completed", conclusion, head_sha: H, event: "workflow_dispatch", created_at: `2026-12-29T${hour}:00:00Z`, actor: { login: by } },
  jobs: [
    { name: "Линт, типы, юнит-тесты, сторож данных", conclusion: "success", steps: [{ name: "База слияния: main" }] },
    { name: "База: pgTAP и типы", conclusion: database, steps: [] },
  ],
});

/** Исполняет блок как инструмент Bash. fail: "branches", "runs" или "jobs:<id>" — этот вызов gh отказывает (тело ошибки — в stdout). */
function search(runs, fail = "") {
  const code = searchBlock();
  const d = mkdtempSync(join(tmpdir(), "t2080-e-"));
  try {
    writeFileSync(join(d, "data.json"), JSON.stringify({ head: H, runs, fail }));
    writeFileSync(join(d, "gh"), `#!/usr/bin/env node
const fs = require("fs"), cp = require("child_process");
const { head, runs, fail } = JSON.parse(fs.readFileSync(${JSON.stringify(join(d, "data.json"))}, "utf8"));
const a = process.argv.slice(2), jq = a[a.indexOf("--jq") + 1], path = a[1];
const what = path.includes("/branches/") ? "branches" : path.includes("/workflows/ci.yml/runs") ? "runs" : "jobs:" + path.match(/runs\\/([^/]*)\\/jobs/)?.[1];
fs.appendFileSync(${JSON.stringify(join(d, "log"))}, what + "\\n");
if (what === fail) { process.stdout.write('{"message":"Server Error","status":"502"}\\n'); process.stderr.write("gh: HTTP 502\\n"); process.exit(1); }
const body = what === "branches" ? { commit: { sha: head } }
  : what === "runs" ? { workflow_runs: runs.map((r) => r.run) }
  : { jobs: runs.find((r) => "jobs:" + r.run.id === what)?.jobs ?? [] };
const out = cp.spawnSync("jq", ["-r", "-c", jq], { input: JSON.stringify(body), encoding: "utf8" });
process.stdout.write(out.stdout); process.stderr.write(out.stderr); process.exit(out.status);
`);
    chmodSync(join(d, "gh"), 0o755);
    const r = spawnSync("bash", ["-c", 'eval "$CODE" && true'], { cwd: d, encoding: "utf8", timeout: 30000, env: { ...process.env, CODE: code, PATH: `${d}:${process.env.PATH}` } });
    const calls = existsSync(join(d, "log")) ? readFileSync(join(d, "log"), "utf8").split("\n").filter(Boolean) : [];
    return { out: r.stdout.trim().split("\n"), calls, stderr: r.stderr };
  } finally { rmSync(d, { recursive: true, force: true }); }
}

const refused = (r, why) => {
  const note = `${why}: ${r.out.join(" | ")}${r.stderr ? ` (stderr: ${r.stderr.slice(0, 300)})` : ""}`;
  assert.equal(r.out.at(-1), "не засчитан", note);
  for (const l of r.out) assert.doesNotMatch(l, /^засчитан /, note);
};

test("T-2080 AC-5: eval: красный прогон новее зелёного — не засчитан", () => {
  for (const conclusion of ["failure", "timed_out"]) refused(search([run(12, "19", { conclusion }), run(11, "09")]), `новее — ${conclusion}`);
});

test("T-2080 AC-5: eval: «База: pgTAP и типы» пропущена — не засчитан", () => {
  refused(search([run(11, "09", { database: "skipped" })]), "единственный прогон без базы");
  refused(search([run(12, "19", { database: "skipped" }), run(11, "09")]), "новее — без базы, прежний полный не берётся");
});

for (const [fail, what] of [["branches", "голове волны"], ["runs", "списке запусков"], ["jobs:12", "задачах прогона"]]) {
  test(`T-2080 AC-5: eval: gh отказал на ${what} — не засчитан и дальше не читает`, () => {
    for (const runs of [[run(12, "19")], [run(12, "19"), run(11, "09")], [run(12, "19", { conclusion: "failure" }), run(11, "09")]]) {
      const r = search(runs, fail);
      refused(r, `отказ ${fail}, прогонов ${runs.length}`);
      assert.equal(r.calls.at(-1), fail, `после отказа команда читает дальше: ${r.calls.join(", ")}`);
    }
  });
}

test("T-2080 AC-5: eval: зелёный полный и ночной прогоны — засчитан", () => {
  assert.deepEqual(search([run(11, "09")]).out, [`засчитан 11 ${H}`]);
  assert.deepEqual(search([run(12, "19", { by: "github-actions[bot]" }), run(11, "09")]).out, [`засчитан ночной 12 ${H}`]);
});
