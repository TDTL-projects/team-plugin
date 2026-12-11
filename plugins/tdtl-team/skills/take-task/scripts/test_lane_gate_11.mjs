// node --test plugins/tdtl-team/skills/take-task/scripts/test_lane_gate_11.mjs
// T-1200, PR 3, ревьюер круг 1: на слитом коммите скрипты с базой по умолчанию (origin/main) видят пустой дифф — база явно;
// отметки п.8 ревьюера не теряются в «мелочах»; правило вердикта — правило проверяющего, без пересказа чужих навыков.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (p) => readFileSync(join(plugin, p), "utf8");
const para = (s, start) => {
  const i = s.indexOf(start);
  assert.ok(i >= 0, `нет «${start}»`);
  const a = s.lastIndexOf("\n\n", i) + 2, b = s.indexOf("\n\n", i);
  return s.slice(a, b < 0 ? s.length : b);
};

test("T-1200 AC-18: сверка полосы на слитом коммите — база явно у stop-list.sh и fast-mode.mjs", () => {
  const when = para(read("skills/asterion/3-after-merge.md"), "Когда:");
  assert.match(when, /stop-list\.sh <коммит до слияния> --head <ветка PR>/, "tradelab-app: база и ветка явно");
  assert.match(when, /TASK=T-xxxx[^\n]*stop-list\.sh <коммит до слияния>/, "tl-pm-demo");
  assert.match(when, /fast-mode\.mjs <коммит до слияния>/);
  assert.match(when, /origin\/main[^\n]*пуст/, "почему: по умолчанию дифф пустой");
});

test("T-1200 AC-19: отметки п.8 ревьюера — отдельными строками, не в «мелочах»", () => {
  const r = read("agents/reviewer.md");
  assert.match(r, /[Оо]тметки п\.8[^\n]*отдельными строками[^\n]*не в «мелочах»/);
  assert.doesNotMatch(r, /T-1201/, "номер задачи агенту не нужен");
});

test("T-1200 AC-20: вердикт по репозиторию — правило проверяющего; кого засчитывает исполнитель — take-task", () => {
  for (const sk of ["asterion", "munin"]) {
    const p = para(read(`skills/${sk}/SKILL.md`), "Версия в вердикте");
    assert.match(p, /кого засчитывает — `take-task`, «Метки в журнале»/, `${sk}: ссылка на take-task`);
    assert.doesNotMatch(p, /засчитыва\S+ вердикт по автору записи, а не по словам, и по репозиторию/, `${sk}: не пересказ чужого навыка`);
  }
});
