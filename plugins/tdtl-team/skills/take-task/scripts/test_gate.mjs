// node plugins/tdtl-team/skills/take-task/scripts/test_gate.mjs
// T-1200: gate.mjs — проверки полосы 1: форма зерна, замок/AC/файлы/стоп-список PR, сверка после слияния.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "./gate.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), "t1200-gate-"));
let n = 0;
const file = (text) => { const p = join(tmp, `f${n++}.txt`); writeFileSync(p, text); return p; };

// ---------- seed-form ----------
const full = (extra = "") => `# T-9000 — пример\n\n## Для разработки (Дедал)\n- Репозиторий: team-plugin\n- Техпроект: нет\n- Затрагивает: plugins/x/a.mjs\n- Меняет базу: нет\n- Правки проверок: нет\n- Спека: не нужна\n- Чем проверяется: test_a.mjs\n- Приёмка: нет\n${extra}`;
const form = (text) => main(["seed-form", file(text)]);

test("T-1200 AC-3: seed-form — полное зерно проходит (Дедал и Хугин)", () => {
  assert.equal(form(full()).code, 0);
  assert.equal(form(full().replace("(Дедал)", "(Хугин)")).code, 0);
});

test("T-1200 AC-3: seed-form — текучка без «Затрагивает» и «Чем проверяется» не проходит, названы обе строки", () => {
  const r = form(full().replace(/- Затрагивает:.*\n/, "").replace(/- Чем проверяется:.*\n/, ""));
  assert.equal(r.code, 1);
  assert.match(r.out, /Затрагивает/);
  assert.match(r.out, /Чем проверяется/);
});

test("T-1200 AC-3: seed-form — короткая форма волны: нужен «Порядок», «Затрагивает» не нужно; пустое значение = строки нет", () => {
  const wave = `## Для разработки (Дедал)\n- Репозиторий: tradelab-app\n- Техпроект: docs/waves/2026-12-w5.md, раздел 3\n- Меняет базу: да\n- Правки проверок: нет\n- Спека: нужна\n- Приёмка: да\n`;
  const r = form(wave);
  assert.equal(r.code, 1);
  assert.match(r.out, /Порядок/);
  assert.doesNotMatch(r.out, /Затрагивает|Чем проверяется/);
  assert.equal(form(wave + "- Порядок: после T-9001\n").code, 0);
  const empty = form(full().replace("- Спека: не нужна", "- Спека:   "));
  assert.equal(empty.code, 1);
  assert.match(empty.out, /Спека/);
});

test("T-1200 AC-3: seed-form — нет раздела — стоп; нет файла — код 2", () => {
  assert.equal(form("# T-9000\n\nТолько описание.\n").code, 1);
  assert.equal(main(["seed-form", join(tmp, "net-takogo")]).code, 2);
});

test("T-1200 AC-3: seed-form — зерно вида T-1166 до правки: нет «Репозиторий», «Спека», «Приёмка» — код 1 и ровно эти три имени", () => {
  const seed1166 = `# T-9166 — вымышленный пример\n\n## Для разработки (Дедал)\n- Техпроект: нет\n- Затрагивает: plugins/x/skill.md\n- Меняет базу: нет\n- Правки проверок: нет\n- Чем проверяется: ревьюер\n`;
  const r = form(seed1166);
  assert.equal(r.code, 1);
  for (const name of ["Репозиторий", "Спека", "Приёмка"]) assert.match(r.out, new RegExp(name));
  for (const name of ["Меняет базу", "Правки проверок", "Чем проверяется", "Затрагивает", "Порядок"]) assert.doesNotMatch(r.out, new RegExp(name));
});

