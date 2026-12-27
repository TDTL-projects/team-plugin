// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1742_split_before.mjs
// T-1742 (решение Ерлана 27.12.2026, «Да, пересобрать обе»): разрез задачи до начала — условия и порядок, чтобы часть 2 не потерялась.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const skill = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (...p) => readFileSync(join(skill, ...p), "utf8");
const p = read("refs", "parts.md");
const s = p.slice(p.indexOf("## Разрез до начала"), p.indexOf("## Хвост не держит волну"));

test("разрез до начала: все условия на месте", () => {
  for (const x of [/когда верно всё/, /Ерлан разрешил/, /заглушек, пустых вкладок/, /новой задачи под часть 2 не заводишь/, /деньги, доступ или подачу/, /только после его ответа/]) assert.match(s, x);
});

test("разрез до начала: вердикт, пометка части, участок и ожидание", () => {
  for (const x of [/У «Предложена»[^\n]*на новую версию/, /«Часть 1 из 2»/, /Пустой список и `null` не ставишь/, /`wait_ref`/, /`resume_point`/, /нужного кода в ней нет — не начинаешь/, /только после части 2/]) assert.match(s, x);
  assert.match(read("refs", "ceiling.md"), /PR «Часть N из M» — и в волне, и вне её/);
});
