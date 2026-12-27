// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1742_day.mjs
// T-1742 (решение Ерлана 27.12.2026, пять правок после разбора суток): вредный файл, ночные вопросы, хвост волны, обходы до кода, кнопка в Орде.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (...p) => readFileSync(join(plugin, ...p), "utf8");
const dedal = (...p) => read("skills", "dedal-dev", ...p);
const all = (s, list) => { for (const x of list) assert.match(s, x); };

test("вредный файл: не блокер только при всех условиях, иначе блокер", () => {
  const r = read("agents", "reviewer.md");
  const s = r.slice(r.indexOf("**Вредный файл"), r.indexOf("**Взгляд до кода**"));
  all(s, [/верно всё/, /сервер и другие люди работают/, /ничего не исполняет/, /чужих данных не открывает/, /можно скачать, не открывая просмотр/, /не проверил — блокер/, /показан неверно без предупреждения, — блокер/]);
  assert.match(dedal("return.md"), /«Отдельной задачей: …»\*\* — не блокер: `refs\/defer\.md`/);
  all(dedal("refs", "defer.md"), [/До метки заведи задачу/, /до внешних клиентов/]);
});

test("ночной вопрос: координатор закрывает только отменимое, права и деньги — нет", () => {
  const t = dedal("tracker.md");
  assert.match(t, /^Деньги; .*доступ шире, удаление данных; секреты, боевая база; рост релиза/m);
  assert.match(t, /отмена — `refs\/defer\.md`/);
  all(dedal("refs", "defer.md"), [/22:00–08:00 Алматы/, /«Нет» — всё из первой фразы/, /права, правка тестов под замком/, /Не уверен — «нет»/, /Утверждением PR он не служит/]);
});

test("хвост волны: файл назван в п.9, условия и порядок на месте", () => {
  const w = dedal("wave.md");
  assert.match(w.slice(w.indexOf("**9. PR в ветку волны"), w.indexOf("**10. ")), /одна держит волну — `refs\/parts\.md`/);
  const p = dedal("refs", "parts.md");
  all(p.slice(p.indexOf("## Хвост не держит волну")), [/верно всё/, /остаток не про доступ, вход, деньги/, /от этой задачи не зависит/, /Последняя волна релиза хвост не отдаёт/, /Не уверен хоть в одном — волна ждёт/, /сначала узлу N\+1 добавляешь задачу, потом у узла N убираешь/, /вердикт на новую голову/]);
});

test("обходы защиты — до кода: шаг в task.md, задание ревьюеру, проверка PR не отменена", () => {
  const t = dedal("task.md");
  assert.match(t.slice(t.indexOf("**6. Тесты до кода**"), t.indexOf("**7. Код**")), /`refs\/before-code\.md`/);
  all(dedal("refs", "before-code.md"), [/Один раз, не кругами/, /под новым замком/, /а не вместо проверки/]);
  all(read("agents", "reviewer.md"), [/\*\*Взгляд до кода\*\*/, /один человек за двоих/, /вернулись к прежним/]);
});

test("Орда: проверка и кнопка — на готовом PR, черновик ждёт", () => {
  assert.match(dedal("tradelab-orda.md"), /черновик ждёт, пока его не снимешь/);
});