// ---------- pr ----------
const CLEAN_STOP = "Стоп-список: «да» Ерлана не нужно — можно сливать после зелёного CI и ревьюера.\n";
const mkRoot = ({ spec, seed = "# T-9000\n\nAC-1 нет\n", locks = {}, tests = {} } = {}) => {
  const root = mkdtempSync(join(tmp, "root-"));
  mkdirSync(join(root, "specs/T-9000"), { recursive: true });
  if (spec !== undefined) writeFileSync(join(root, "specs/T-9000/spec.md"), spec);
  writeFileSync(join(root, "specs/T-9000/seed.md"), seed);
  for (const [name, body] of Object.entries(locks)) writeFileSync(join(root, "specs/T-9000", name), body);
  for (const [p, body] of Object.entries(tests)) { mkdirSync(join(root, dirname(p)), { recursive: true }); writeFileSync(join(root, p), body); }
  return root;
};
const SPEC = `# T-9000\n\n## Готово, когда\n- AC-1: первое\n- AC-2: второе\n\n## Изменения\n- plugins/tdtl-team/skills/pm/scripts/foo.mjs\n- папка plugins/tdtl-team/skills/dedal/\n\n## Проверки\n- AC-1 → test_foo.mjs\n- AC-2 → test_foo.mjs\n`;
const GOOD = () => mkRoot({
  spec: SPEC,
  locks: { "tests.lock": "plugins/tdtl-team/skills/pm/scripts/test_foo.mjs\n" },
  tests: { "plugins/tdtl-team/skills/pm/scripts/test_foo.mjs": 'test("T-9000 AC-1: a"); test("T-9000 AC-2: b");\n' },
});
const pr = (root, { changed = "plugins/tdtl-team/skills/pm/scripts/foo.mjs\n", lockDiff = "", stop = CLEAN_STOP, repo = "team-plugin", complexity = "простая", extra = [] } = {}) =>
  main(["pr", "--task", "T-9000", "--root", root, "--changed", file(changed), "--lock-diff", file(lockDiff), "--stop-list", file(stop), "--repo", repo, "--complexity", complexity, ...(repo === "team-plugin" ? ["--risky", file("")] : repo === "tradelab-app" ? ["--fast-mode", file("быстрый можно: 1 файл\n")] : []), ...extra]); // tests-4.lock: флаги обязательны
const lastLine = (r) => r.out.trim().split("\n").at(-1);

test("T-1200 AC-4: pr — чистая ветка: код 0, последняя строка — «полоса 1: ревьюер смотрит смысл»", () => {
  const r = pr(GOOD());
  assert.equal(r.code, 0, r.out);
  assert.match(lastLine(r), /^полоса 1: ревьюер смотрит смысл/);
  assert.doesNotMatch(r.out, /^стоп/m);
});

test("T-1200 AC-4: pr — замок изменён: стоп с именем файла", () => {
  const r = pr(GOOD(), { lockDiff: "plugins/tdtl-team/skills/pm/scripts/test_foo.mjs\n" });
  assert.equal(r.code, 1);
  assert.match(r.out, /замок изменён: .*test_foo\.mjs/);
  assert.match(lastLine(r), /^стоп/);
});

test("T-1200 AC-4: pr — AC без теста: стоп «AC-2 без теста»; AC-1 не называется", () => {
  const root = mkRoot({
    spec: SPEC,
    locks: { "tests.lock": "plugins/tdtl-team/skills/pm/scripts/test_foo.mjs\n" },
    tests: { "plugins/tdtl-team/skills/pm/scripts/test_foo.mjs": 'test("T-9000 AC-1: a");\n' },
  });
  const r = pr(root);
  assert.equal(r.code, 1);
  assert.match(r.out, /AC-2 без теста/);
  assert.doesNotMatch(r.out, /AC-1 без теста/);
});

test("T-1200 AC-4: pr — тест в файле из второго замка (tests-2.lock) засчитывается; AC из зерна, когда спеки нет", () => {
  const root = mkRoot({
    seed: "# T-9000\n\n## Готово, когда\n- AC-1: x\n- AC-2: y\n",
    locks: { "tests.lock": "a/test_a.mjs\n", "tests-2.lock": "a/test_b.mjs\n" },
    tests: { "a/test_a.mjs": 'test("T-9000 AC-1: a");\n', "a/test_b.mjs": 'test("T-9000 AC-2: b");\n' },
  });
  assert.equal(pr(root, { changed: "a/test_a.mjs\n" }).code, 0);
  const root2 = mkRoot({ seed: "# T-9000\n\n## Готово, когда\n- AC-1: x\n- AC-2: y\n", locks: { "tests.lock": "a/test_a.mjs\n" }, tests: { "a/test_a.mjs": 'test("T-9000 AC-1: a");\n' } });
  const r = pr(root2, { changed: "a/test_a.mjs\n" });
  assert.equal(r.code, 1);
  assert.match(r.out, /AC-2 без теста/);
});

