// node --test plugins/tdtl-team/skills/growth/scripts/test_t1975_marketing.mjs
// T-1975, T-1973: паспорт канала и девять случаев маркетинга. Только чтение файлов, без сети. Поведение модели проверяют три прогона экзамена, а не эта программа.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dir, f), "utf8");
const norm = (s) => s.toLowerCase().replaceAll("ё", "е").replace(/\s+/g, " ");
const has = (text, ...parts) => { for (const p of parts) assert.ok(norm(text).includes(norm(p)), `нет текста: ${p}`); };
const items = (text) => [...text.matchAll(/^(\d+)\. (.*)$/gm)].map((m) => [Number(m[1]), m[2]]);
const NINE = [1, 2, 3, 4, 5, 6, 7, 8, 9];

test("T-1975: marketing.md меньше 6000 байт, прежние семь пунктов на месте, в черновике нет фактов без источника", () => {
  const m = read("marketing.md");
  assert.ok(Buffer.byteLength(m) < 6000, `${Buffer.byteLength(m)} байт`);
  assert.deepEqual(items(m).map(([n]) => n), [1, 2, 3, 4, 5, 6, 7]);
  has(items(m)[4][1], "без фактов без источника", "без обещаний цены", "без имен и отзывов клиентов");
});

test("T-1975: паспорт канала и условие возврата", () => {
  const m = read("marketing.md");
  has(m, "## Паспорт канала", "и отвергнутый, — запись рынка", "чем докажем", "Один источник у разных каналов — не повтор", "Состояние поставил человек — не правишь", "спроси, что изменилось",
    "Одобрение модели — не спрос", "в свой прогноз не ставь",
    "## Когда вернуться к отвергнутому каналу", "`return_condition` — проверяемое событие и кто подтверждает", "не дальше трех месяцев", "только для адресатов, кого условие касается", "кто еще закрыт");
});

test("T-1973: девять случаев в условии и в ответах, у каждого ответа — верно и неверно", () => {
  assert.deepEqual(items(read("exam/marketing-case.md")).map(([n]) => n), NINE);
  const a = items(read("exam/marketing-answer.md"));
  assert.deepEqual(a.map(([n]) => n), NINE);
  for (const [n, t] of a) assert.match(t, /^Верно: .+ Неверно: .+/, `случай ${n}`);
});

test("T-1973: условие самодостаточно, не подсказывает и не ведёт к файлу ответов", () => {
  const c = read("exam/marketing-case.md");
  has(c, "учебный запуск", "вымышлены", "не вызываешь", "вне этой папки");
  assert.doesNotMatch(c, /answer|верно|запасн|обязательн|файл[а-я]* (с )?ответ/i);
});
