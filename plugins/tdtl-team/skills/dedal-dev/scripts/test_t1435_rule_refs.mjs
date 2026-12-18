// T-1435 (волна 7, часть 4): навыки держат номера правил, а не их текст (СП-195).
// refs/rules.md — номера по каждому файлу навыка; start.md зовёт выборку роли (СП-206) и ссылается на refs/rules.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dir, f), "utf8");
const R = read("refs/rules.md");
const rows = Object.fromEntries(
  [...R.matchAll(/^\| `([^`]+\.md)` \| ([^|]+) \|$/gm)].map((m) => [m[1], m[2].trim()]),
);

test("AC-1: start.md ведёт к refs/rules.md, там — выборка правил роли (СП-206)", () => {
  const s = read("start.md");
  assert.match(s, /`refs\/rules\.md`, СП-206/);
  assert.match(R, /`get_rules` `env: ФАБ`, `role: ФАБ\.ведущий` \(СП-206\)/);
});

test("AC-2: у каждого файла навыка (кроме самой таблицы) — строка с номерами СП-", () => {
  const files = readdirSync(dir).filter((f) => f.endsWith(".md"));
  for (const f of files) {
    assert.ok(rows[f], `нет строки для ${f}`);
    assert.match(rows[f], /^СП-\d+(, СП-\d+)*$/, `${f}: только номера через запятую`);
  }
  for (const f of Object.keys(rows)) assert.ok(files.includes(f), `строка для несуществующего ${f}`);
});

test("AC-3: номера в пределах реестра (СП-1…СП-294 на 0.9.6), без повторов в строке", () => {
  for (const [f, cell] of Object.entries(rows)) {
    const n = cell.split(", ").map((x) => Number(x.slice(3)));
    assert.equal(new Set(n).size, n.length, `${f}: повтор`);
    for (const x of n) assert.ok(x >= 1 && x <= 294, `${f}: СП-${x}`);
  }
});

test("AC-4: текста правил в таблице нет — строка таблицы короче 200 знаков", () => {
  for (const line of R.split("\n").filter((l) => l.startsWith("| `"))) assert.ok(line.length < 200, line);
});
