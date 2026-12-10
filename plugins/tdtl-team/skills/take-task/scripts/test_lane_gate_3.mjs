// node --test plugins/tdtl-team/skills/take-task/scripts/test_lane_gate_3.mjs
// T-1200, вердикт Астериона «проверка ослаблена — PR #89 (265a7a)»: пути в полосу 1 для правок проверок, входа и денег.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main as lane } from "./lane.mjs";
import { main as gate } from "./gate.mjs";

const tmp = mkdtempSync(join(tmpdir(), "t1200-r3-"));
let n = 0;
const file = (text) => { const p = join(tmp, `f${n++}.txt`); writeFileSync(p, text); return p; };
const first = (r) => r.out.split("\n")[0];
const P = "plugins/tdtl-team/";
const TL_CLEAN = "Стоп-список: «да» Ерлана не нужно — можно сливать после зелёного CI, ревьюера и демо.\n";
const TL_NODA = "Без «да» (D-0039, до пилота) — слияние после зелёного CI и ревьюера, на стенд после слияния (stand.yml):\n  src/lib/auth/session.ts\n";
const TP = (changed, more = []) => lane(["--repo", "team-plugin", "--complexity", "простая", "--changed", file(changed), "--risky", file(""), ...more]);

test("T-1200 AC-1: переименование из правил проверяющего — вход --name-status с обоими путями даёт полосу 3", () => {
  const r = TP(`R100\t${P}skills/asterion/2-checks-in-pr.md\t${P}skills/dedal/x.md\n`);
  assert.equal(r.code, 0, r.out);
  assert.equal(first(r), "полоса 3");
  assert.match(r.out, /skills\/asterion\/2-checks-in-pr\.md — /);
  assert.equal(first(TP(`D\t${P}skills/asterion/2-checks-in-pr.md\nA\t${P}skills/dedal/x.md\n`)), "полоса 3", "--no-renames");
});

test("T-1200 AC-1: путь в кавычках git (не-ASCII имя) и путь с ./ разбираются, правило пути срабатывает", () => {
  // «П» в UTF-8 — байты 320 237 (восьмеричные), так git печатает имя без core.quotepath=off
  assert.equal(first(TP(`"${P}skills/munin/\\320\\237.md"\n`)), "полоса 3");
  assert.equal(first(TP(`M\t"${P}skills/munin/\\320\\237.md"\n`)), "полоса 3");
  assert.equal(first(TP(`./${P}skills/asterion/SKILL.md\n`)), "полоса 3");
});

test("T-1200 AC-1: team-plugin — чужой замок, тест прежней задачи, скрипты dedal-dev, dev-checker — не ниже 2", () => {
  for (const x of ["specs/T-0871/tests.lock", "specs/T-0871/tests-2.lock", `${P}skills/dedal-dev/scripts/test_label_gate.mjs`,
    `${P}skills/dedal-dev/scripts/label-gate.mjs`, `${P}skills/dedal-dev/scripts/fixtures/SKILL.before-T-1140.txt`, `${P}agents/dev-checker.md`,
    `${P}skills/pm/scripts/test_old.mjs`]) {
    assert.equal(first(TP(x + "\n")), "полоса 2", x);
  }
});

test("T-1200 AC-1: team-plugin — свой замок (--task) и новый файл теста (статус A) полосу не поднимают", () => {
  assert.equal(first(TP("specs/T-0871/tests.lock\n", ["--task", "T-0871"])), "полоса 1");
  assert.equal(first(TP(`A\t${P}skills/pm/scripts/test_new.mjs\n`)), "полоса 1");
  assert.equal(first(TP(`M\t${P}skills/pm/scripts/test_old.mjs\n`)), "полоса 2");
});

test("T-1200 AC-1: tradelab-app без --fast-mode и team-plugin без --risky — код 2", () => {
  const tl = lane(["--repo", "tradelab-app", "--complexity", "простая", "--changed", file("src/lib/auth/session.ts\n"), "--stop-list", file(TL_NODA)]);
  assert.equal(tl.code, 2);
  assert.doesNotMatch(tl.out, /^полоса/m);
  const tp = lane(["--repo", "team-plugin", "--complexity", "простая", "--changed", file(`${P}skills/pm/scripts/x.mjs\n`)]);
  assert.equal(tp.code, 2);
});

test("T-1200 AC-1: fast-mode с CRLF — причина «вход и правила доступа» остаётся полосой 3", () => {
  const fast = "в режим «задача»:\r\n- src/lib/auth/session.ts — вход и правила доступа\r\n- src/lib/x.ts — CI и хуки\r\n";
  const r = lane(["--repo", "tradelab-app", "--complexity", "простая", "--changed", file("src/lib/auth/session.ts\n"), "--stop-list", file(TL_NODA), "--fast-mode", file(fast)]);
  assert.equal(first(r), "полоса 3");
});

test("T-1200 AC-1: --repo со словом из прототипа объекта — код 2, а не падение", () => {
  for (const repo of ["toString", "constructor", "__proto__"]) {
    const r = lane(["--repo", repo, "--complexity", "простая", "--changed", file("a\n"), "--stop-list", file(TL_CLEAN)]);
    assert.equal(r.code, 2, repo);
  }
});

test("T-1200 AC-4: gate pr — переименование и без --risky/--fast-mode; свой тест под своим замком не поднимает полосу", () => {
  const root = mkdtempSync(join(tmp, "root-"));
  mkdirSync(join(root, "specs/T-9000"), { recursive: true });
  mkdirSync(join(root, `${P}skills/pm/scripts`), { recursive: true });
  writeFileSync(join(root, "specs/T-9000/spec.md"), `## Готово, когда\n- AC-1: x\n\n## Изменения\n- ${P}skills/pm/scripts/foo.mjs\n`);
  writeFileSync(join(root, "specs/T-9000/tests.lock"), `${P}skills/pm/scripts/test_foo.mjs\n`);
  writeFileSync(join(root, `${P}skills/pm/scripts/test_foo.mjs`), 'test("T-9000 AC-1: x");\n');
  const run = (changed, more) => gate(["pr", "--task", "T-9000", "--root", root, "--changed", file(changed), "--lock-diff", file(""),
    "--stop-list", file(""), "--repo", "team-plugin", "--complexity", "простая", ...more]);
  const own = run(`M\t${P}skills/pm/scripts/test_foo.mjs\nM\t${P}skills/pm/scripts/foo.mjs\n`, ["--risky", file("")]);
  assert.equal(own.code, 0, own.out);
  const ren = run(`R090\t${P}skills/asterion/SKILL.md\t${P}skills/pm/scripts/foo.mjs\n`, ["--risky", file("")]);
  assert.equal(ren.code, 1);
  assert.match(ren.out, /нужно «да» владельца линии/);
  assert.equal(run(`M\t${P}skills/pm/scripts/foo.mjs\n`, []).code, 2, "нет --risky");
});
