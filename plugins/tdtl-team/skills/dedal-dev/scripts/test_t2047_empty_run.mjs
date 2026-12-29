// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t2047_empty_run.mjs
// T-2047: пустой запуск нового CI (запуск success, «Что изменилось» успешна, остальные задачи пропущены) не заслоняет
// настоящий зелёный. Условие пустого — из T-2035, часть 1 (tradelab-app, scripts/merge-gate.mjs, isEmpty), итог запуска
// обязателен. Команда из merge.md исполняется целиком: gh и git подставные, jq, node и label-gate.mjs — настоящие.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { delimiter, dirname, join } from "node:path";
import { gate, main, LIGHT_CI } from "./label-gate.mjs";

const scripts = dirname(fileURLToPath(import.meta.url));
const skill = join(scripts, "..");
const plugin = join(scripts, "..", "..", "..");

const HEAD = "ea6b1ac0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6";
const BASE_SHA = "167761d0aaaabbbbccccddddeeeeffff00001111";
const PR = { state: "open", merged: false, draft: false, head: { sha: HEAD, ref: "claude/T-2047-empty" }, base: { sha: BASE_SHA } };

const CHANGES = "Что изменилось";
const DB = "База: pgTAP и типы";
const WAKE = "Разбудить автослияние";
const E1 = "Экраны (1)";
const E2 = "Экраны (2)";

const NO_GREEN = "нет зелёного лёгкого CI на голове PR — жди или запусти";
const ALLOWED = `можно ставить метку: голова PR ${HEAD.slice(0, 7)} проверена, CI на ней закончился зелёным`;

const GREEN = { [CHANGES]: "success", [LIGHT_CI]: "success", [DB]: "success", [E1]: "success", [E2]: "success", [WAKE]: "success" };
const EMPTY = { [CHANGES]: "success", [LIGHT_CI]: "skipped", [DB]: "skipped", [E1]: "skipped", [E2]: "skipped", [WAKE]: "skipped" };
const without = (jobs, ...names) => Object.fromEntries(Object.entries(jobs).filter(([n]) => !names.includes(n)));

/** Проверки одного запуска: общий check_suite.id, номера растут от first. conclusion null — задача ещё идёт. */
const suite = (suiteId, first, jobs) => Object.entries(jobs).map(([name, conclusion], i) => ({
  id: first + i, name, status: conclusion === null ? "in_progress" : "completed", conclusion,
  head_sha: HEAD, app: { slug: "github-actions" }, check_suite: { id: suiteId },
}));
/** Запуск ci.yml из списка запусков; номер запуска нарочно не равен номеру набора проверок. */
const wrun = (suiteId, conclusion) => ({
  id: suiteId * 1000 + 7, status: conclusion === null ? "in_progress" : "completed", conclusion, head_sha: HEAD, check_suite_id: suiteId,
});
/** checks.json, как его пишет команда merge.md: проверки, запуски и total_count проверок. */
const file = (checkRuns, workflowRuns) => ({ total_count: checkRuns.length, check_runs: checkRuns, ...(workflowRuns && { workflow_runs: workflowRuns }) });

// настоящий зелёный запуск (набор 111) и поздний запуск-кандидат (набор 222, номера проверок больше)
const green = () => suite(111, 1, GREEN);
const later = (jobs = EMPTY) => suite(222, 101, jobs);
const after = (jobs, conclusion = "success") => file([...green(), ...later(jobs)], [wrun(222, conclusion), wrun(111, "success")]);

const ask = (checks) => gate({ pr: PR, checks, sha: HEAD, local: HEAD });
const allowed = (checks, what) => assert.deepEqual(ask(checks), { ok: true, reason: ALLOWED }, what);
const refused = (checks, reason, what) => {
  const r = ask(checks);
  assert.equal(r.ok, false, `${what}: метку пустили`);
  if (reason instanceof RegExp) assert.match(r.reason, reason, what);
  else assert.equal(r.reason, reason, what);
};
/** Настоящий main на подставных файлах: [код, что напечатал]. */
function cli(checks) {
  const files = { "pr.json": JSON.stringify(PR), "checks.json": JSON.stringify(checks) };
  const out = [];
  const log = console.log;
  console.log = (s) => out.push(String(s));
  try {
    return [main(["--sha", HEAD, "--local", HEAD, "--pr", "pr.json", "--checks", "checks.json"], (p) => files[p]), out.join("\n")];
  } finally {
    console.log = log;
  }
}

