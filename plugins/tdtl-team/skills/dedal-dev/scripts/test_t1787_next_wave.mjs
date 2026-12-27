// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1787_next_wave.mjs
// T-1787 (решение Ерлана 27.12.2026): следующая волна от ветки предыдущей, потолок на задачу, одно решение на два продукта.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(here, f), "utf8");

test("ветка следующей волны: от предыдущей, подтянуть перед каждой задачей, в main — по порядку", () => {
  assert.match(read("wave.md"), /\*\*8\. Ветка\*\*[^\n]*`refs\/next-wave\.md`/);
  const s = read("refs/next-wave.md");
  assert.match(s, /merge-base --is-ancestor origin\/wave\/<N> origin\/wave\/<N\+1>/);
  assert.match(s, /Без этого задачу не начинаешь/);
  assert.match(s, /PR волны N\+1 открываешь только после слияния волны N в `main`/);
});

test("потолок: доступ, деньги, данные, сервер и «Готово, когда» держат на любом круге — в навыке и у ревьюера", () => {
  assert.match(read("return.md"), /\*\*Предел\*\*[^\n]*`refs\/ceiling\.md`/);
  const c = read("refs/ceiling.md"), r = read("../../agents/reviewer.md");
  const own = r.split("\n").find((l) => l.startsWith("**Потолок**"));
  assert.ok(own, "ревьюер знает потолок");
  for (const w of [/доступ, вход, права, чужие данные/, /деньги/, /потеря или порча данных/, /сервер падает/, /«Готово, когда» не выполнен/, /замок тестов, правки проверок, секреты/]) { assert.match(c, w); assert.match(own, w); }
  assert.match(own, /Сомневаешься[^.]*— блокер/);
  assert.match(c, /После пятого круга с блокером — остановка/);
  assert.match(c, /меняет права, состав или принятый тест — Q-… сразу/);
});

test("два продукта: образцы читают до тестов", () => {
  assert.match(read("refs/one-session.md"), /`both-products\.md`/);
  assert.match(read("refs/both-products.md"), /T-1651[^\n]*T-1689/);
});
