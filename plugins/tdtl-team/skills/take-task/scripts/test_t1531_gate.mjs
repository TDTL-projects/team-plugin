// node plugins/tdtl-team/skills/take-task/scripts/test_t1531_gate.mjs
// T-1531: gate.mjs pr — название теста со списком пунктов через запятую после номера задачи засчитывается за каждый пункт.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { main } from "./gate.mjs";

const tmp = mkdtempSync(join(tmpdir(), "t1531-gate-"));
let n = 0;
const file = (text) => { const p = join(tmp, `f${n++}.txt`); writeFileSync(p, text); return p; };

const CODE = "plugins/tdtl-team/skills/pm/scripts/foo.mjs";
const testPath = (i) => `plugins/tdtl-team/skills/pm/scripts/test_foo_${i + 1}.mjs`;
const names = (...titles) => titles.map((t) => `test("${t}");\n`).join("");
const spec = (count, checks) => `# T-9000\n\n## Готово, когда\n${Array.from({ length: count }, (_, i) => `- AC-${i + 1}: пункт\n`).join("")}\n## Изменения\n- ${CODE}\n\n## Проверки\n${checks}`;
// files — тексты тестов под замками: первый — tests.lock, второй — tests-2.lock
const pr = ({ count, files, checks = "- по тесту на пункт\n" }) => {
  const root = mkdtempSync(join(tmp, "root-"));
  const dir = join(root, "specs/T-9000");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "seed.md"), "# T-9000\n");
  writeFileSync(join(dir, "spec.md"), spec(count, checks));
  files.forEach((body, i) => {
    writeFileSync(join(dir, i ? `tests-${i + 1}.lock` : "tests.lock"), `${testPath(i)}\n`);
    mkdirSync(join(root, dirname(testPath(i))), { recursive: true });
    writeFileSync(join(root, testPath(i)), body);
  });
  return main(["pr", "--task", "T-9000", "--root", root, "--changed", file(`${CODE}\n`), "--lock-diff", file(""),
    "--stop-list", file("Стоп-список: «да» Ерлана не нужно — можно сливать после зелёного CI и ревьюера.\n"),
    "--repo", "team-plugin", "--risky", file(""), "--complexity", "простая"]);
};
const noTest = (r) => [...r.out.matchAll(/^AC-(\d+) без теста$/gm)].map((m) => Number(m[1]));
const last = (r) => r.out.trim().split("\n").at(-1);
const clean = (r, count) => {
  assert.deepEqual(noTest(r), [], r.out);
  assert.match(r.out, new RegExp(`^AC ↔ тест: ок \\(${count}\\)$`, "m"));
  assert.equal(r.code, 0, r.out);
};

test("T-1531 AC-1: список пунктов в названии теста засчитывается за каждый пункт", () => {
  clean(pr({ count: 4, files: [names("T-9000 AC-1: первое", "T-9000 AC-2, AC-3, AC-4: остальные")] }), 4);
  // несколько списков, в разных замках; пробел после запятой не обязателен
  clean(pr({ count: 6, files: [names("T-9000 AC-2, AC-1: а", "T-9000 AC-3, AC-4: б"), names("T-9000 AC-5,AC-6: в")] }), 6);
});

test("T-1531 AC-2: пункт, которого нет ни в одном списке, — «без теста» и стоп", () => {
  const r = pr({ count: 5, files: [names("T-9000 AC-1: первое", "T-9000 AC-2, AC-3, AC-5: список без четвёртого")] });
  assert.deepEqual(noTest(r), [4], r.out);
  assert.equal(r.code, 1, r.out);
  assert.equal(last(r), "стоп: AC без теста");
});

test("T-1531 AC-3: чужой список, метки без номера задачи и в тексте, AC-30, перевод строки и диапазон не засчитываются", () => {
  // в каждом случае рядом настоящий список за пункты 5 и 6; ожидаемое — пункты, оставшиеся без теста
  const cases = [
    [names("T-8000 AC-2, AC-3: список другой задачи"), [1, 2, 3, 4]],
    [names("AC-2, AC-3: без номера задачи"), [1, 2, 3, 4]],
    [names("T-9000 AC-2: как в AC-3"), [1, 3, 4]],
    [names("T-9000 AC-2: AC-3, AC-4 — это уже текст"), [1, 3, 4]],
    [names("T-9000 AC-2, как в AC-3: слово внутри списка"), [1, 3, 4]],
    [names("T-9000 AC-2, AC-30: тридцатый, не третий"), [1, 3, 4]],
    [names("T-9000 AC-1, T-8000 AC-2, AC-3: смешанный список"), [2, 3, 4]],
    ["// T-9000 AC-2,\nAC-3, AC-4 — следующая строка\n", [1, 3, 4]],
    ["// T-9000 AC-2, \r\nAC-3 — следующая строка, CRLF\r\n", [1, 3, 4]],
    [names("T-9000 AC-2…AC-4: диапазон"), [1, 3, 4]],
    [names("T-9000 AC-2–4: диапазон"), [1, 3, 4]],
    [names("T-9000 AC-2...AC-4: диапазон"), [1, 3, 4]],
    [names("T-9000 AC-2-AC-4: диапазон"), [1, 3, 4]],
    [names("T-9000 AC-2, 3: число без «AC-»"), [1, 3, 4]],
    [names("T-9000 AC-2 и AC-3: не запятая"), [1, 3, 4]],
  ];
  for (const [body, missing] of cases) {
    const r = pr({ count: 6, files: [body + names("T-9000 AC-5, AC-6: настоящий список")] });
    assert.deepEqual(noTest(r), missing, `${JSON.stringify(body)}\n${r.out}`);
    assert.equal(r.code, 1, r.out);
  }
});

test("T-1531 AC-4: одиночная метка и «существующий набор» в «Проверках» работают рядом со списком, как раньше", () => {
  const checks = "- AC-2 → существующий набор целиком\n- AC-1, AC-3, AC-4, AC-5 → тесты\n";
  clean(pr({ count: 5, checks, files: [names("T-9000 AC-1: одиночная", "T-9000 AC-3 — одиночная без двоеточия", "T-9000 AC-4, AC-5: список")] }), 5);
});
