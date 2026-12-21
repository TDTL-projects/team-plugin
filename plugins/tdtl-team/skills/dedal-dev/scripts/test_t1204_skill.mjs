// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1204_skill.mjs
// T-1204: лист Голема режется на группы по зоне и общим файлам; группа — одна ветка и один PR со строкой «Задачи:»,
// один прогон экранов зоны, возврат — одной находке; независимые группы — два потока; метка и повтор — в файле по случаю.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const dd = join(here, "..");
const skills = join(dd, "..");
const read = (p) => (existsSync(p) ? readFileSync(p, "utf8") : "");
const sheet = () => read(join(dd, "golem-sheet.md"));
const part = (text, head) => {
  const i = text.indexOf(`\n## ${head}`);
  assert.ok(i >= 0, `нет раздела «${head}»`);
  const j = text.indexOf("\n## ", i + 4);
  return text.slice(i, j < 0 ? undefined : j);
};
const point = (text, start, next) => {
  const i = text.indexOf(start);
  assert.ok(i >= 0, `нет «${start}»`);
  const j = text.indexOf(next, i + start.length);
  assert.ok(j > i, `нет «${next}» после «${start}»`);
  return text.slice(i, j);
};

test("T-1204 AC-1: golem-sheet.md — группы по зоне и общим файлам, одна ветка и один PR с «Задачи:», 3–4 PR, отметка группы", () => {
  assert.ok(existsSync(join(dd, "golem-sheet.md")), "нет dedal-dev/golem-sheet.md");
  const s = sheet();
  assert.ok(!s.startsWith("---\n"), "у файла по случаю frontmatter");
  const g = part(s, "Группы");
  assert.match(g, /по зоне и общим файлам/);
  assert.match(g, /а не по номеру находки/);
  assert.match(g, /общий файл — тоже зависимость/);
  assert.match(g, /одна ветка/);
  assert.match(g, /один PR в `main`/);
  assert.match(g, /`Задачи: T-…, T-…`/);
  assert.match(g, /3–4 PR/);
  assert.match(g, /«Дедал: группа листа Голема/);
});

test("T-1204 AC-2: независимые группы — два потока по wave.md «Параллельно»; wave.md ссылается на golem-sheet.md", () => {
  const g = part(sheet(), "Группы");
  assert.match(g, /разных зон[^\n]*базу не трогает[^\n]*два потока[^\n]*`wave\.md`, «Параллельно»/);
  const w = part(read(join(dd, "wave.md")), "Параллельно");
  assert.match(w, /`golem-sheet\.md`/);
});

test("T-1204 AC-3: возврат — одной находке: коммиты «T-xxxx F<n>», return.md", () => {
  const g = part(sheet(), "Группы");
  assert.match(g, /«T-xxxx F<n> …»/);
  assert.match(g, /[Вв]озврат[^\n]*одной находке[^\n]*`return\.md`/);
});

test("T-1204 AC-4: свои экраны — один прогон экранов зоны группы перед меткой, не по находке", () => {
  const g = part(sheet(), "Группы");
  assert.match(g, /один прогон экранов зоны группы перед меткой[^\n]*не по находке/);
});

test("T-1204 AC-5: ссылки — таблица ядра, task.md п.12, start.md «Короткий запуск», fast.md п.1", () => {
  const core = read(join(dd, "SKILL.md"));
  const row = core.split("\n").find((l) => l.startsWith("|") && l.includes("`golem-sheet.md`")) ?? "";
  assert.match(row, /лист Голема/);
  const t = read(join(dd, "task.md"));
  const p12 = point(t, "**12. Тестировщик — если менялись экраны.**", "**13. Демо**");
  assert.match(p12, /`golem-sheet\.md`/);
  const st = read(join(dd, "start.md"));
  const short = st.split("\n").find((l) => l.startsWith("**Короткий запуск**")) ?? "";
  assert.match(short, /группа листа Голема — одна группа/);
  const f = read(join(dd, "fast.md"));
  const p1 = point(f, "## 1. Пачка", "## 2. Ветка");
  assert.match(p1, /`golem-sheet\.md`/);
});

test("T-1204 AC-6: метка и повтор перенесены в golem-sheet.md и не дублируются в task.md", () => {
  // T-1417: «Метка и повтор» по тексту журнала заменён находками в трекере (add_finding, set_finding_outcome, task_pack)
  const m = part(sheet(), "Находки — в трекере (T-1417)");
  for (const a of ["«Голем: <id прогона> <id находки>»", "**Повтор**", "`task_pack`", "`set_finding_outcome`", "«повторилась»",
    "«Уже решено — не разбирать заново»", "Голема сам не зовёшь", "(D-0131)"]) {
    assert.ok(m.includes(a), `в «Находки — в трекере» нет «${a}»`);
  }
  const t = read(join(dd, "task.md"));
  assert.ok(!t.includes("**Метка находки Голема**"), "метка находки осталась и в task.md");
  assert.ok(!t.includes("Голема сам не зовёшь"), "«Голема сам не зовёшь» осталось и в task.md");
});

test("T-1204 AC-7: pm «Нашли ошибку» п.4 — находки одной зоны или общего файла — одна задача, ссылка на golem-sheet.md", () => {
  const pm = read(join(skills, "pm", "SKILL.md"));
  const s = part(pm, "Нашли ошибку");
  const p4 = point(s, "4. **Задача.**", "5. **Зона");
  assert.match(p4, /одной зоны или с общим файлом[^\n]*одна задача/);
  assert.match(p4, /`dedal-dev\/golem-sheet\.md`/);
});

test("T-1204 AC-8: проверка зёрен не меняется — golem-sheet.md не вводит проверку пачки зёрен вне волны", () => {
  const s = sheet();
  assert.ok(s.length > 0, "нет golem-sheet.md");
  assert.ok(!s.includes("asterion/1-tech-and-seeds.md"), "golem-sheet.md шлёт Астериона проверять пачку зёрен");
  assert.match(part(s, "Группы"), /[Пп]роверка зёрен — как раньше/);
});
