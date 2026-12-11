// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1312_fast_self.mjs
// T-1312: быстрый режим — Дедал пишет код сам, `dev-executor` по выбору; ревьюер — отдельный субагент.
// «Задача» и «волна» без изменений. Спека — specs/T-1312/spec.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dd = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dd, f), "utf8");
const section = (text, head) => {
  const i = text.indexOf(`\n## ${head}`);
  assert.ok(i >= 0, `нет раздела «${head}»`);
  const j = text.indexOf("\n## ", i + 4);
  return text.slice(i, j < 0 ? undefined : j);
};
const roles = section(read("roles.md"), "Роли");
const fast = read("fast.md");

test("T-1312 AC-1: roles.md — «Код.»: задача и волна — не сам; быстрый — сам, исполнитель когда стоит; ревьюер всегда отдельный", () => {
  assert.doesNotMatch(roles, /(^|\n)Код сам не пишешь\./);
  const p = roles.split("\n").find((l) => l.startsWith("**Код.**"));
  assert.ok(p, "нет абзаца «Код.»");
  assert.match(p, /«задача» и «волна» сам не пишешь/);
  assert.match(p, /[Вв] быстром пишешь сам/);
  assert.match(p, /исполнителя зовёшь, когда стоит:[^\n]*пачка велика[^\n]*свежий контекст/);
  assert.match(p, /[Рр]евьюер — всегда отдельный субагент: автор не проверяет своё/);
  const row = roles.split("\n").find((l) => l.startsWith("| исполнитель |"));
  assert.match(row, /в быстром — по выбору/);
  for (const f of ["task.md", "wave.md"]) assert.doesNotMatch(read(f), /пишешь сам/, f);
});

test("T-1312 AC-2: fast.md п.3 — пишешь сам, dev-executor по выбору, «исполнитель» — ты или агент, тест-повтор не меняешь и сам", () => {
  const p3 = section(fast, "3. Код — исполнитель");
  assert.match(p3, /\nПишешь сам \(`roles\.md`, «Код»\)/);
  assert.match(p3, /`dev-executor`[^\n]*по выбору/);
  assert.match(p3, /«Исполнитель» ниже — тот, кто пишет код: ты или `dev-executor`/);
  assert.match(p3, /[Рр]евьюер дважды вернул, а ты идёшь не на opus, — дальше `dev-executor` на opus/);
  assert.match(p3, /«тест-повтор <путь> не меняешь»; пишешь сам — так же не меняешь/);
  assert.doesNotMatch(p3, /\nАгент `dev-executor`, модель sonnet/);
});

test("T-1312 AC-3: fast.md п.6 — ревьюер отдельным субагентом и когда код писал ты; git diff тест-повтора на месте", () => {
  const p6 = section(fast, "6. Ревьюер");
  assert.match(p6, /Агент `reviewer`, модель opus[^\n]*отдельным субагентом и когда код писал ты: автор не проверяет своё/);
  assert.match(p6, /`git diff <хеш> HEAD -- <путь>` пуст[^\n]*не пуст — блокер/);
});

test("T-1312 AC-4: roles.md — свой коммит быстрого режима подписан моделью ведущей сессии, расход — строка «сессия»", () => {
  assert.match(roles, /свой коммит быстрого режима — модель ведущей сессии, расход — в строке «сессия» \(`cost\.md`\)/);
  assert.match(roles, /каждый коммит роли кончается строкой `Co-Authored-By: Claude <модель> <noreply@anthropic\.com>`/);
  assert.match(roles, /check-commits\.mjs/);
});
