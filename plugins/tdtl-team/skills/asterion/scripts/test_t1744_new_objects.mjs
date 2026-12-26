// node --test plugins/tdtl-team/skills/asterion/scripts/test_t1744_new_objects.mjs
// T-1744, D-0221 п. 5: право на новый объект волны проверяет Астерион, кнопка — только где шире доступ к тому, что уже было.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const s = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "2-checks-in-pr.md"), "utf8");
const from = s.indexOf("**Право на новый объект волны**");
const part = s.slice(from, s.indexOf("**PR вносит урок**"));

test("исключение стоит сразу после общего правила о кнопке и ссылается на решение", () => {
  assert.ok(from > s.indexOf("проси её сам: `request_approval` вида Ф1"));
  assert.match(part, /D-0221 п\. 5, СП-345/);
  assert.match(part, /Волна утверждённого релиза/);
  assert.match(part, /кнопку не просишь/);
});

test("все три условия на месте, иначе Ф1", () => {
  assert.match(part, /нужны все/);
  assert.match(part, /- объект появился в этой волне: в `main` его нет/);
  assert.match(part, /- через него никто новый не увидит и не изменит данные, которые были до волны/);
  assert.match(part, /- не меняются вход, ключи, права и роли на прежние объекты/);
  assert.match(part, /Хоть одно не так или не ясно — просишь Ф1/);
});

test("право всё равно названо в вердикте, лишнее право — возврат", () => {
  assert.match(part, /«права: <кто> получает <что>, новый объект волны, кнопка не нужна»/);
  assert.match(part, /Лишнее право на новый объект[^\n]*«ослаблена»/);
});