test("T-1200 AC-4: pr — AC, у которого в «Проверках» сказано «существующий набор», тест не требует", () => {
  const spec = SPEC.replace("- AC-2 → test_foo.mjs", "- AC-2 → существующий набор целиком");
  const root = mkRoot({
    spec,
    locks: { "tests.lock": "plugins/tdtl-team/skills/pm/scripts/test_foo.mjs\n" },
    tests: { "plugins/tdtl-team/skills/pm/scripts/test_foo.mjs": 'test("T-9000 AC-1: a");\n' },
  });
  assert.equal(pr(root).code, 0);
});

test("T-1200 AC-4: pr — файл вне спеки называется строкой «вне спеки: …», но не останавливает; файл в названной папке, specs/ и версия не в счёт", () => {
  const changed = ["plugins/tdtl-team/skills/pm/scripts/foo.mjs", "plugins/tdtl-team/skills/dedal/SKILL.md", "specs/T-9000/spec.md",
    "plugins/tdtl-team/.claude-plugin/plugin.json", "plugins/tdtl-team/skills/pm/scripts/test_foo.mjs", "docs/stranger.md"].join("\n") + "\n";
  const r = pr(GOOD(), { changed });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /вне спеки: .*docs\/stranger\.md/);
  assert.doesNotMatch(r.out, /вне спеки: [^\n]*(dedal\/SKILL|specs\/T-9000|plugin\.json|test_foo|foo\.mjs)/);
});

test("T-1200 AC-4: pr — правка проверок (полоса 2) останавливает: «нужен проверяющий линии»", () => {
  const r = pr(GOOD(), { changed: "plugins/tdtl-team/skills/take-task/SKILL.md\n" });
  assert.equal(r.code, 1);
  assert.match(lastLine(r), /^стоп.*нужен проверяющий линии/);
  const r2 = pr(GOOD(), { repo: "tradelab-app", stop: "Нужен вердикт проверяющего — правки проверок, слияние после записи «проверка не ослаблена»:\n  scripts/stop-list.sh\n" });
  assert.equal(r2.code, 1);
  assert.match(lastLine(r2), /нужен проверяющий линии/);
});

test("T-1200 AC-4: pr — полоса 3 останавливает: «нужно «да» владельца линии»", () => {
  const r = pr(GOOD(), { changed: "plugins/tdtl-team/skills/asterion/SKILL.md\n" });
  assert.equal(r.code, 1);
  assert.match(lastLine(r), /^стоп.*нужно «да» владельца линии/);
});

test("T-1200 AC-4: pr — сложность не «простая» не даёт полосу 1; нет файла замка/входа — код 2", () => {
  const r = pr(GOOD(), { complexity: "сложная" });
  assert.equal(r.code, 1);
  assert.match(lastLine(r), /^стоп/);
  assert.equal(main(["pr", "--task", "T-9000", "--root", GOOD(), "--changed", join(tmp, "net-takogo"), "--lock-diff", file(""), "--stop-list", file(CLEAN_STOP), "--repo", "team-plugin", "--complexity", "простая"]).code, 2);
});

// ---------- after-merge ----------
const T1 = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
const T2 = "0123456789abcdef0123456789abcdef01234567";

test("T-1200 AC-5: after-merge — равные деревья: «слито то, что проверено», код 0; разные — код 1; нет id — код 2", () => {
  const ok = main(["after-merge", "--merged-tree", T1, "--expected-tree", T1]);
  assert.equal(ok.code, 0);
  assert.match(ok.out, /слито то, что проверено/);
  const bad = main(["after-merge", "--merged-tree", T1, "--expected-tree", T2]);
  assert.equal(bad.code, 1);
  assert.doesNotMatch(bad.out, /слито то, что проверено/);
  assert.equal(main(["after-merge", "--merged-tree", T1]).code, 2);
});

// ---------- безопасность ----------
test("T-1200 AC-6: gate.mjs без внешних команд, сети и удаления файлов", () => {
  const src = readFileSync(join(HERE, "gate.mjs"), "utf8");
  assert.doesNotMatch(src, /child_process|node:(https?|net|dgram|tls)\b|from\s+["'](https?|net)["']|\bfetch\s*\(|unlink|\brm\b|rmSync|rmdir/);
});
