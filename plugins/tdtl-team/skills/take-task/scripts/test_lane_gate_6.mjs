// node --test plugins/tdtl-team/skills/take-task/scripts/test_lane_gate_6.mjs
// T-1200, PR 2 из 4: скрипты подключены к текстам take-task и dedal-dev (полоса 1 — gate.mjs и один ревьюер, без проверяющего);
// находки аудита T-1310: .github/workflows — правка проверок (как стоп-список CLAUDE.md team-plugin), gate.mjs видит любые замки tests-N.lock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { main as lane } from "./lane.mjs";
import { main as gate } from "./gate.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const plugin = join(here, "..", "..", "..");
const text = (p) => readFileSync(join(plugin, p), "utf8");
const tmp = mkdtempSync(join(tmpdir(), "t1200-r6-"));
let n = 0;
const file = (t) => { const p = join(tmp, `f${n++}.txt`); writeFileSync(p, t); return p; };
const first = (r) => r.out.split("\n")[0];
const emptyRoot = () => { const r = mkdtempSync(join(tmp, "root-")); mkdirSync(join(r, ".git")); return r; };
const TP = (changed) => lane(["--repo", "team-plugin", "--complexity", "простая", "--changed", file(changed), "--risky", file(""), "--root", emptyRoot()]);

test("T-1200 AC-7: правка CI (.github/workflows) в team-plugin — полоса 2, как в стоп-списке CLAUDE.md", () => {
  for (const changed of ["M\t.github/workflows/ci.yml\n", "A\t.github/workflows/nightly.yml\n", ".github/workflows/ci.yml\n", "./.github/workflows/ci.yml\n"]) {
    const r = TP(changed);
    assert.equal(r.code, 0, r.out);
    assert.equal(first(r), "полоса 2", `${changed}: ${r.out}`);
    assert.match(r.out, /\.github\/workflows\/\S+ — .*CI.*проверяющий линии/);
  }
  assert.equal(first(TP("M\tREADME.md\n")), "полоса 1", "README по-прежнему полоса 1");
});

test("T-1200 AC-8: gate pr видит замки выше tests-21.lock — тест под tests-22.lock и tests-40.lock засчитан", () => {
  const r = emptyRoot();
  mkdirSync(join(r, "specs", "T-0001"), { recursive: true });
  mkdirSync(join(r, "docs"), { recursive: true });
  writeFileSync(join(r, "specs/T-0001/spec.md"), "## Готово, когда\n- AC-1: одно\n- AC-2: другое\n");
  writeFileSync(join(r, "specs/T-0001/tests.lock"), "docs/test_a.mjs\n");
  writeFileSync(join(r, "specs/T-0001/tests-22.lock"), "docs/test_b.mjs\n");
  writeFileSync(join(r, "specs/T-0001/tests-40.lock"), "docs/test_c.mjs\n");
  writeFileSync(join(r, "docs/test_a.mjs"), "// без AC\n");
  writeFileSync(join(r, "docs/test_b.mjs"), "// T-0001 AC-1\n");
  writeFileSync(join(r, "docs/test_c.mjs"), "// T-0001 AC-2\n");
  const out = gate(["pr", "--task", "T-0001", "--repo", "team-plugin", "--complexity", "простая", "--root", r,
    "--changed", file("A\tdocs/test_c.mjs\n"), "--lock-diff", file(""), "--risky", file("")]);
  assert.match(out.out, /AC ↔ тест: ок \(2\)/, out.out);
  assert.doesNotMatch(out.out, /вне спеки: docs/, "файл из замка tests-40.lock назван");
  assert.equal(out.code, 0, out.out);
});

const steps = text("skills/take-task/steps.md");
const paragraph = () => {
  const i = steps.indexOf("**Полоса и проверки скриптом (T-1200).**");
  assert.ok(i >= 0, "в steps.md нет абзаца «Полоса и проверки скриптом (T-1200).»");
  return steps.slice(i, steps.indexOf("\n## ", i));
};

