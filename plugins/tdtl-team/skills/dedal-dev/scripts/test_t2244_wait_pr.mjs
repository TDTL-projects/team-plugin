// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t2244_wait_pr.mjs
// T-2244: часть 2 ждёт слияния нужного PR, а не всей чужой задачи. По «PR N: слияние» база Studio продолжает сама
// (tl-pm-demo, миграция 0137, op_resume_waiters), по «T-… слита» — нет, только по сроку.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const p = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "refs", "parts.md"), "utf8");
const cut = p.slice(p.indexOf("## Разрез до начала"), p.indexOf("## Хвост не держит волну"));
const line = (start) => cut.split("\n").find((l) => l.trim().startsWith(start)) ?? "";
const one = line("- **Нужен один PR**");
const other = line("- **PR ещё не открыт");

test("нужен один открытый PR: условия, код и ссылка ожидания, связь не возвращается", () => {
  for (const x of [/открыт в ветку волны/, /в нём или уже слито/, /не меняет ни прав, ни вида/, /код «событие другой операции»/, /Связь не возвращаешь/, /номер PR и что из него нужно/, /смотришь, слит ли/]) assert.match(one, x);
});

test("ссылка ожидания — в том виде, который понимает база", () => {
  const ref = one.match(/`wait_ref` «([^»]+)»/)[1].replace("<номер>", "115");
  assert.match(ref, /^PR\s*#?\s*\d+\s*:\s*слияние$/i);
});

test("PR не открыт или есть сомнение: прежний порядок — связь и срок", () => {
  for (const x of [/не уверен/, /возвращаешь связь части 2/, /код «срок»/, /через три часа/, /только по сроку/]) assert.match(other, x);
});

test("Studio не обещана там, где её реакции нет; код проверяется перед частью 2 в любом случае", () => {
  assert.doesNotMatch(cut, /Studio продолжит, когда та задача слита/);
  assert.match(line("6. Перед частью 2"), /нужного кода в ней нет — не начинаешь/);
});
