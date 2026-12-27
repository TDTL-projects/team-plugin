// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1742_parts.mjs
// T-1742 (решение Ерлана 26.12.2026, карточка «Да, все три»): сосед по волне ждёт только нужную часть; ревьюер проверяет все пути к защите сразу.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (...p) => readFileSync(join(plugin, ...p), "utf8");

test("задача частями: файл назван в п.9 волны, связь снимается только при всех условиях", () => {
  const w = read("skills", "dedal-dev", "wave.md");
  assert.match(w.slice(w.indexOf("**9. PR в ветку волны"), w.indexOf("**10. ")), /`refs\/parts\.md`/);
  const p = read("skills", "dedal-dev", "refs", "parts.md");
  for (const x of [/только когда верно всё/, /не начата, зерно готово/, /уже слито/, /не меняет ни прав, ни вида/, /Не уверен хоть в одном — связь остаётся/, /Узлы волн, задачи более ранних волн и сквозные проверки релиза не трогаешь/, /весь прежний список без твоей задачи/]) assert.match(p, x);
});

test("ревьюер: все пути к защите — в одном круге, и на круге 2 тоже", () => {
  const r = read("agents", "reviewer.md");
  const s = r.slice(r.indexOf("**Ищи весь класс ошибки**"), r.indexOf("Сообщай всё, что нашёл"));
  for (const x of [/выпиши все пути/, /со всеми её параметрами/, /сбой посередине/, /вторая вкладка/, /На круге 2 и дальше то же/]) assert.match(s, x);
});
