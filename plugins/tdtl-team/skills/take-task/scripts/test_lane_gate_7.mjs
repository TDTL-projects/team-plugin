// node --test plugins/tdtl-team/skills/take-task/scripts/test_lane_gate_7.mjs
// T-1200, PR 2: прогон абзаца «Полоса» на своей ветке показал — тексты навыка dedal-dev (не только его scripts/) lane.mjs
// не считал правкой проверок, а стоп-список CLAUDE.md team-plugin считает: «Правки … навыка dedal-dev … — это правки проверок».
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main as lane } from "./lane.mjs";

const tmp = mkdtempSync(join(tmpdir(), "t1200-r7-"));
let n = 0;
const file = (t) => { const p = join(tmp, `f${n++}.txt`); writeFileSync(p, t); return p; };
const root = () => { const r = mkdtempSync(join(tmp, "root-")); mkdirSync(join(r, ".git")); return r; };
const TP = (changed) => lane(["--repo", "team-plugin", "--complexity", "простая", "--changed", file(changed), "--risky", file(""), "--root", root()]);

test("T-1200 AC-7: тексты навыка dedal-dev — правка проверок, полоса 2", () => {
  for (const p of ["plugins/tdtl-team/skills/dedal-dev/task.md", "plugins/tdtl-team/skills/dedal-dev/SKILL.md", "plugins/tdtl-team/skills/dedal-dev/fast.md"]) {
    for (const st of ["M", "A"]) {
      const r = TP(`${st}\t${p}\n`);
      assert.equal(r.code, 0, r.out);
      assert.equal(r.out.split("\n")[0], "полоса 2", `${st} ${p}: ${r.out}`);
      assert.match(r.out, /dedal-dev[^\n]*правка проверок, проверяющий линии/);
    }
  }
  assert.equal(TP("M\tplugins/tdtl-team/skills/dedal/SKILL.md\n").out.split("\n")[0], "полоса 1", "навык dedal (техлид) — не dedal-dev");
});
