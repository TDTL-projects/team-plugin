// T-1629 (D-0209, D-0206 п. 6): волна проверяется одним заходом, принятые тесты - один раз на волну, урок без кнопки,
// вердикт отвечает о новых правах, кнопка - только на права и программы слияния.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const skills = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (f) => readFileSync(join(skills, f), "utf8");
const para = (t, start) => t.split("\n").find((l) => l.startsWith(start)) ?? "";

test("волна: техпроект и зёрна - одна просьба и один заход Астериона", () => {
  const w = read("dedal-dev/wave.md");
  assert.match(para(w, "**3. "), /Отдельной проверки техпроекта нет/);
  assert.doesNotMatch(para(w, "**3. "), /«Астерион, /);
  assert.match(para(w, "**6. "), /«Астерион, проверь волну N: техпроект — [^»]*зёрна — /);
  const a = read("asterion/1-tech-and-seeds.md");
  assert.match(a, /\*\*Волна — одним заходом\*\*/);
  assert.doesNotMatch(a, /зёрна после него/);
  assert.match(para(read("wave/SKILL.md"), "**Кто и когда проверяет техпроект**"), /В ТД\+XP — как раньше/);
});

test("правки проверок в волне: принятые тесты - один раз, доступ, деньги, данные, CI и слияние - сразу", () => {
  const l = para(read("dedal-dev/wave.md"), "- **правки проверок**");
  assert.match(l, /один на волну/);
  assert.match(l, /Доступ, деньги, данные, CI, сторожа, слияние[^:]*: вердикт сразу, на голову этого PR/);
  assert.match(para(read("dedal-dev/wave.md"), "**13. "), /одна просьба о принятых тестах/);
  assert.match(read("asterion/2-checks-in-pr.md"), /правки принятых тестов смотришь один раз/);
});

test("урок: сторонняя проверка есть, кнопки нет", () => {
  const c = read("dedal-dev/lesson-candidate.md");
  assert.match(c, /`lesson-checker`/);
  assert.match(c, /`request_approval` на урок не просишь/);
  for (const f of ["dedal-dev/lesson-candidate.md", "dedal-dev/fix-lesson.md", "dedal-dev/wave.md", "dedal-dev/task.md", "dedal-dev/fast.md", "take-task/steps.md"])
    assert.doesNotMatch(read(f), /«Утвердить»|утверждённ\S* (уроки|кандидат)/, f);
});

test("вердикт отвечает, получает ли кто-то право, доступ или обход проверки; «да» или «не ясно» - просит кнопку", () => {
  const s = read("asterion/2-checks-in-pr.md");
  assert.match(s, /получает ли кто-то право, доступ или обход проверки, которых раньше не было\?/);
  assert.match(s, /«Да» или «не ясно»[^\n]*`request_approval`/);
});

test("стоп-список: кнопка только на права и программы слияния", () => {
  const s = readFileSync(join(skills, "..", "..", "..", "CLAUDE.md"), "utf8");
  const part = s.slice(s.indexOf("## Стоп-список"));
  for (const p of ["plugins/tdtl-team/hooks/", ".mcp.json", ".github/workflows/", "merge_gate.mjs", "lane.mjs", "label-gate.mjs"]) assert.ok(part.includes(p), p);
  assert.match(part, /кнопки сверх списка выше нет/);
});
