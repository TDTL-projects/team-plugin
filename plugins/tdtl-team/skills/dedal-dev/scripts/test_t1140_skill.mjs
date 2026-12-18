// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_*.mjs
// T-1140 (D-0136): полный прогон только на чекпоинтах; Голем — в конце волны; PR волны на цепочку; уроки и workflows — одним PR
// этапа; приёмка волны одной кнопкой; кнопка автослияния трекера (расписания нет).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(here, "..", f), "utf8");
// T-1140 п.13: навык разрезан на ядро SKILL.md и файлы по случаю — «все» = все *.md навыка, ядро первым.
const all = () => ["SKILL.md", ...readdirSync(join(here, "..")).filter((f) => f.endsWith(".md") && f !== "SKILL.md").sort()].map(read).join("\n");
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
  assert.match(s, /красные куски и задетые починкой/);
  assert.match(s, /«три зелёных подряд» не нужно/);
  assert.match(s, /свои экраны — `merge\.md`/, "свои экраны до метки — в merge.md (одно место)");
  const m = section(read("merge.md"), "Слияние — меткой (tradelab-app, T-0769)");
  assert.match(m, /свои экраны у исполнителя/);
  assert.match(m, /строка «У себя»/);
  assert.match(s, /-f "ref=\$B"/);
  assert.doesNotMatch(all(), /## Экраны и база до слияния/);
  assert.doesNotMatch(all(), /до метки (зелёный )?полный прогон на ветке PR/);
  assert.doesNotMatch(all(), /«Экраны и база до слияния»/);
  assert.match(section(read("merge.md"), "Слияние — меткой (tradelab-app"), /свои экраны исполнителя зелёные/);
  assert.match(s, /вечерняя проверка Астериона по `main` по задетому за день \(`asterion\/8-evening\.md`, п\.2\)/, "не «все»");
  assert.doesNotMatch(all(), /«все» по `main` гоняет вечерняя проверка/);
  // остатки D-0132: «прогон на ветке PR» — только в 4д (разбор старых записей)
  const readme = readFileSync(join(here, "..", "..", "..", "..", "..", "README.md"), "utf8");
  const rest = (all() + readme).split("\n").filter((l) => !/^4д\./.test(l)).join("\n");
  assert.doesNotMatch(rest, /прогон\S* \(?(на )?ветк[еиа] PR(?! нет| задачи (его )?нет| задачи \(режим)/);
});

test("D-0136 п.3: PR на цепочку — только когда сторожа репозитория знают строку «Задачи:»", () => {
  assert.match(read("wave.md"), /\*\*Только когда готовы обе опоры\*\*/);
  assert.match(read("wave.md"), /хоть одного нет — PR на задачу, как раньше/);
  // обе опоры проверяются: трекер (CLAUDE.md tl-pm-demo) и сторожа репозитория волны
  assert.match(read("wave.md"), /в `CLAUDE\.md` tl-pm-demo \(строка github-webhook\)[^\n]*\*\*и\*\* в `CLAUDE\.md` репозитория волны/);
});

test("D-0136: служебные PR волны (workflows, уроки) — без номера узла в названии", () => {
  assert.doesNotMatch(read("wave.md"), /«T-<узел> Волна N: (workflows|уроки)»/);
  assert.match(read("wave.md"), /«T-<служебная> Волна N: workflows»/);
  assert.match(read("wave.md"), /«T-<служебная> Волна N: уроки»/);
});

test("D-0136 п.1: повтор после красного — красные и задетые починкой (wave.md = SKILL.md)", () => {
  assert.doesNotMatch(read("wave.md"), /повтор (\*\*)?только красных кусков/);
});

test("D-0136 п.2: Голем — только в конце волны и перед приёмкой блока", () => {
  assert.match(read("golem-sheet.md"), /Голем — только в конце волны и перед приёмкой блока/);   // T-1417: из start.md 4г
  // T-1274: просьба повторить Големом — запись «жду: Наиль», не сообщение
  assert.match(read("golem-sheet.md"), /не пишешь, пока PR волны не слит в `main`/);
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
  assert.match(read("task.md"), /\*\*в задаче волны tradelab-app\*\*/, "вне волны — прежний путь в specs/LESSONS.md");
  assert.match(read("fast.md"), /ближайший PR режима «задача» в этом репозитории или PR уроков в конце волны/);
});

test("D-0136 п.5, п.6: workflows — первым PR этапа; приёмка волны одной кнопкой", () => {
  const w = read("wave.md");
  assert.match(w, /\*\*Workflows — первым PR этапа\*\* \(D-0136 п\.5\)/);
  assert.match(w, /\*\*Полный прогон перед волной\*\*/);
  assert.match(w, /\*\*Приёмка волны одной кнопкой\*\* \(D-0136 п\.6\)/);
});

test("T-1140 п.2: у автослияния трекера расписания нет — кнопка Дедала", () => {
  // T-1373 (замок specs/T-1140/tests.lock): раздел трекера — файл по случаю tl-pm-demo.md, проверки те же
  const s = section(read("tl-pm-demo.md"), "Слияние — меткой (tl-pm-demo, T-1065)");
  assert.match(s, /Расписания у сценария трекера нет/);
  assert.match(s, /tl-pm-demo\/actions\/workflows\/automerge\.yml\/dispatches -f ref=main/);
});