test("T-2047 AC-1: зелёный, а после него пустой запуск с большими номерами проверок — метку ставить можно (gate и main)", () => {
  allowed(after(EMPTY), "зелёный и пустой");
  allowed(file([...later(), ...green()], [wrun(111, "success"), wrun(222, "success")]), "порядок в ответе GitHub не важен");
  assert.deepEqual(cli(after(EMPTY)), [0, ALLOWED]);
});

test("T-2047 AC-1: несколько пустых запусков подряд после зелёного — метку ставить можно", () => {
  allowed(file([...green(), ...later(), ...suite(333, 201, EMPTY)], [wrun(333, "success"), wrun(222, "success"), wrun(111, "success")]), "два пустых");
});

test("T-2047 AC-2: «Что изменилось» не успешна или её нет — запуск не пустой", () => {
  allowed(after(EMPTY), "для сравнения: пустой");
  refused(after({ ...EMPTY, [CHANGES]: "failure" }), /^красные проверки: Что изменилось$/, "«Что изменилось» упала");
  refused(after({ ...EMPTY, [CHANGES]: "skipped" }), NO_GREEN, "«Что изменилось» пропущена");
  refused(after(without(EMPTY, CHANGES)), NO_GREEN, "«Что изменилось» нет в списке");
});

test("T-2047 AC-2: «База» отсутствует в списке — запуск не пустой", () => {
  allowed(after(EMPTY), "для сравнения: пустой");
  refused(after(without(EMPTY, DB)), NO_GREEN, "без «Базы»");
});

test("T-2047 AC-2: лёгкая проверка отсутствует в списке — запуск не пустой, судим как сейчас", () => {
  // Без лёгкой разница видна только там, где поздний запуск заменяет прежнюю проверку: прежняя «База» красная.
  const redDb = suite(111, 1, { ...GREEN, [DB]: "failure" });
  const both = (jobs) => file([...redDb, ...later(jobs)], [wrun(222, "success"), wrun(111, "failure")]);
  refused(both(EMPTY), /^красные проверки: База: pgTAP и типы$/, "для сравнения: пустой красную «Базу» не закрывает");
  allowed(both(without(EMPTY, LIGHT_CI)), "без лёгкой запуск не пустой: последняя «База» — из него, как сейчас");
});

test("T-2047 AC-2: пропущены не все остальные задачи (не вся матрица) — запуск не пустой", () => {
  allowed(after(EMPTY), "для сравнения: пустой");
  refused(after({ ...EMPTY, [E2]: "success" }), NO_GREEN, "половина матрицы прошла");
  refused(after({ ...EMPTY, [E2]: "neutral" }), NO_GREEN, "задача neutral — не пропущена");
  refused(after({ ...EMPTY, [E2]: "failure" }), /^красные проверки: Экраны \(2\)$/, "половина матрицы упала");
});

test("T-2047 AC-2: «Разбудить автослияние» не пропущена или её нет — запуск всё равно пустой", () => {
  allowed(after({ ...EMPTY, [WAKE]: "success" }), "«Разбудить автослияние» прошла");
  allowed(after(without(EMPTY, WAKE)), "«Разбудить автослияние» нет");
});

test("T-2047 AC-2: итог запуска не success или не прочитан — запуск не пустой", () => {
  allowed(after(EMPTY), "для сравнения: итог success");
  for (const c of [null, "cancelled", "failure", "skipped", "neutral"]) refused(after(EMPTY, c), NO_GREEN, `итог ${c}`);
  const { conclusion, ...noConclusion } = wrun(222, "success");
  refused(file([...green(), ...later()], [noConclusion, wrun(111, "success")]), NO_GREEN, "у запуска нет поля conclusion");
});

test("T-2047 AC-2: списка запусков нет или запуска с этим набором проверок в нём нет — не пустой", () => {
  allowed(after(EMPTY), "для сравнения: запуск в списке");
  const checks = [...green(), ...later()];
  refused(file(checks), NO_GREEN, "списка запусков нет");
  refused(file(checks, []), NO_GREEN, "список запусков пуст");
  refused(file(checks, [wrun(111, "success")]), NO_GREEN, "в списке только зелёный");
  refused(file(checks, [wrun(111, "success"), wrun(999, "success")]), NO_GREEN, "у чужого запуска другой check_suite_id");
  refused(file(checks, [{ ...wrun(999, "success"), id: 222 }, wrun(111, "success")]), NO_GREEN, "номер запуска — не номер набора");
});

