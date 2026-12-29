// node plugins/tdtl-team/skills/take-task/scripts/test_t1890_gate.mjs
// T-1890 AC-10: gate.mjs pr читает строки «урок …: применён» спеки; нет ни теста, ни причины — предупреждение,
// код выхода и последняя строка не меняются. Формат строк — specs/T-1890/spec.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "./gate.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), "t1890-gate-"));
let n = 0;
const file = (text) => { const p = join(tmp, `f${n++}.txt`); writeFileSync(p, text); return p; };

const TEST_FILE = "plugins/tdtl-team/skills/pm/scripts/test_foo.mjs";
/** Временный репозиторий задачи T-9000; lessons === undefined — спеки нет. */
function mkRoot(lessons, { seedExtra = "", eol = "\n" } = {}) {
  const root = mkdtempSync(join(tmp, "root-"));
  mkdirSync(join(root, "specs/T-9000"), { recursive: true });
  mkdirSync(join(root, dirname(TEST_FILE)), { recursive: true });
  writeFileSync(join(root, TEST_FILE), 'test("T-9000 AC-1: a");\n');
  writeFileSync(join(root, "specs/T-9000/tests.lock"), `${TEST_FILE}\n`);
  writeFileSync(join(root, "specs/T-9000/seed.md"), `# T-9000\n\n## Готово, когда\n- AC-1: первое\n${seedExtra}`);
  if (lessons !== undefined) {
    const spec = `# T-9000\n\n## Готово, когда\n- AC-1: первое\n\n## Изменения\n- plugins/tdtl-team/skills/pm/scripts/foo.mjs\n\n## Проверки\n- AC-1 → test_foo.mjs\n\n${lessons}\n`;
    writeFileSync(join(root, "specs/T-9000/spec.md"), spec.replaceAll("\n", eol));
  }
  return root;
}
const args = (root, { lockDiff = "" } = {}) => ["pr", "--task", "T-9000", "--root", root,
  "--changed", file("plugins/tdtl-team/skills/pm/scripts/foo.mjs\n"), "--lock-diff", file(lockDiff),
  "--stop-list", file("Стоп-список: «да» Ерлана не нужно.\n"), "--repo", "team-plugin", "--complexity", "простая", "--risky", file("")];
const run = (lessons, opts = {}) => main(args(mkRoot(lessons, opts), opts));
const warnings = (r) => r.out.split("\n").filter((l) => /предупрежд/i.test(l));
const lastLine = (r) => r.out.trim().split("\n").at(-1);
/** Предупреждения есть ровно по названным урокам — по строке на каждый. */
function warnsOnly(r, refs) {
  const w = warnings(r);
  assert.equal(w.length, refs.length, `предупреждений ${w.length}, ждали ${refs.length}:\n${r.out}`);
  for (const ref of refs) assert.ok(w.some((l) => l.includes(ref)), `нет предупреждения про ${ref}:\n${r.out}`);
}

const WITH_TEST = "- урок Nexus/107@1: применён — счёт по номерам своих писем; тест db/x/matrix.sql «письма p1»";
const WITH_REASON = "- урок Nexus/8@2: применён — шаг стоит до перехватчика; теста нет: порядок фраз, смотрит ревьюер";
const NOT_FIT = "- урок Nexus/9@1: не подошёл — писем задача не трогает";
const BARE = "- урок Nexus/12@1: применён — переписали тесты на свои объекты";

test("T-1890 AC-10: урок с тестом — без предупреждения; урок без теста и причины — предупреждение с номером урока", () => {
  const r = run([WITH_TEST, BARE].join("\n"));
  warnsOnly(r, ["Nexus/12@1"]);
});

test("T-1890 AC-10: урок с причиной «теста нет: …» — без предупреждения; «теста нет» без причины — предупреждение", () => {
  const empty = "- урок Nexus/13@1: применён — поправили порядок; теста нет:";
  const r = run([WITH_REASON, empty].join("\n"));
  warnsOnly(r, ["Nexus/13@1"]);
});

test("T-1890 AC-10: «не подошёл» не предупреждает; «применён» без версии, через «е» и с CRLF читается так же", () => {
  warnsOnly(run([NOT_FIT, BARE].join("\n")), ["Nexus/12@1"]);
  warnsOnly(run("урок Nexus/14: применён — поправили порядок"), ["Nexus/14"]);
  warnsOnly(run("* урок Nexus/15@1: применен — поправили порядок"), ["Nexus/15@1"]);
  warnsOnly(run([WITH_TEST, WITH_REASON, BARE, NOT_FIT].join("\n"), { eol: "\r\n" }), ["Nexus/12@1"]);
});

test("T-1890 AC-10: два пустых урока — два предупреждения, соседний с тестом не назван", () => {
  const second = "2. урок team-plugin/29@1: применён — ужали текст";
  const r = run([BARE, WITH_TEST, second].join("\n"));
  warnsOnly(r, ["Nexus/12@1", "team-plugin/29@1"]);
  assert.ok(!warnings(r).some((l) => l.includes("Nexus/107@1")));
});

test("T-1890 AC-10: предупреждение не меняет код выхода и последнюю строку — ни у чистой ветки, ни при стопе", () => {
  const clean = run(WITH_TEST), warned = run(BARE);
  warnsOnly(warned, ["Nexus/12@1"]);
  assert.equal(clean.code, 0, clean.out);
  assert.equal(warned.code, 0, warned.out);
  assert.equal(lastLine(warned), lastLine(clean));
  assert.match(lastLine(warned), /^полоса 1: ревьюер смотрит смысл/);
  assert.doesNotMatch(warned.out, /^стоп/m);
  const stopped = run(BARE, { lockDiff: `${TEST_FILE}\n` });
  assert.equal(stopped.code, 1, stopped.out);
  warnsOnly(stopped, ["Nexus/12@1"]);
  assert.match(lastLine(stopped), /^стоп: замок изменён$/);
});

test("T-1890 AC-10: настоящий запуск программы — предупреждение в выводе, код процесса 0", () => {
  const p = spawnSync(process.execPath, [join(HERE, "gate.mjs"), ...args(mkRoot(BARE))], { encoding: "utf8" });
  assert.equal(p.status, 0, p.stdout + p.stderr);
  warnsOnly({ out: p.stdout }, ["Nexus/12@1"]);
});

test("T-1890 AC-10: читаются только строки «урок …: применён» спеки — не зерно, не «урок:» и не упоминание в тексте", () => {
  const noise = [
    "урок: тест на состояние должен был это поймать — нет теста на это состояние",
    "- урок принят (урок T-9000/1): фраза — куда: specs/LESSONS.md",
    "- 6 — вызывается только из матрицы (урок 6): применён прежний порядок",
    "- строка «урок Nexus/99@1: применён» без теста даёт предупреждение",
  ].join("\n");
  warnsOnly(run([noise, BARE].join("\n")), ["Nexus/12@1"]);
  // без уроков и без спеки предупреждать не о чем; строка из зерна не в счёт
  warnsOnly(run(""), []);
  const noSpec = run(undefined, { seedExtra: `\n${BARE}\n` });
  warnsOnly(noSpec, []);
  assert.equal(noSpec.code, 0, noSpec.out);
  warnsOnly(run(BARE), ["Nexus/12@1"]);
});
