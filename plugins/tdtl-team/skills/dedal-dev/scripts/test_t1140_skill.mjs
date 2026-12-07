// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_*.mjs
// T-1140 (D-0136): полный прогон только на чекпоинтах; Голем — в конце волны; PR волны на цепочку; уроки и workflows — одним PR
// этапа; приёмка волны одной кнопкой; кнопка автослияния трекера (расписания нет).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(here, "..", f), "utf8");
const all = () => ["SKILL.md", "task.md", "fast.md", "wave.md"].map(read).join("\n");
const section = (text, title) => {
  const i = text.indexOf(`## ${title}`);
  assert.ok(i >= 0, `нет раздела «${title}»`);
  const j = text.indexOf("\n## ", i + 3);
  return text.slice(i, j < 0 ? undefined : j);
};

test("D-0136 п.1: полный прогон — только на чекпоинтах, на ветке PR задачи его нет", () => {
  const s = section(all(), "Полный прогон — только на чекпоинтах (tradelab-app, D-0136)");
  assert.match(s, /перед волной/);
  assert.match(s, /в конце этапа/);
  assert.match(s, /только красные куски/);
  assert.match(s, /«три зелёных подряд» не нужно/);
  assert.match(s, /свои экраны у исполнителя/);
  assert.match(s, /строка «У себя»/);
  assert.match(s, /-f "ref=\$B"/);
  assert.doesNotMatch(all(), /## Экраны и база до слияния/);
  assert.doesNotMatch(all(), /до метки (зелёный )?полный прогон на ветке PR/);
  assert.doesNotMatch(all(), /«Экраны и база до слияния»/);
  assert.match(section(read("SKILL.md"), "Слияние — меткой (tradelab-app"), /свои экраны исполнителя зелёные/);
});

test("D-0136 п.2: Голем — только в конце волны и перед приёмкой блока", () => {
  assert.match(read("SKILL.md"), /Голем — только в конце волны и перед приёмкой блока/);
  assert.match(read("SKILL.md"), /сообщение не шлёшь, пока PR волны не слит в `main`/);
  assert.match(read("wave.md"), /\*\*Голем\*\* \(D-0136 п\.2\)/);
});

test("D-0136 п.3: PR волны на цепочку или зону, строка «Задачи:» в описании", () => {
  const w = read("wave.md");
  assert.match(w, /PR в ветку волны — на цепочку или зону, а не на задачу/);
  assert.match(w, /строка `Задачи: T-…, T-…`/);
  assert.doesNotMatch(w, /маленький PR в ветку волны/);
});

test("D-0136 п.4: уроки по ходу — в specs/T-xxxx/lessons.md, общий LESSONS — одним PR в конце этапа", () => {
  assert.match(read("task.md"), /`specs\/T-xxxx\/lessons\.md`/);
  assert.match(read("wave.md"), /\*\*Уроки этапа — одним PR\*\*/);
  assert.doesNotMatch(read("fast.md"), /внесёт ближайший PR режима «задача»/);
});

test("D-0136 п.5, п.6: workflows — первым PR этапа; приёмка волны одной кнопкой", () => {
  const w = read("wave.md");
  assert.match(w, /\*\*Workflows — первым PR этапа\*\* \(D-0136 п\.5\)/);
  assert.match(w, /\*\*Полный прогон перед волной\*\*/);
  assert.match(w, /\*\*Приёмка волны одной кнопкой\*\* \(D-0136 п\.6\)/);
});

test("T-1140 п.2: у автослияния трекера расписания нет — кнопка Дедала", () => {
  const s = section(read("SKILL.md"), "Слияние — меткой (tl-pm-demo, T-1065)");
  assert.match(s, /Расписания у сценария трекера нет/);
  assert.match(s, /tl-pm-demo\/actions\/workflows\/automerge\.yml\/dispatches -f ref=main/);
});
