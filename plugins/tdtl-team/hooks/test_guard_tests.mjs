// node plugins/tdtl-team/hooks/test_guard_tests.mjs
// T-1140 п.14: хук плагина — правку готового замка тестов и добавление .skip/.only не пускает.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const hook = join(dirname(fileURLToPath(import.meta.url)), "guard-tests.mjs");
const repo = mkdtempSync(join(tmpdir(), "guard-"));
const git = (...a) => execFileSync("git", ["-C", repo, ...a], { stdio: "pipe" });
git("init", "-q"); git("remote", "add", "origin", "https://github.com/TDTL-projects/tradelab-app"); git("config", "user.email", "t@example.kz"); git("config", "user.name", "t");
mkdirSync(join(repo, "specs/T-0001"), { recursive: true });
writeFileSync(join(repo, "specs/T-0001/tests.lock"), "e2e/a.spec.ts\n");
mkdirSync(join(repo, "e2e")); writeFileSync(join(repo, "e2e/a.spec.ts"), "test('a', () => {});\n");
git("add", "-A"); git("commit", "-qm", "init");

const run = (tool, input, cwd = repo) => spawnSync("node", [hook], { input: JSON.stringify({ tool_name: tool, tool_input: input, cwd }), encoding: "utf8" });
const denied = (r) => r.status === 2;

test("T-1140 п.14: правка закоммиченного замка — нельзя", () => {
  assert.ok(denied(run("Edit", { file_path: join(repo, "specs/T-0001/tests.lock"), old_string: "e2e", new_string: "x" })));
  assert.ok(denied(run("Write", { file_path: join(repo, "specs/T-0001/tests.lock"), content: "" })));
  assert.ok(denied(run("Write", { file_path: "specs/T-0001/tests.lock", content: "" })), "относительный путь");
});

test("T-1140 п.14: новый замок (ещё не в git) — можно", () => {
  assert.equal(run("Write", { file_path: join(repo, "specs/T-0002/tests.lock"), content: "x\n" }).status, 0);
  assert.equal(run("Write", { file_path: join(repo, "specs/T-0001/tests-2.lock"), content: "x\n" }).status, 0);
});

test("T-1140 п.14: добавить .skip или .only — нельзя", () => {
  for (const s of ["test.skip('a', () => {})", "it.only('a'", "describe.only(", "test.describe.skip(", "Deno.test.only(", "  it.skip ('b'"]) {
    assert.ok(denied(run("Edit", { file_path: join(repo, "e2e/a.spec.ts"), old_string: "test('a'", new_string: s })), s);
  }
  assert.ok(denied(run("Write", { file_path: join(repo, "e2e/b.test.ts"), content: "it.only('x', () => {})" })));
  assert.ok(denied(run("MultiEdit", { file_path: join(repo, "e2e/a.spec.ts"), edits: [{ old_string: "a", new_string: "b" }, { old_string: "test(", new_string: "test.skip(" }] })));
  assert.equal(run("Edit", { file_path: join(repo, "scripts/x_test.py"), old_string: "x", new_string: "@pytest.mark.skip\ndef test_x(): pass" }).status, 0, "python — не трогаем");
});

test("T-1140 п.14: .skip/.only уже было в старом тексте — правку рядом не держим", () => {
  assert.equal(run("Edit", { file_path: join(repo, "e2e/a.spec.ts"), old_string: "it.skip('old'); x", new_string: "it.skip('old'); y" }).status, 0);
});

test("T-1140 п.14: обычные правки, не тесты и вне git — можно", () => {
  assert.equal(run("Edit", { file_path: join(repo, "e2e/a.spec.ts"), old_string: "test('a'", new_string: "test('b'" }).status, 0);
  assert.equal(run("Write", { file_path: join(repo, "src/x.ts"), content: "const only = list.only(x); arr.skip(1);" }).status, 0, "не тестовый файл");
  assert.equal(run("Write", { file_path: join(tmpdir(), "free.lock"), content: "" }).status, 0);
  assert.equal(run("Read", { file_path: join(repo, "specs/T-0001/tests.lock") }).status, 0);
  assert.equal(spawnSync("node", [hook], { input: "не json", encoding: "utf8" }).status, 0, "сломанный ввод — не мешаем");
});

test("T-1140 п.14: условный пропуск Playwright (test.skip(условие, причина)) — можно, это разрешено стоп-списком tradelab-app", () => {
  for (const s of [
    `test.skip(info.project.name !== "desktop", "только десктоп");`,
    `  test.skip(({ browserName }) => browserName !== "chromium", "только chromium");`,
    `test.skip(!process.env.STAND, 'нет стенда')`,
  ]) {
    assert.equal(run("Edit", { file_path: join(repo, "e2e/a.spec.ts"), old_string: "test('a'", new_string: s + "\ntest('a'" }).status, 0, s);
  }
  assert.ok(denied(run("Edit", { file_path: join(repo, "e2e/a.spec.ts"), old_string: "x", new_string: "  test.skip();" })), "test.skip() без условия — нельзя");
});

test("T-1140 п.14: .only( / .skip( внутри строки-примера — не вызов, можно", () => {
  assert.equal(run("Edit", { file_path: join(repo, "e2e/a.spec.ts"), old_string: "x", new_string: `  const diff = "+  it.only('x', () => {})";` }).status, 0);
  assert.equal(run("Edit", { file_path: join(repo, "e2e/a.spec.ts"), old_string: "x", new_string: `  expect(out).toMatch(/test\\.skip\\('/);` }).status, 0);
});

