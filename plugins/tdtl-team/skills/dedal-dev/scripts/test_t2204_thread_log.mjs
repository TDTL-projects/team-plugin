// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t2204_thread_log.mjs
// T-2204 AC-3: прошлый итог треда записан так, что сторож журнала его не закроет и прибавку можно посчитать. Спека — specs/T-2204/spec.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const t = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "refs", "thread-cost.md"), "utf8");
test("T-2204 AC-3: образец строки — цена и оба числа кэша, без семи цифр подряд и без знака доллара", () => {
  const sample = t.match(/«(Расход треда на [^»]+)»/)?.[1] ?? "";
  for (const re of [/цена \d+\.\d\d/, /чтение кэша \d{1,3}( \d{3})+/, /запись кэша \d{1,3}( \d{3})+/]) assert.match(sample, re);
  assert.doesNotMatch(sample, /\d{7}|\$/);
  assert.match(t, /Тысячи — через пробел, без знака доллара/);
});
test("T-2204 AC-3: первая запись тоже не длиннее суток", () => {
  assert.match(t.split("\n").find((l) => l.includes("**Первая запись за сессию**")), /не длиннее суток/);
});
