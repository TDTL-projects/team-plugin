// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1202_skill.mjs
// T-1202: по находке Голема — сначала тест-повтор, красный на main; не воспроизводится — остановка, а не код наугад;
// повтор Голема по шагам находки; тестировщик до метки и рубрика по пропущенным им находкам Голема.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const skills = join(here, "..", "..");
const agents = join(skills, "..", "agents");
const read = (p) => readFileSync(p, "utf8");
const dd = (f) => read(join(skills, "dedal-dev", f));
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

test("T-1202 AC-1: spec-tests — раздел «Находка Голема»: тест-повтор по шагам, красный на main, не воспроизводится — СТОП", () => {
  const s = part(read(join(agents, "spec-tests.md")), "Находка Голема — сначала тест-повтор");
  assert.match(s, /«Голем: <id прогона> <id находки>»/);
  assert.match(s, /«Как повторить»/);
  assert.match(s, /«Как должно быть»/);
  assert.match(s, /экранн/);
  assert.match(s, /`T-xxxx AC-n: Голем <id прогона> <id находки> — …`/);
  assert.match(s, /свежего `main`/);
  assert.match(s, /упал раньше/i);
  assert.match(s, /`СТОП: среда/);
  assert.match(s, /`СТОП: находка не воспроизводится — /);
  assert.match(s, /[Кк]од наугад не пишется/);
  assert.match(s, /`тест-повтор: <файл> — /);
  assert.match(s, /красный на main <коммит/);
  assert.match(s, /[Зз]амок — как обычно/);
  assert.match(s, /[Бб]ыстрый режим/);
  assert.match(s, /отдельным коммитом/);
  assert.match(s, /без спеки и замка/);
});

test("T-1202 AC-1: ответ исполнителю называет тест-повтор", () => {
  const s = part(read(join(agents, "spec-tests.md")), "Ответ исполнителю");
  assert.match(s, /`тест-повтор: …`/);
});

test("T-1202 AC-2: task.md п.6 — находка Голема: среда до шага, шаги из листа в data.md, не воспроизводится — остановка без кода, строка в PR", () => {
  // T-1417: правило находки Голема — в golem-sheet.md, п.6 task.md ссылается
  assert.match(point(dd("task.md"), "**6. Тесты до кода**", "**7. Код**"), /\*\*Находка Голема\*\*[^\n]*`golem-sheet\.md`/);
  const p6 = point(dd("golem-sheet.md"), "## Находка в задаче", "\n## ");
  assert.match(p6, /\*\*Находка Голема\*\*/);
  assert.match(p6, /«Голем: <прогон> <F…>»/);
  assert.match(p6, /среда \(п\.8\) — до этого шага/);
  assert.match(p6, /`data\.md`[^\n]*«Как повторить»[^\n]*«Как должно быть»/);
  assert.match(p6, /`spec-tests`, «Находка Голема»/);
  assert.match(p6, /`СТОП: находка не воспроизводится`[^\n]*остановка[^\n]*`waiting` — Даниил/);
  assert.match(p6, /код не пишешь/);
  assert.match(p6, /«тест-повтор: …»[^\n]*описание PR[^\n]*зелёный после кода/);
});

test("T-1202 AC-3: fast.md п.3 — находка Голема в быстрой пачке: spec-tests до исполнителя, отдельный коммит, ревьюер сверяет, не воспроизводится — из пачки", () => {
  const p3 = point(dd("fast.md"), "## 3. Код — исполнитель", "## 4. Проверки у себя");
  assert.match(p3, /\*\*Находка Голема\*\*/);
  assert.match(p3, /«Голем: <прогон> <F…>»/);
  assert.match(p3, /до исполнителя[^\n]*среда \(п\.4\)[^\n]*`spec-tests`/);
  assert.match(p3, /отдельным коммитом/);
  assert.match(p3, /«Как повторить»[^\n]*«Как должно быть»/);
  assert.match(p3, /[Рр]евьюеру[^\n]*после коммита <хеш> не менялся/);
  assert.match(p3, /`СТОП: находка не воспроизводится`[^\n]*из пачки[^\n]*остановка[^\n]*`waiting` — Даниил/);
  assert.match(p3, /«тест-повтор: …»[^\n]*описание PR/);
});

test("T-1202 AC-4: start.md 4г — «починено по листу Голема»: повторить по строкам «Голем: <прогон> <F…>»", () => {
  const s = dd("golem-sheet.md");   // T-1417: из start.md 4г
  assert.match(s, /«Дедал: починено по листу Голема — <находки, задачи, слитый коммит>; повторить: <строки «Голем: <прогон> <F…>» починенных находок, сценарии словами>»/);
});

test("T-1202 AC-5: golem — повтор по строке «Голем: …»: шаги из своего листа, находка в известные, не нашлась — строка в «проход начат»", () => {
  const s = part(read(join(skills, "golem", "SKILL.md")), "Сценарии");
  assert.match(s, /«Голем: <id прогона> <id находки>»/);
  assert.match(s, /«повтор <id прогона> <id находки>»/);
  assert.match(s, /«Голем: лист проблем»/);
  assert.match(s, /автор — Голем/);
  assert.match(s, /«Как повторить»[^\n]*«Как должно быть»/);
  assert.match(s, /«была в прогоне <id прогона> как <id находки>»/);
  assert.match(s, /«шаги <id прогона> <id находки> не найдены»/);
  assert.match(s, /не повторилась/);
});

test("T-1202 AC-6: task.md — тестировщик до метки, его лист в условиях слияния, рубрика по пропущенной им находке Голема", () => {
  const t = dd("task.md");
  const p12 = point(t, "**12. Тестировщик — если менялись экраны.**", "**13. Демо**");
  assert.match(p12, /после зелёного CI, до метки \(п\.14\)/);
  assert.match(p12, /`golem-sheet\.md`/);
  const g = dd("golem-sheet.md");   // T-1417: рубрика по пропущенной находке — в golem-sheet.md
  assert.match(g, /`docs\/tester\/rubric\.md` tradelab-app/);
  assert.match(g, /тестировщик[^\n]*был[^\n]*не нашёл/);
  const p14 = point(t, "**14. Слияние**", "\n");
  assert.match(p14, /ревьюер без блокеров, лист тестировщика разобран \(п\.12, если менялись экраны\)/);
});
