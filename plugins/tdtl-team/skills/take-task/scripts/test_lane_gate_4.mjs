// node --test plugins/tdtl-team/skills/take-task/scripts/test_lane_gate_4.mjs
// T-1200, ревьюер круг 3: чужой запертый файл, вписанный в свой новый замок, не становится «своим»; dev-tester; причина кода 2.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main as lane } from "./lane.mjs";
import { main as gate } from "./gate.mjs";

const tmp = mkdtempSync(join(tmpdir(), "t1200-r4-"));
let n = 0;
const file = (text) => { const p = join(tmp, `f${n++}.txt`); writeFileSync(p, text); return p; };
const first = (r) => r.out.split("\n")[0];
const P = "plugins/tdtl-team/";
const OLD = `${P}skills/bpmn-merge/scripts/test_bpmn_merge.py`;
const MINE = `${P}skills/pm/scripts/test_mine.mjs`;
const root = () => {
  const r = mkdtempSync(join(tmp, "root-"));
  for (const t of ["T-0196", "T-9000"]) mkdirSync(join(r, "specs", t), { recursive: true });
  writeFileSync(join(r, "specs/T-0196/tests.lock"), `${OLD}\n`);
  writeFileSync(join(r, "specs/T-9000/tests.lock"), `${MINE}\n`);
  writeFileSync(join(r, "specs/T-9000/tests-2.lock"), `${OLD}\n`);
  return r;
};
const TP = (changed, r, more = []) => lane(["--repo", "team-plugin", "--complexity", "простая", "--changed", file(changed), "--risky", file(""),
  "--task", "T-9000", "--root", r, ...more]);

test("T-1200 AC-1: чужой запертый тест, вписанный в свой новый замок, — полоса 2 «под замком другой задачи»", () => {
  const r = TP(`M\t${OLD}\n`, root());
  assert.equal(first(r), "полоса 2", r.out);
  assert.match(r.out, /T-0196/);
});

test("T-1200 AC-1: файл только в своём замке — свой, полосу не поднимает; любой файл под чужим замком — не ниже 2", () => {
  const r = root();
  assert.equal(first(TP(`M\t${MINE}\n`, r)), "полоса 1");
  writeFileSync(join(r, "specs/T-0196/tests-2.lock"), `${P}skills/pm/SKILL.md\n`);
  assert.equal(first(TP(`M\t${P}skills/pm/SKILL.md\n`, r)), "полоса 2");
});

test("T-1200 AC-4: gate pr — правка чужого запертого теста через свой замок останавливает", () => {
  const r = root();
  writeFileSync(join(r, "specs/T-9000/spec.md"), `## Готово, когда\n- AC-1: x\n\n## Изменения\n- ${OLD}\n`);
  mkdirSync(join(r, `${P}skills/pm/scripts`), { recursive: true });
  writeFileSync(join(r, MINE), 'test("T-9000 AC-1: x");\n');
  const g = gate(["pr", "--task", "T-9000", "--root", r, "--changed", file(`M\t${OLD}\n`), "--lock-diff", file(""), "--stop-list", file(""),
    "--repo", "team-plugin", "--complexity", "простая", "--risky", file("")]);
  assert.equal(g.code, 1);
  assert.match(g.out, /нужен проверяющий линии/);
});

test("T-1200 AC-1: агент dev-tester — правка проверок, не ниже 2", () => {
  assert.equal(first(TP(`M\t${P}agents/dev-tester.md\n`, root())), "полоса 2");
});

test("T-1200 AC-1: код 2 называет причину — какой вход не прочитан", () => {
  const ch = file("a.txt\n");
  const TL = "Стоп-список: «да» Ерлана не нужно — можно сливать после зелёного CI, ревьюера и демо.\n";
  const r1 = lane(["--repo", "tradelab-app", "--complexity", "простая", "--changed", ch, "--stop-list", file(TL)]);
  assert.equal(r1.code, 2); assert.match(r1.out, /fast-mode/);
  const r2 = lane(["--repo", "team-plugin", "--complexity", "простая", "--changed", ch]);
  assert.equal(r2.code, 2); assert.match(r2.out, /risky/);
  const r3 = lane(["--repo", "tradelab-app", "--complexity", "простая", "--changed", ch, "--fast-mode", file("быстрый можно: 1 файл\n")]);
  assert.equal(r3.code, 2); assert.match(r3.out, /stop-list/);
  const r4 = lane(["--repo", "tradelab-app", "--complexity", "простая", "--changed", join(tmp, "net"), "--stop-list", file(TL), "--fast-mode", file("быстрый можно: 1 файл\n")]);
  assert.equal(r4.code, 2); assert.match(r4.out, /changed/);
});
