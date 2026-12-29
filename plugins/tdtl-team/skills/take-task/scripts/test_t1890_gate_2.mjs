// node plugins/tdtl-team/skills/take-task/scripts/test_t1890_gate_2.mjs
// T-1890, блокер ревьюера круга 1: у части уроков нет номера (tl-pm-demo «- T-1007 (03.12): …», specs/T-xxxx/lessons.md).
// Назван способ их назвать («T-1007.2»), и программа такие строки читает.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { bareLessons } from "./gate.mjs";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const specTests = () => readFileSync(join(plugin, "agents/spec-tests.md"), "utf8");

test("T-1890 AC-10: пункт без номера без теста и причины — предупреждение", () => {
  assert.deepEqual(bareLessons("- урок tl-pm-demo/T-1007.2@1: применён — поправили"), ["tl-pm-demo/T-1007.2@1"]);
  assert.deepEqual(bareLessons("- урок tl-pm-demo/T-1028@1: применён — поправили"), ["tl-pm-demo/T-1028@1"]);
  assert.deepEqual(bareLessons("- урок Nexus/T-1140.1: применён — поправили"), ["Nexus/T-1140.1"]);
});

test("T-1890 AC-10: пункт без номера с тестом или причиной — без предупреждения, «не подошёл» тоже", () => {
  assert.deepEqual(bareLessons([
    "- урок tl-pm-demo/T-1007.2@1: применён — поправили; тест tests/frame.spec.js «сброс»",
    "- урок tl-pm-demo/T-1007.3@1: применён — поправили; теста нет: порядок слов",
    "- урок tl-pm-demo/T-1007.1@1: не подошёл — раздела задача не трогает",
  ].join("\n")), []);
});

test("T-1890 AC-6: у пункта без номера номер — «T-xxxx.N» по счёту пунктов этой задачи в файле", () => {
  const t = specTests();
  const i = t.indexOf("## Строки об уроках"), j = t.indexOf("\n## ", i + 4);
  const sec = t.slice(i, j);
  const rule = sec.split("\n").find((l) => /без номера/i.test(l) && l.includes("T-1007.2"));
  assert.ok(rule, "spec-tests.md: не сказано, что пишут вместо номера");
  assert.match(rule, /второй пункт/i);
  assert.match(rule, /по счёту|сверху/i);
  assert.match(rule, /раздел|заголов/i, "пункты под заголовком «## T-…» без своей метки тоже должны находиться");
  assert.match(sec, /specs\/T-xxxx\/lessons\.md[^\n]*T-xxxx\.N/, "пункты файла задачи волны — по задаче файла");
});
