// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1203_skill.mjs
// T-1203: каждая доделка и задача по находке (Голем, тестировщик, вечерний прогон, «Астерион: доделка») несёт строку «урок:»;
// урок уходит в specs/LESSONS.md или в раздел «Зерно» docs/waves/LESSONS.md (его читают pm и wave), повтор — задача на сторожа,
// раз в месяц — чистка. Правило — в файле по случаю fix-lesson.md, ссылки — из мест, где заводятся доделки.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const dd = join(here, "..");
const skills = join(dd, "..");
const agents = join(skills, "..", "agents");
const read = (p) => (existsSync(p) ? readFileSync(p, "utf8") : "");
const lesson = () => read(join(dd, "fix-lesson.md"));
const between = (text, start, next) => {
  const i = text.indexOf(start);
  assert.ok(i >= 0, `нет «${start}»`);
  const j = next ? text.indexOf(next, i + start.length) : -1;
  return text.slice(i, j < 0 ? undefined : j);
};
const REF = "`fix-lesson.md`";

test("T-1203 AC-1: fix-lesson.md — источники, строка «урок:», три исхода и куда каждый уходит; в таблице ядра", () => {
  assert.ok(existsSync(join(dd, "fix-lesson.md")), "нет dedal-dev/fix-lesson.md");
  const t = lesson();
  assert.ok(!t.startsWith("---"), "у файла по случаю нет frontmatter");
  for (const s of ["Голем", "тестировщик", "вечерн", "«Астерион: доделка", "«урок: ", "нет теста", "не гонялся", "зерно не назвало",
    "`specs/LESSONS.md`", "`docs/waves/LESSONS.md`", "«Зерно»", "без номеров задач", "вида «доделка»"]) {
    assert.ok(t.includes(s), `в fix-lesson.md нет «${s}»`);
  }
  const core = read(join(dd, "SKILL.md"));
  const row = core.split("\n").find((l) => l.startsWith("|") && l.includes(REF));
  assert.ok(row, "в таблице «случай → файл» нет строки fix-lesson.md");
  assert.match(row, /урок/);
});

test("T-1203 AC-2: повтор — тот же вид в третий раз — задача на сторожа или скрипт, поиск «урок:» в журнале за 30 дней", () => {
  const t = lesson();
  assert.match(t, /трет/);
  assert.match(t, /сторож/);
  assert.match(t, /скрипт/);
  assert.ok(t.includes("find_tasks"), "нет поиска find_tasks");
  assert.ok(t.includes("30 дней"), "нет окна 30 дней");
});

test("T-1203 AC-3: чистка раз в месяц — сверка с журналами, дубли, предел 30 пунктов; расписание не заводишь", () => {
  const t = lesson();
  assert.ok(t.includes("раз в месяц"), "нет «раз в месяц»");
  assert.match(t, /журнал/);
  assert.match(t, /дубл/);
  assert.ok(t.includes("30 пунктов"), "нет предела 30 пунктов");
  assert.match(t, /расписан[^.]*не заводишь|не заводишь[^.]*расписан/);
});

test("T-1203 AC-4: ссылки на fix-lesson.md — task.md пп.12, 15, 16, start.md 4г, golem-sheet.md, wave.md п.14", () => {
  const task = read(join(dd, "task.md"));
  assert.ok(between(task, "**12. ", "**13. ").includes(REF), "task.md п.12");
  assert.ok(between(task, "**15. ", "**16. ").includes(REF), "task.md п.15");
  assert.ok(between(task, "**16. ", "**17. ").includes(REF), "task.md п.16");
  const start = read(join(dd, "start.md"));
  assert.ok(between(start, "4г. ", "4д. ").includes(REF), "start.md 4г");
  assert.ok(read(join(dd, "golem-sheet.md")).includes(REF), "golem-sheet.md");
  const wave = read(join(dd, "wave.md"));
  assert.ok(between(wave, "**Уроки этапа — одним PR**", "\n").includes(REF), "wave.md п.14, «Уроки этапа»");
});

test("T-1203 AC-5: pm п.4 и wave «Сначала уроки» сверяют «Готово, когда» с разделом «Зерно»; пункты заранее не вписаны", () => {
  const pm = read(join(skills, "pm", "SKILL.md"));
  const p4 = between(pm, "4. Перед тем как отметить зерно готовым", "\n");
  assert.ok(p4.includes("docs/waves/LESSONS.md"), "pm п.4: нет docs/waves/LESSONS.md");
  assert.ok(p4.includes("«Зерно»"), "pm п.4: нет раздела «Зерно»");
  assert.ok(p4.includes("Готово, когда"), "pm п.4: нет «Готово, когда»");
  const wave = read(join(skills, "wave", "SKILL.md"));
  const first = between(wave, "**Сначала уроки.**", "\n");
  assert.ok(first.includes("«Зерно»"), "wave: нет раздела «Зерно»");
  assert.ok(first.includes("Готово, когда"), "wave: нет «Готово, когда»");
  for (const [name, t] of [["pm", pm], ["wave", wave], ["fix-lesson", lesson()]]) {
    assert.ok(!/\b375\b/.test(t), `${name}: пункт «375» вписан заранее (решение Наиля 10.12 — из первых уроков)`);
  }
});

test("T-1203 AC-6: dedal — раздел «Зерно» пополняют уроки доделок; spec-tests — уроки из находок Голема и тестировщика", () => {
  const dedal = read(join(skills, "dedal", "SKILL.md"));
  const map = between(dedal, "**Карта сторожей и уроки**", "\n");
  assert.ok(map.includes("«Зерно»"), "dedal: нет раздела «Зерно»");
  assert.ok(map.includes("dedal-dev/fix-lesson.md"), "dedal: нет ссылки на dedal-dev/fix-lesson.md");
  const st = read(join(agents, "spec-tests.md"));
  const line = st.split("\n").find((l) => l.includes("Прочитай `specs/LESSONS.md`"));
  assert.ok(line, "spec-tests: нет строки про specs/LESSONS.md");
  assert.match(line, /Голем/);
  assert.match(line, /тестировщик/);
});
