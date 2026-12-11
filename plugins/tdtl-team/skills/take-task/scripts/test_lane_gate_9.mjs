// node --test plugins/tdtl-team/skills/take-task/scripts/test_lane_gate_9.mjs
// T-1200, PR 2, ревьюер круг 2: «своё» снимает только причину fast-mode «замки тестов и спеки» — файл, вписанный в свой замок,
// не прячет вход, деньги и прочие причины. Плюс: у tl-pm-demo «строки теста под чужим замком» — «да» (п.9, 3), а не только вердикт.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { main as lane } from "./lane.mjs";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const tmp = mkdtempSync(join(tmpdir(), "t1200-r9-"));
let n = 0;
const file = (t) => { const p = join(tmp, `f${n++}.txt`); writeFileSync(p, t); return p; };
const CLEAN = "Стоп-список: «да» Ерлана не нужно — можно сливать после зелёного CI, ревьюера и демо.\n";
const root = () => {
  const r = mkdtempSync(join(tmp, "root-"));
  mkdirSync(join(r, ".git"));
  mkdirSync(join(r, "specs", "T-0001"), { recursive: true });
  writeFileSync(join(r, "specs/T-0001/tests.lock"), "tests/e2e/mine.spec.ts\nsrc/lib/auth/s.ts\nscripts/guard.mjs\n");
  return r;
};
const TL = (fast) => lane(["--repo", "tradelab-app", "--complexity", "простая", "--changed", file("M\tsrc/lib/auth/s.ts\n"),
  "--stop-list", file(CLEAN), "--fast-mode", file(fast), "--root", root(), "--task", "T-0001"]);
const first = (r) => r.out.split("\n")[0];

test("T-1200 AC-12: файл своего замка с причиной fast-mode, кроме «замки тестов и спеки», — в счёт", () => {
  assert.equal(first(TL("в режим «задача»:\n- src/lib/auth/s.ts — вход и правила доступа\n")), "полоса 3");
  assert.equal(first(TL("в режим «задача»:\n- scripts/guard.mjs — сторожа и скрипты проверок\n")), "полоса 2");
  assert.equal(first(TL("в режим «задача»:\n- specs/T-0001/spec.md — база и её проверки\n")), "полоса 2", "своя спека — снимается только «замки тестов и спеки»");
  assert.equal(first(TL("в режим «задача»:\n- tests/e2e/mine.spec.ts — замки тестов и спеки\n")), "полоса 1");
});

test("T-1200 AC-13: tl-pm-demo «строки теста под чужим замком» — п.9, 3, а не только вердикт", () => {
  const s = readFileSync(join(plugin, "skills/take-task/steps.md"), "utf8");
  const i = s.indexOf("**Полоса и проверки скриптом (T-1200).**");
  assert.match(s.slice(i, s.indexOf("\n## ", i)), /tl-pm-demo[^\n]*«строки теста под чужим замком»[^\n]*п\.9, 3/);
});