test("T-2047 AC-2: проверка без check_suite пустой не считается и в общую группу не складывается", () => {
  allowed(after(EMPTY), "для сравнения: с набором проверок");
  const strip = (list, value) => list.map(({ check_suite, ...r }) => (value === undefined ? r : { ...r, check_suite: value }));
  const noKey = { id: 5, status: "completed", conclusion: "success", head_sha: HEAD };
  for (const [what, value, run] of [
    ["поля check_suite нет", undefined, noKey],
    ["check_suite: null", null, { ...noKey, check_suite_id: null }],
    ["check_suite без id", {}, noKey],
  ]) {
    refused(file([...green(), ...strip(later(), value)], [run, wrun(111, "success")]), NO_GREEN, what);
  }
});

test("T-2047 AC-2: набор — это один check_suite: два неполных запуска вместе пустым не становятся", () => {
  allowed(after(EMPTY), "для сравнения: всё в одном наборе");
  const checks = [...green(), ...suite(222, 101, { [CHANGES]: "success" }), ...suite(333, 201, without(EMPTY, CHANGES))];
  refused(file(checks, [wrun(333, "success"), wrun(222, "success"), wrun(111, "success")]), NO_GREEN, "две половины");
});

test("T-2047 AC-2: проверок больше, чем прочитано, — метки нет и со списком запусков в файле", () => {
  allowed(after(EMPTY), "для сравнения: прочитано всё");
  const cut = { ...after(EMPTY), total_count: 150 };
  refused(cut, /^проверок 150, прочитано 12 — прочитай все страницы$/, "неполный список проверок");
});

test("T-2047 AC-2: команда из merge.md кладёт в checks.json проверки, список запусков и total_count проверок", () => {
  const checks = [...green(), ...later()];
  const r = merge({ checks: { total_count: checks.length, check_runs: checks }, runs: { total_count: 2, workflow_runs: [wrun(222, "success"), wrun(111, "success")] } });
  assert.deepEqual(r.file.check_runs, checks, r.out);
  assert.deepEqual(r.file.workflow_runs, [wrun(222, "success"), wrun(111, "success")], `в checks.json нет списка запусков\n${r.out}`);
  assert.equal(r.file.total_count, checks.length, "total_count должен остаться от проверок, а не от списка запусков");
});

test("T-2047 AC-1: команда из merge.md после зелёного и пустого запуска ставит метку", () => {
  const checks = [...green(), ...later()];
  const r = merge({ checks: { total_count: checks.length, check_runs: checks }, runs: { total_count: 2, workflow_runs: [wrun(222, "success"), wrun(111, "success")] } });
  assert.equal(r.labeled, true, `метка не поставлена\n${r.out}`);
});

test("T-2047 AC-2: команда из merge.md — проверок прочитано не всё или список запусков не отдан — метки нет", () => {
  const checks = [...green(), ...later()];
  const runs = { total_count: 2, workflow_runs: [wrun(222, "success"), wrun(111, "success")] };
  const all = { total_count: checks.length, check_runs: checks };
  assert.equal(merge({ checks: all, runs }).labeled, true, "для сравнения: оба ответа целые — метка есть");
  const cut = merge({ checks: { ...all, total_count: 150 }, runs });
  assert.equal(cut.labeled, false, `проверок 150, прочитано ${checks.length} — а метка поставлена\n${cut.out}`);
  assert.match(cut.out, /прочитай все страницы/);
  const lost = merge({ checks: all, runs, runsError: true });
  assert.equal(lost.labeled, false, `список запусков не прочитан — а метка поставлена\n${lost.out}`);
});

test("T-2047 AC-3: на голове только пустые запуски — метки нет, причина прежняя", () => {
  refused(file(later(), [wrun(222, "success")]), NO_GREEN, "один пустой");
  refused(file([...later(), ...suite(333, 201, EMPTY)], [wrun(333, "success"), wrun(222, "success")]), NO_GREEN, "два пустых");
  assert.deepEqual(cli(file(later(), [wrun(222, "success")])), [1, `нельзя: ${NO_GREEN}`]);
});

