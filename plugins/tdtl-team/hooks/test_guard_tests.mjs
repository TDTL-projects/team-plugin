// node plugins/tdtl-team/hooks/test_guard_tests.mjs
// T-1140 п.14: хук плагина — правку готового замка тестов и добавление .skip/.only не пускает.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const hook = join(dirname(fileURLToPath(import.meta.url)), "guard-tests.mjs");
const repo = mkdtempSync(join(tmpdir(), "guard-"));
const git = (...a) => execFileSync("git", ["-C", repo, ...a], { stdio: "pipe" });
git("init", "-q"); git("config", "user.email", "t@example.kz"); git("config", "user.name", "t");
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
