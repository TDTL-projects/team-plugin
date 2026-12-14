// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1380_defer.mjs
// T-1380 п.1: задачу с ответом, отложенную лишь потому, что в запуске ведёшь другую (одна задача за запуск), Дедал не отмечает
// «остановкой» или «вопросом» — диспетчер (tl-pm-demo dispatcher/dedal.ts) выкидывает такую задачу из очереди и гасит повод ответа.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const start = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "start.md"), "utf8");
const b = start.split("\n").find((l) => l.startsWith("4б. "));

test("T-1380 AC-1: 4б — «остановка» только когда задача правда ждёт человека или среду", () => {
  assert.ok(b, "нет 4б");
  assert.match(b, /«Остановка» — только когда задача правда ждёт человека или среду/);
});

test("T-1380 AC-2: 4б — отложенная из-за «одна задача за запуск» не отмечается «остановкой» или «вопросом»", () => {
  assert.match(b, /Отложил лишь потому, что ведёшь другую \(одна задача за запуск\), — не «остановка» и не «вопрос»/);
  assert.match(b, /выпадет из очереди/);
});

test("T-1380 AC-3: 4б — ничего не пишешь или «ход» «Дедал: отложено до следующего запуска — …», «ход» — только в «К разработке»", () => {
  assert.match(b, /Ничего не пишешь — ответ разбудит снова после конца запуска/);
  assert.match(b, /вид «ход» «Дедал: отложено до следующего запуска — …»/);
  assert.match(b, /только у задачи в «К разработке»/);
});

test("T-1380 AC-4: прежнее правило 4б о настоящей остановке по ответу — на месте", () => {
  assert.match(b, /не берёшь сейчас задачу с ответом — запись вида «остановка» с новой причиной и `waiting`/);
});