/** Зелёный запуск, за ним настоящий запуск-помеха, за ним пустой: помеха должна остаться видна. */
const behind = (jobs, conclusion) => file(
  [...green(), ...later(jobs), ...suite(333, 201, EMPTY)],
  [wrun(333, "success"), wrun(222, conclusion), wrun(111, "success")],
);

test("T-2047 AC-4: красный настоящий запуск пустым не закрывается", () => {
  refused(behind({ ...GREEN, [LIGHT_CI]: "failure" }, "failure"), /^красные проверки: Линт, типы, юнит-тесты, сторож данных$/, "красная лёгкая");
  refused(behind({ ...GREEN, [DB]: "failure" }, "failure"), /^красные проверки: База: pgTAP и типы$/, "красная «База»");
  refused(behind({ ...EMPTY, [CHANGES]: "failure" }, "failure"), /^красные проверки: Что изменилось$/, "упала «Что изменилось»");
});

test("T-2047 AC-4: отменённый настоящий запуск пустым не закрывается", () => {
  refused(behind({ ...GREEN, [LIGHT_CI]: "cancelled", [E1]: "cancelled" }, "cancelled"), /^красные проверки: /, "отменённый");
});

test("T-2047 AC-4: ещё идущий настоящий запуск пустым не закрывается", () => {
  refused(behind({ ...GREEN, [LIGHT_CI]: null }, null), /^CI ещё идёт \(Линт, типы, юнит-тесты, сторож данных\)/, "идёт лёгкая");
  refused(behind({ ...EMPTY, [E1]: null }, null), /^CI ещё идёт \(Экраны \(1\)\)/, "идёт матрица");
});

test("T-2047 AC-4: зелёный и потом отменённый, где все задачи пропущены, — метки нет", () => {
  allowed(after(EMPTY), "для сравнения: тот же запуск, законченный успешно");
  refused(after(EMPTY, "cancelled"), NO_GREEN, "отменён после «Что изменилось»");
  refused(after({ ...EMPTY, [CHANGES]: "skipped" }, "cancelled"), NO_GREEN, "отменён, пропущены все");
});

// Без пустых запусков — до кода зелёные: сторож того, что ответы не изменились.
test("T-2047 AC-5: без пустых запусков ответы прежние — со списком запусков и без него", () => {
  const cases = [
    ["зелёный", GREEN, "success", ALLOWED],
    ["зелёный без «Базы» (миграций нет)", { ...GREEN, [DB]: "skipped" }, "success", ALLOWED],
    ["красный", { ...GREEN, [LIGHT_CI]: "failure" }, "failure", `красные проверки: ${LIGHT_CI}`],
    ["идёт", { ...GREEN, [LIGHT_CI]: null }, null, `CI ещё идёт (${LIGHT_CI}) — жди конца, метку после`],
    ["лёгкая пропущена, экраны прошли", { ...EMPTY, [E1]: "success" }, "success", NO_GREEN],
  ];
  for (const [what, jobs, conclusion, reason] of cases) {
    for (const checks of [file(suite(111, 1, jobs), [wrun(111, conclusion)]), file(suite(111, 1, jobs))]) {
      assert.equal(ask(checks).reason, reason, what);
      assert.equal(ask(checks).ok, reason === ALLOWED, what);
    }
  }
});

test("T-2047 AC-5: перезапуск с красного на зелёный, неполный список и main — как раньше", () => {
  const rerun = file([...suite(111, 1, { ...GREEN, [LIGHT_CI]: "failure" }), ...later(GREEN)], [wrun(222, "success"), wrun(111, "failure")]);
  allowed(rerun, "поздний настоящий заменяет прежний красный");
  refused({ ...file(green(), [wrun(111, "success")]), total_count: 150 }, /^проверок 150, прочитано 6/, "неполный список");
  refused(file([], []), NO_GREEN, "проверок нет");
  assert.deepEqual(cli(file(green(), [wrun(111, "success")])), [0, ALLOWED]);
});

