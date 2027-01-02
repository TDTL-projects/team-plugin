// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t2244_wait_pr.mjs
// T-2244: часть 2 ждёт слияния нужного PR, а не всей чужой задачи. По «PR N: слияние» база Studio продолжает сама
// (tl-pm-demo, op_resume_waiters, миграции 0137 и 0189); со связью на задачу очередь держит часть до слияния всей задачи (op_queue_core).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const p = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "refs", "parts.md"), "utf8");
const cut = p.slice(p.indexOf("## Разрез до начала"), p.indexOf("## Хвост не держит волну"));
const line = (start) => cut.split("\n").find((l) => l.trim().startsWith(start)) ?? "";
const open = line("- **Нужен один открытый PR**");
const later = line("- **Нужен один PR, но он ещё не открыт**");
const whole = line("- **Нужна вся задача");

test("нужен один открытый PR: условия, код и ссылка ожидания, связь не возвращается", () => {
  for (const x of [/в нём или уже слито/, /не меняет ни прав, ни вида/, /Сначала смотришь PR/, /нет номера T-… — Studio его не увидит/, /код «событие другой операции»/, /`due_at` через сутки/, /Связь не возвращаешь/, /номер PR и что из него нужно/]) assert.match(open, x);
});

test("ссылка ожидания — в том виде, который понимает база", () => {
  const ref = open.match(/`wait_ref` «([^»]+)»/)[1].replace("<номер>", "115");
  assert.match(ref, /^PR\s*#?\s*\d+\s*:\s*слияние$/i);
});

test("PR ещё не открыт: срок без связи, иначе очередь не разбудит; число попыток ограничено", () => {
  for (const x of [/Связь не возвращаешь/, /код «срок»/, /через три часа/, /PR открыт: ждёшь его/, /На третий раз PR нет — последний случай/]) assert.match(later, x);
});

test("нужна вся задача или есть сомнение: прежний порядок — связь и срок", () => {
  for (const x of [/не уверен/, /возвращаешь связь части 2/, /код «срок»/, /очередь часть 2 не выдаст/]) assert.match(whole, x);
});

test("нужный код сверяется перед частью 2 в любом случае", () => {
  assert.match(line("6. Перед частью 2"), /нужного кода в ней нет — не начинаешь/);
});
