// T-1629, круг 1 ревьюера: старые формулировки не остались в соседних навыках, просьба о волне - на открытый PR,
// обе стороны знают переходное исключение, полоса называет кнопку там же, где допуск.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { lane } from "../../take-task/scripts/lane.mjs";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const md = (d) => readdirSync(join(plugin, d), { recursive: true }).filter((f) => f.endsWith(".md") && !f.startsWith("munin")).map((f) => join(d, f));
const all = [...md("skills"), ...md("agents")].map((f) => [f, readFileSync(join(plugin, f), "utf8")]);
const read = (f) => all.find(([p]) => p === join("skills", f))[1];
const para = (t, start) => t.split("\n").find((l) => l.startsWith(start)) ?? "";

test("старого порядка нет ни в одном навыке TradeLab", () => {
  for (const [f, t] of all) {
    assert.doesNotMatch(t, /Техпроект проверяется до зёрен|вердикт по цепочке|до конца цепочки|один на цепочку/, f);
    assert.doesNotMatch(t, /сторонней проверки и утверждения|кандидата? в уроки[^.\n]*кнопк/, f);
  }
});

test("просьба о принятых тестах - когда PR волны открыт, а не раньше", () => {
  const w = read("dedal-dev/wave.md");
  assert.doesNotMatch(para(w, "**11. "), /«Астерион, /);
  assert.match(para(w, "**13. "), /PR открыт, CI на нём зелёный[^\n]*одна просьба о принятых тестах/);
});

test("переходное исключение знают обе стороны", () => {
  assert.match(para(read("dedal-dev/wave.md"), "- **правки проверок**"), /просит вердикт и на PR с одними принятыми тестами/);
  assert.match(read("asterion/2-checks-in-pr.md"), /просит на PR в `wave\/<N>` — отвечаешь на его голову, как раньше/);
});

test("урок вносится только под вердиктом Астериона (СП-122)", () => {
  assert.match(read("dedal-dev/lesson-candidate.md"), /правилом урок делает вердикт Астериона[^\n]*не сливается/);
  assert.match(read("dedal-dev/fix-lesson.md"), /на готовую голову — просьба к Астериону[^\n]*метка — после вердикта[^\n]*Так и в tl-pm-demo/);
  assert.match(read("dedal-dev/tl-pm-demo.md"), /Исключение — PR вносит урок[^\n]*метку ставишь после вердикта/);
  assert.match(read("asterion/2-checks-in-pr.md"), /\*\*PR вносит урок\*\*/);
  const agent = all.find(([p]) => p.endsWith("lesson-checker.md"))[1];
  assert.match(agent, /первый отсев/);
  assert.doesNotMatch(agent, /вердикт последний/);
});

test("полоса: программы слияния и .github - не ниже 2 и с кнопкой Ф7 в причине; настройки и скрипт с сетью - 3", () => {
  const run = (p, risky = "") => lane({ repo: "team-plugin", complexity: "простая", changed: `M\t${p}\n`, risky });
  const of = (p, risky) => run(p, risky).lane;
  for (const p of ["plugins/tdtl-team/skills/take-task/scripts/gate.mjs", "plugins/tdtl-team/skills/take-task/scripts/lane.mjs",
    "plugins/tdtl-team/skills/dedal-dev/scripts/label-gate.mjs", ".github/workflows/ci.yml", ".github/merge-gate/merge_gate.mjs"]) {
    assert.equal(of(p), 2, p);
    assert.match(JSON.stringify(run(p)), /кнопка Ф7/, p);
  }
  assert.equal(of(".claude/settings.local.json"), 3);
  assert.equal(of("plugins/tdtl-team/skills/take-task/steps.md"), 2);
  assert.equal(of("plugins/tdtl-team/skills/golem/scripts/x.mjs", "fetch("), 3);
});
