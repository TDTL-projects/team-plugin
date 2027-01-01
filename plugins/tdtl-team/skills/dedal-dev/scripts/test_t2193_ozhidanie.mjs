// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t2193_ozhidanie.mjs
// T-2193, ревью, круг 1: ждёшь ответ роли — «Ожидание» только у «разработки»; отказы и обрывы. Спека — specs/T-2193/spec.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const skills = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (f) => readFileSync(join(skills, f), "utf8");
const line = (text, mark) => text.split("\n").find((l) => l.includes(mark)) ?? assert.fail(`нет строки «${mark}»`);
const CALLS = ["dedal-dev/studio-call.md", "asterion/9-studio-call.md"];

test("T-2193 AC-11: ждёшь ответ роли — «Ожидание» только у «разработки»; дело с occasion статус не меняет", () => {
  const l = line(read("dedal-dev/studio-call.md"), "**Ждёшь дело вопроса**");
  assert.match(l, /«Ожидание»[^.]*только у «разработки» \(без `occasion`\)/);
  const s = l.split(/(?<=\.)\s+/).find((x) => x.startsWith("По делу с `occasion`")) ?? "";
  for (const o of ["seed_plan", "run_red", "golem_list", "automerge", "wave_close"]) assert.ok(s.includes(`\`${o}\``), `не назван ${o}`);
  assert.match(s, /статус задачи не меняешь, пишешь только «остановку»/);
  assert.match(s, /«К работе» в обход вердикта/);
});

test("T-2193 AC-11: отказ wait «Встречное ожидание» — прежним путём", () => {
  for (const f of CALLS) assert.match(line(read(f), "«Встречное ожидание»"), /ждать нельзя: тоже прежним путём/, f);
});

test("T-2193 AC-5: остановка, пауза, отказ чтения — одна строка и конец; отказан и последний ответ — тоже", () => {
  for (const [f, mark] of [...CALLS.map((f) => [f, "**Отказ базы:**"]), ["golem/questions.md", "- Отказ базы:"]]) {
    const l = line(read(f), mark);
    assert.match(l, /остановка или пауза роли, отказ чтения вопроса — одна строка в ответе запуска и конец/, f);
    assert.match(l, /снова отказ — `dont_know`.*тказан и он — одна строка и конец, дело передаст срок/, f);
  }
});

test("T-2193 AC-6, AC-8: Голем — limit 50, следы обрыва из журнала задачи вопроса, под чужим именем ничего не сдаёт", () => {
  const q = read("golem/questions.md");
  assert.match(q, /`state` «открыт» и `limit` 50/);
  assert.match(line(q, "**Прерван**"), /по журналу задачи вопроса \(`get_task`, `journal` «всё»\)/);
  assert.doesNotMatch(line(q, "**Прерван**"), /find_tasks/);
  assert.match(q, /`whoami` отвечает не «Голем» — ничего не сдаёшь и не пишешь/);
  assert.match(line(read("golem/SKILL.md"), "По вопросу роли этой записи нет"), /при чужом имени \(п\.1\) — ничего/);
});