test("T-1200 AC-9: take-task, п.5 — как звать lane/gate: входы по развилкам 4 и 6 спеки PR 1", () => {
  const block = paragraph();
  const p5 = steps.slice(steps.indexOf("## 5. Проверки у себя"), steps.indexOf("## 6. Ревьюер"));
  assert.ok(p5.includes(block), "абзац — в п.5");
  for (const s of [
    "skills/take-task/scripts/gate.mjs\" pr", "--name-status --no-renames", "--root \"$(git rev-parse --show-toplevel)\"",
    "--complexity", "--stop-list", "--fast-mode", "--risky", "--lock-diff", "--repo",
  ]) assert.ok(block.includes(s), `нет «${s}»`);
  // пустой вывод git не проходит молча: у каждой команды git — проверка кода выхода
  const git = block.split("\n").filter((l) => /\bgit (diff|log)\b/.test(l));
  assert.ok(git.length >= 3, git.join("\n"));
  for (const l of git) assert.match(l, /\|\||&&/, `git без проверки кода выхода: ${l}`);
  // --lock-diff — по каждому замку от его коммита; --risky — по добавленным строкам скриптов и plugin.json
  assert.match(block, /for L in specs\/T-xxxx\/tests\*\.lock/);
  assert.match(block, /--diff-filter=A/);
  assert.match(block, /child_process/);
  assert.match(block, /plugin\.json/);
  // код 2 и итог читаются однозначно
  assert.match(block, /код 2[^\n]*[Оо]становка/);
  assert.match(block, /полоса 1: ревьюер смотрит смысл/);
});

test("T-1200 AC-9: take-task — полоса 1 без проверяющего, полосы 2 и 3 — п.9; п.9–10 не тронуты", () => {
  const block = paragraph();
  assert.match(block, /[Пп]олоса 1[^\n]*проверяющего[^\n]*не зовёшь/);
  assert.match(block, /п\.9, 2/);
  assert.match(block, /п\.9, 3/);
  assert.match(block, /AC-n без теста[^\n]*[Оо]становка/);
  const p6 = steps.slice(steps.indexOf("## 6. Ревьюер"), steps.indexOf("## 7. PR и CI"));
  assert.match(p6, /вывод `gate\.mjs pr`/, "ревьюер получает вывод скрипта");
  // правила «что сливается без Ерлана» (п.9–10) — стоп-список, в этом PR не меняются: якоря прежнего текста
  const p910 = steps.slice(steps.indexOf("## 9. Правки проверок и стоп-список"));
  assert.ok(p910.startsWith("## 9. Правки проверок и стоп-список\nПеред слиянием, после последнего подтягивания базы задачи из п.7, запусти `scripts/stop-list.sh`"));
  assert.ok(!/gate\.mjs|lane\.mjs|[Пп]олоса/.test(p910), "п.9–10 без новых слов");
});

test("T-1200 AC-10: dedal-dev/task.md — seed-form до конца запуска с техпланом, gate pr до ревьюера, полоса 1 без проверяющего", () => {
  const t = text("skills/dedal-dev/task.md");
  const p2 = text("skills/dedal-dev/seed.md").split("\n").find((l) => l.startsWith("**2. Техплан — ты.**"));   // T-1417: пп.1–3 — seed.md
  assert.match(p2, /gate\.mjs seed-form/);
  const p8a = t.split("\n").find((l) => l.startsWith("**8а. Полоса**"));
  assert.ok(p8a, "нет п.8а «Полоса»");
  assert.match(p8a, /`take-task\/steps\.md`, п\.5, «Полоса и проверки скриптом»/);
  assert.match(p8a, /task_pack/, "сложность — из трекера, не на глаз");
  assert.match(p8a, /[Пп]олоса 1[^\n]*проверяющего не зовёшь/);
  assert.match(p8a, /на голове перед меткой/);
  const p9 = t.split("\n").find((l) => l.startsWith("**9. Ревьюер**"));
  assert.match(p9, /вывод `gate\.mjs pr`/);
  const p11 = t.split("\n").find((l) => l.startsWith("**11. Правки проверок и стоп-список**"));
  assert.match(p11, /п\.8а/);
  // сверка после слияния в этом PR не меняется (PR 3, «да» Ерлана)
  assert.match(t, /\*\*15\. Сверка — Астерион\.\*\* Просьба в задаче/);
});

test("T-1200 AC-11: reviewer.md — база PR через gh api (gh pr view в облаке не работает)", () => {
  const r = text("agents/reviewer.md");
  assert.doesNotMatch(r, /gh pr view/);
  assert.match(r, /gh api repos\/<владелец>\/<репо>\/pulls\/<N> --jq \.base\.ref/);
});
