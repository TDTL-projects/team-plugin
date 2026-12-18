// T-1435 круг 1: таблица номеров читается по случаю, а не в каждом запуске (бюджет чтения);
// расхождения навыка с правилами названы номерами, СП-206 среди них, пока Ерлан не решил про выборку при запуске.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dir, f), "utf8");
const R = read("refs/rules.md");

test("AC-5: start.md открывает таблицу только при споре о правиле", () => {
  assert.match(read("start.md"), /спор о правиле: `refs\/rules\.md`, СП-206/);
  assert.match(R, /Выборку при запуске .* пока не берёшь/);
});

test("AC-6: раздел «Расхождения навыка с правилами» — строки «- СП-N — …», в нём СП-206, СП-5, СП-16, СП-38", () => {
  const i = R.indexOf("## Расхождения навыка с правилами");
  assert.ok(i > 0);
  const lines = R.slice(i).split("\n").filter((l) => l.startsWith("- "));
  assert.ok(lines.length >= 4);
  for (const l of lines) assert.match(l, /^- СП-\d+ — /);
  for (const n of ["СП-206", "СП-5", "СП-16", "СП-38"]) assert.ok(lines.some((l) => l.startsWith(`- ${n} — `)), n);
});
