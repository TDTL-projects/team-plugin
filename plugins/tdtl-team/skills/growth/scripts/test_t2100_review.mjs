// node --test plugins/tdtl-team/skills/growth/scripts/test_t2100_review.mjs
// T-2100, блокеры ревью круга 1: правила, которые терялись при сжатии. Только чтение файлов, без сети.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const norm = (f) => readFileSync(join(dir, f), "utf8").toLowerCase().replaceAll("ё", "е").replace(/\s+/g, " ");

test("T-2100 AC-9: вариант дороже имеющихся часов или средств брать нельзя", () => {
  assert.match(norm("SKILL.md"), /(сверх|больше|дороже) имеющихся часов (или|и) средств нельзя/);
});

test("T-2100 AC-9: «записи ради записи нет» — в SKILL.md, для всех видов работы", () => {
  assert.match(norm("SKILL.md"), /записи ради записи нет/);
});

test("T-2100 AC-9: строка «поиск: …» — только в записи из поиска", () => {
  assert.match(norm("strategy.md"), /в записи из поиска[^.]{0,12}строка «поиск: <год>-w<неделя>»/);
});

test("T-2100 AC-9: ответ учтен — видно по записям и связям, а не по памяти", () => {
  assert.match(norm("SKILL.md"), /ответ уже учтен \([^)]*запис[^)]*связ[^)]*\)/);
});

test("T-2100 AC-6: программа не пустила — ту же публикацию иначе не искать", () => {
  assert.match(norm("SKILL.md"), /программа не пустила[^.]*ту же публикацию[^.]*не (отправляй|ищи)/);
});

test("T-2100 AC-4: новой записи нет — польза партнера только в ответе", () => {
  assert.match(norm("strategy.md"), /«возможный партнер: рн-…, чем полезен»[^.]*новой( записи)? нет[^.]*только в ответе/);
});
