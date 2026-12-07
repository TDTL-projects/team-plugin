// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1140_short.mjs
// T-1140 п.11 (D-0136): короткие запуски — одна задача (в волне — одна цепочка) за запуск, запись, конец запуска, диспетчер будит снова;
// расход — строкой «сессия» после каждой задачи; «запуск начат» — сразу после паузы, до шагов 4а–4д.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(here, f), "utf8");

test("T-1140 п.11: короткий запуск — одна задача или одна цепочка, потом конец запуска", () => {
  const s = read("start.md");
  assert.match(s, /\*\*Короткий запуск\*\* \(D-0136/);
  assert.match(s, /одна задача за запуск \(в волне — одна цепочка[;)]/);
  assert.match(s, /следующую задачу не берёшь — «Дедал: запуск закончен — …», диспетчер разбудит снова/);
  assert.match(read("SKILL.md"), /Короткий запуск/, "ядро называет правило");
  assert.match(read("wave.md"), /одна цепочка за запуск/);
});

test("T-1140 п.11: расход — после каждой задачи (строка «сессия» конца запуска)", () => {
  assert.match(read("cost.md"), /после каждой задачи/);
});

test("T-1140 п.12: «запуск начат» — на задачу, которую ведёшь, как только выбрал; не на задачу повода и не на ждущую ответа", () => {
  const s = read("start.md");
  assert.doesNotMatch(s, /4\.1\. \*\*Запуск начат\*\*/, "отдельного шага до 4а нет: ранний выход и ready_seed ломались");
  assert.match(s, /«Запуск начат» \(шаг 7\) — на задачу, которую ведёшь, как только её выбрал/);
  assert.match(s, /не на задачу повода, которую не берёшь, и не на задачу, где твоя последняя запись — «остановка» или «вопрос» без ответа/);
  assert.match(s, /повторит запуск/);
  assert.match(s, /Не вёл ни одной задачи — «запуск начат» не пишешь/);
});

test("T-1140 п.11: расход — последним, после записи конца запуска; быстрый режим — одна пачка за запуск", () => {
  assert.match(read("start.md"), /конец запуска, потом строка расхода/);
  const f = read("fast.md");
  assert.match(f, /одна пачка за запуск/);
  assert.doesNotMatch(f, /Следующая пачка — снова с паузы/);
});

test("T-1140 п.13: ядро по-прежнему до 10 КБ", () => {
  assert.ok(Buffer.byteLength(read("SKILL.md")) <= 10240);
});