test("T-1140 п.14: Write поверх файла, где .skip уже был, — сравнивается со старым текстом на диске", () => {
  writeFileSync(join(repo, "e2e/c.spec.ts"), "test.skip('old', () => {});\n");
  assert.equal(run("Write", { file_path: join(repo, "e2e/c.spec.ts"), content: "test.skip('old', () => {});\ntest('new', () => {});\n" }).status, 0);
  assert.ok(denied(run("Write", { file_path: join(repo, "e2e/c.spec.ts"), content: "test.skip('old', () => {});\ntest.skip('new', () => {});\n" })));
});

test("T-1140 п.14: замена .skip на .only — нельзя (считаются порознь)", () => {
  assert.ok(denied(run("Edit", { file_path: join(repo, "e2e/a.spec.ts"), old_string: "test.skip('a'", new_string: "test.only('a'" })));
});

test("T-1140 п.14: условный пропуск в несколько строк — можно, название на следующей строке — нельзя", () => {
  assert.equal(run("Edit", { file_path: join(repo, "e2e/a.spec.ts"), old_string: "x", new_string: "    test.skip(\n      info.project.name !== \"desktop\",\n      \"только десктоп\",\n    );" }).status, 0);
  assert.ok(denied(run("Edit", { file_path: join(repo, "e2e/a.spec.ts"), old_string: "x", new_string: "  test.skip(\n    \"новый\", () => {});" })));
});

// --- T-1140: хук действует только в tradelab-app и tl-pm-demo (владелец TDTL-projects) ---
const lockInput = (r) => ({ file_path: join(r, "specs/T-0001/tests.lock"), content: "" });
const onlyInput = (r) => ({ file_path: join(r, "e2e/a.spec.ts"), content: "it.only('x', () => {})" });
// Поддельный репозиторий: .git/config с одним remote, замок «закоммичен» не нужен — проверяем через реальный git init.
function fake(url) {
  const r = mkdtempSync(join(tmpdir(), "guard-r-"));
  execFileSync("git", ["-C", r, "init", "-q"]); execFileSync("git", ["-C", r, "config", "user.email", "t@example.kz"]); execFileSync("git", ["-C", r, "config", "user.name", "t"]);
  if (url) execFileSync("git", ["-C", r, "remote", "add", "origin", url]);
  mkdirSync(join(r, "specs/T-0001"), { recursive: true }); mkdirSync(join(r, "e2e"));
  writeFileSync(join(r, "specs/T-0001/tests.lock"), "x\n"); writeFileSync(join(r, "e2e/a.spec.ts"), "x\n");
  execFileSync("git", ["-C", r, "add", "-A"]); execFileSync("git", ["-C", r, "commit", "-qm", "i"]);
  return r;
}

test("T-1140: tradelab-app и tl-pm-demo в разных видах url — хук действует", () => {
  for (const u of [
    "https://github.com/TDTL-projects/tl-pm-demo",
    "https://github.com/tdtl-projects/TL-PM-Demo.git",
    "git@github.com:TDTL-projects/tradelab-app.git",
    "ssh://git@github.com/TDTL-projects/tradelab-app",
    "http://local_proxy@127.0.0.1:41823/git/TDTL-projects/tradelab-app",
    "http://local_proxy@127.0.0.1:41823/git/TDTL-projects/tl-pm-demo.git",
  ]) {
    const r = fake(u);
    assert.ok(denied(run("Write", lockInput(r), r)), u);
    assert.ok(denied(run("Write", onlyInput(r), r)), u);
  }
});

test("T-1140: другой репозиторий (DocsSystem) — молча пропускает", () => {
  for (const u of ["https://github.com/TDTL-projects/DocsSystem", "https://github.com/other/tradelab-app", "https://github.com/TDTL-projects/tradelab-app-x"]) {
    const r = fake(u);
    for (const input of [lockInput(r), onlyInput(r)]) {
      const x = run("Write", input, r);
      assert.equal(x.status, 0, u); assert.equal(x.stderr, ""); assert.equal(x.stdout, "");
    }
  }
});

test("T-1140: нет remote, нет .git — пропускает", () => {
  const r = fake(null);
  assert.equal(run("Write", lockInput(r), r).status, 0);
  const d = mkdtempSync(join(tmpdir(), "guard-nogit-"));
  mkdirSync(join(d, "specs/T-0001"), { recursive: true });
  assert.equal(run("Write", { file_path: join(d, "specs/T-0001/tests.lock"), content: "" }, d).status, 0);
});

test("T-1140: worktree (.git — файл, commondir) — как основной репозиторий", () => {
  for (const [url, code] of [["https://github.com/TDTL-projects/tradelab-app", 2], ["https://github.com/TDTL-projects/DocsSystem", 0]]) {
    const main = fake(url);
    const wt = mkdtempSync(join(tmpdir(), "guard-wt-"));
    execFileSync("git", ["-C", main, "worktree", "add", "-q", "-b", "b" + code, wt]);
    assert.equal(run("Write", lockInput(wt), wt).status, code, url);
    assert.equal(run("Write", onlyInput(wt), wt).status, code, url);
  }
});

test("T-1140: правка через симлинк снаружи в tradelab-app — хук действует, как напрямую", () => {
  const r = fake("https://github.com/TDTL-projects/tradelab-app");
  const out = mkdtempSync(join(tmpdir(), "guard-ln-"));
  symlinkSync(r, join(out, "lnk"));
  assert.ok(denied(run("Write", { file_path: join(out, "lnk/specs/T-0001/tests.lock"), content: "" }, out)));
  symlinkSync(join(r, "e2e"), join(out, "e2e-lnk"));
  assert.ok(denied(run("Write", { file_path: join(out, "e2e-lnk/a.spec.ts"), content: "it.only('x', () => {})" }, out)));
});
