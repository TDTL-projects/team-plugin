// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1743_one_session.mjs
// T-1743 (решение Ерлана 26.12.2026): тесты и код одной сессией, кроме доступа, денег, данных и базы; круги проверки волны без разрешений.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (...p) => readFileSync(join(plugin, ...p), "utf8");
const dd = (f) => read("skills", "dedal-dev", f);
const line = (text, start) => {
  const l = text.split("\n").find((x) => x.startsWith(start));
  assert.ok(l, `нет строки «${start}»`);
  return l;
};
const part = (text, head) => {
  const i = text.indexOf(`\n## ${head}`);
  assert.ok(i >= 0, `нет раздела «${head}»`);
  const j = text.indexOf("\n## ", i + 4);
  return text.slice(i, j < 0 ? undefined : j);
};

test("одна сессия — только без базы, доступа, входа, денег, данных клиентов и правил проверок; сомнение — раздельно", () => {
  const p = part(dd("refs/one-session.md"), "Когда");
  for (const w of ["«Меняет базу: нет»", "вход, доступ, деньги, данные клиентов", "«Правки проверок: нет»", "не доделка и не находка Голема", "сомневаешься — раздельно", "ТД+XP — всегда раздельно"]) {
    assert.ok(p.includes(w), w);
  }
  assert.match(line(dd("task.md"), "**6. Тесты до кода**"), /`refs\/one-session\.md`[^\n]*`spec-tests`/);
  assert.match(line(dd("roles.md"), "| тесты до кода |"), /`refs\/one-session\.md`/);
});

test("тесты и замок — отдельным коммитом до кода; закрыты и для автора; Дедал сверяет до ревьюера", () => {
  const p = part(dd("refs/one-session.md"), "Как");
  assert.match(p, /красный прогон, замок/);
  assert.match(p, /до первой строки кода/);
  assert.match(p, /закрывает тесты и от того, кто их писал/);
  const c = part(dd("refs/one-session.md"), "Проверяешь ты, до ревьюера");
  assert.match(p, /Сразу за ним — `git push` ветки, один раз, без PR/);
  assert.match(c, /голова ветки на GitHub[^\n]*до твоего следующего пуша[^\n]*git show --stat[^\n]*merge-base --is-ancestor/);
  assert.match(c, /Красный прогон[^\n]*`git worktree` на этом коммите/);
  assert.match(c, /Не сошлось хоть одно[^\n]*новая ветка[^\n]*`spec-tests`, потом `dev-executor`/);
  assert.match(c, /`spec-tests` с пометкой «после одной сессии/);
  assert.match(c, /Ревьюеру в промпт[^\n]*доступ, вход, деньги/);
  const st = line(read("agents", "spec-tests.md"), "**После одной сессии**");
  assert.match(st, /под следующим замком[^\n]*Красный прогон — на коммите <хеш>/);
  assert.match(read("agents", "reviewer.md"), /«тесты и код писала одна сессия»[^\n]*по смыслу[^\n]*блокер/);
  const e = part(read("agents", "dev-executor.md"), "Тесты и код одной сессией");
  assert.match(e, /до первой строки кода/);
  assert.match(e, /`amend`, `fixup`, `rebase`, `reset`/);
  assert.match(e, /один `git push -u origin <ветка>`, без PR/);
  assert.match(e, /СТОП: тесты нужны отдельной сессией/);
});

test("круги проверки волны: без разрешений, после третьего — другой подход; дыра в доступе, деньгах, данных держит", () => {
  assert.match(line(dd("wave.md"), "**Круги**"), /без разрешений[^\n]*`refs\/wave-rounds\.md`/);
  const w = dd("refs/wave-rounds.md");
  assert.match(w, /Разрешения на новый круг не просишь/);
  assert.match(w, /только на исправленное и задетое/);
  assert.match(w, /Третий круг кончился с «держит» — меняешь подход/);
  assert.match(w, /Дыра в доступе, входе, деньгах или данных держит/);
  assert.doesNotMatch(dd("wave.md"), /четвёртого нет/);
  const a = line(read("skills", "asterion", "1-tech-and-seeds.md"), "**После третьего круга**");
  assert.match(a, /«обязательный тест: T-…/);
  assert.match(a, /Так нельзя с доступом, входом, деньгами, данными клиентов[^\n]*держат в любом круге/);
});

test("обязательный тест не теряется: переносит взявший задачу, пишет шаг тестов, сверяет ревьюер", () => {
  assert.match(line(read("skills", "take-task", "steps.md"), "- **Факты.**"), /«обязательный тест: …»[^\n]*дословно и ревьюеру/);
  assert.match(line(read("skills", "asterion", "1-tech-and-seeds.md"), "**После третьего круга**"), /только волна[^\n]*строку повторяешь/);
  assert.match(read("agents", "spec-tests.md"), /«обязательный тест: …»[^\n]*пропустить её нельзя/);
  assert.match(read("agents", "reviewer.md"), /«обязательный тест: …»[^\n]*без теста — тоже/);
});
