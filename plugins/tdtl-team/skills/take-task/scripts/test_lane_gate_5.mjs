// node --test plugins/tdtl-team/skills/take-task/scripts/test_lane_gate_5.mjs
// T-1200, слияние main после T-1207: CI запускает тесты из plugins/tdtl-team. Без --root замки ищутся в корне репозитория
// (ближайшая папка вверх с .git), а не в текущей папке: из подпапки скрипт не должен терять свои и чужие замки.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main as lane } from "./lane.mjs";
import { main as gate } from "./gate.mjs";

const tmp = mkdtempSync(join(tmpdir(), "t1200-r5-"));
let n = 0;
const file = (text) => { const p = join(tmp, `f${n++}.txt`); writeFileSync(p, text); return p; };
const first = (r) => r.out.split("\n")[0];
const FOREIGN = "docs/locked.md";
const repo = () => {
  const r = mkdtempSync(join(tmp, "repo-"));
  mkdirSync(join(r, ".git"));
  for (const t of ["T-0001", "T-0002"]) mkdirSync(join(r, "specs", t), { recursive: true });
  writeFileSync(join(r, "specs/T-0001/tests.lock"), "docs/mine.md\n");
  writeFileSync(join(r, "specs/T-0002/tests.lock"), `${FOREIGN}\n`);
  mkdirSync(join(r, "plugins/tdtl-team"), { recursive: true });
  return r;
};
const inDir = (dir, fn) => { const was = process.cwd(); process.chdir(dir); try { return fn(); } finally { process.chdir(was); } };
const TP = (changed) => lane(["--repo", "team-plugin", "--complexity", "простая", "--changed", file(changed), "--risky", file(""), "--task", "T-0001"]);

test("T-1200 AC-1: запуск из подпапки без --root — свой замок найден в корне репозитория, полоса 1", () => {
  const r = repo();
  assert.equal(first(inDir(join(r, "plugins/tdtl-team"), () => TP("specs/T-0001/tests.lock\n"))), "полоса 1");
  assert.equal(first(inDir(r, () => TP("specs/T-0001/tests.lock\n"))), "полоса 1", "из корня — так же");
});

test("T-1200 AC-1: запуск из подпапки без --root — файл под чужим замком виден, полоса 2", () => {
  const r = repo();
  const out = inDir(join(r, "plugins/tdtl-team"), () => TP(`M\t${FOREIGN}\n`));
  assert.equal(first(out), "полоса 2", out.out);
  assert.match(out.out, /T-0002/);
});

test("T-1200 AC-4: gate pr из подпапки без --root — спека и тесты под замком найдены в корне репозитория", () => {
  const r = repo();
  writeFileSync(join(r, "specs/T-0001/spec.md"), "## Готово, когда\n- AC-1: что-то работает\n");
  writeFileSync(join(r, "specs/T-0001/tests.lock"), "docs/test_mine.mjs\n");
  mkdirSync(join(r, "docs"), { recursive: true });
  writeFileSync(join(r, "docs/test_mine.mjs"), "// T-0001 AC-1\n");
  const out = inDir(join(r, "plugins/tdtl-team"), () => gate(["pr", "--task", "T-0001", "--repo", "team-plugin", "--complexity", "простая",
    "--changed", file("A\tdocs/test_mine.mjs\n"), "--lock-diff", file(""), "--risky", file("")]));
  assert.match(out.out, /AC ↔ тест: ок \(1\)/, out.out);
});