test("T-2047 AC-6: short-checks.md, порядок с новым CI, п.4 — метку ставят через label-gate; не пустил — остановка", () => {
  const ls = readFileSync(join(skill, "refs/short-checks.md"), "utf8").split("\n");
  const i = ls.findIndex((l) => l.startsWith("### Порядок с новым CI"));
  assert.ok(i >= 0, "нет куска «Порядок с новым CI»");
  const j = ls.findIndex((l, k) => k > i && /^#{2,4} /.test(l));
  const line = ls.slice(i, j < 0 ? undefined : j).find((l) => l.includes("без нового коммита"));
  assert.ok(line, "пропал случай «сняли черновик снова без нового коммита»");
  assert.match(line, /итог[^.;]{0,10}по нему/, "итог берут по прежнему зелёному запуску");
  assert.match(line, /label-gate`? пустой запуск не считает и метку пустит/, "не сказано, что label-gate пустой запуск не считает и метку пустит");
  assert.match(line, /не пустил\s*[—-]\s*остановка, а не ожидание/, "не сказано: не пустил — остановка");
  assert.doesNotMatch(line, /label-gate`? метку не пустит/, "осталось прежнее «метку не пустит — остановка»");
});

/**
 * Вся команда метки из merge.md в bash: gh и git — подставные, jq, node и label-gate.mjs — настоящие.
 * Отдаёт записанный checks.json, поставлена ли метка и что напечатано.
 */
function merge({ checks, runs, runsError = false }) {
  const line = readFileSync(join(skill, "merge.md"), "utf8").split("\n").find((l) => l.includes("label-gate.mjs --sha"));
  assert.ok(line, "в merge.md нет строки с командой метки");
  const command = line.slice(line.indexOf("`") + 1, line.lastIndexOf("`"))
    .replace("<номер>", "7").replace("R=<sha>", `R=${HEAD}`).replace("<worktree>", "worktree");
  const dir = mkdtempSync(join(tmpdir(), "t2047-"));
  try {
    const bin = join(dir, "bin");
    mkdirSync(bin);
    const commit = { sha: HEAD, parents: [{ sha: BASE_SHA }], commit: { committer: { name: "Dedal" }, message: "T-2047", tree: { sha: BASE_SHA } } };
    writeFileSync(join(dir, "answers.json"), JSON.stringify({ head: HEAD, pr: PR, commit, checks, runs, runsError }));
    const stub = (name, body) => {
      writeFileSync(join(bin, name), `#!/usr/bin/env node\n${body}`);
      chmodSync(join(bin, name), 0o755);
    };
    stub("gh", `
const fs = require("fs"), dir = process.env.FAKE, s = process.argv.slice(2).join(" ");
const x = JSON.parse(fs.readFileSync(dir + "/answers.json", "utf8"));
const out = (v) => process.stdout.write(JSON.stringify(v, null, 2) + "\\n");
if (/issues\\/7\\/labels/.test(s)) { fs.writeFileSync(dir + "/labeled", s); console.log("автослияние"); }
else if (s.includes("commits/" + x.head + "/check-runs")) out(x.checks);
else if (s.includes("actions/workflows/ci.yml/runs") && s.includes("head_sha=" + x.head)) {
  if (x.runsError) { out({ message: "Server Error", status: "500" }); process.exit(1); }
  out(x.runs);
}
else if (/pulls\\/7 --jq \\.head\\.sha/.test(s)) console.log(x.head);
else if (/pulls\\/7$/.test(s)) out(x.pr);
else if (s.endsWith("commits/" + x.head)) out(x.commit);
else { console.error("подставной gh не знает вызова: " + s); process.exit(1); }
`);
    stub("git", `
const s = process.argv.slice(2).join(" ");
if (s.includes("rev-parse")) console.log("${HEAD}");
else if (s.includes("merge-tree")) console.log("${BASE_SHA}");
`);
    const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, TMPDIR: dir, CLAUDE_PLUGIN_ROOT: plugin, FAKE: dir };
    delete env.BASH_ENV;
    const run = spawnSync("bash", ["-c", command], { cwd: dir, env, encoding: "utf8", timeout: 30000 });
    const written = join(dir, "dedal", "pr7", "checks.json");
    assert.ok(existsSync(written), `команда не записала checks.json\n${run.stdout}${run.stderr}`);
    return { file: JSON.parse(readFileSync(written, "utf8")), labeled: existsSync(join(dir, "labeled")), out: `${run.stdout}${run.stderr}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
