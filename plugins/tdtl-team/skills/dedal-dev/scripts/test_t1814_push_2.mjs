// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1814_push_2.mjs
// T-1814, ревьюер круг 1: запуск после обрыва начинает с п.7 «Код» и файл п.6 не читает — отправка ветки должна быть видна с п.7.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const skill = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(skill, f), "utf8");
const line = (head) => {
  const l = read("task.md").split("\n").find((x) => x.startsWith(head));
  assert.ok(l, `нет строки ${head} в task.md`);
  return l;
};

test("T-1814 AC-2: на шаге «Код» названа отправка ветки и где правило — продолжение оборванной задачи начинает отсюда", () => {
  const code = line("**7. Код**");
  assert.match(code, /пуш|отправ/i, "в п.7 нет ни слова об отправке");
  assert.match(code, /refs\/one-session\.md|п\.\s?6(?![\dа-я])/, "в п.7 нет ссылки на refs/one-session.md или п.6");
  // ссылка «п.6» должна довести до самого правила
  assert.match(line("**6."), /refs\/one-session\.md/);
  assert.match(read("refs/one-session.md"), /^## Отправка ветки до PR/m);
});
