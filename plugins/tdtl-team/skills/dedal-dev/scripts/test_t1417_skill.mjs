// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1417_skill.mjs
// T-1417 (часть T-1206 п.2, п.4): учёт — в трекере. Голем вносит находки add_finding, Дедал ставит исход set_finding_outcome
// и отмечает начало и конец запуска вызовом dev_run (T-1415); учёт по тексту убран; запуск задачи читает не больше 35 000 байт.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const dd = join(dirname(fileURLToPath(import.meta.url)), "..");
const skills = join(dd, "..");
const read = (f) => readFileSync(join(dd, f), "utf8");
const size = (f) => Buffer.byteLength(read(f), "utf8");
const part = (text, head) => {
  const i = text.indexOf(`\n## ${head}`);
  assert.ok(i >= 0, `нет раздела «${head}»`);
  const j = text.indexOf("\n## ", i + 4);
  return text.slice(i, j < 0 ? undefined : j);
};

test("AC-4: запуск задачи (SKILL.md, start.md, task.md, tracker.md) — не больше 35 000 байт (было 43 068)", () => {
  const n = ["SKILL.md", "start.md", "task.md", "tracker.md"].reduce((a, f) => a + size(f), 0);
  assert.ok(n <= 35000, `${n}`);
});

test("AC-4: пп.1–3 режима «задача» — файл по случаю seed.md, в таблице ядра; task.md на него ссылается", () => {
  const seed = read("seed.md");
  for (const h of ["**1. Постановка — Ариадна (зёрна).**", "**2. Техплан — ты.**", "**3. Проверка до кода — Астерион.**", "**Порядок до кода**", "**«К разработке»**"])
    assert.ok(seed.includes(h), `в seed.md нет ${h}`);
  assert.ok(!read("task.md").includes("**2. Техплан — ты.**"), "техплан остался и в task.md");
  assert.match(read("task.md"), /пп\.1–3 в `seed\.md`/);
  const row = read("SKILL.md").split("\n").find((l) => l.startsWith("|") && l.includes("`seed.md`")) ?? "";
  assert.match(row, /«Предложена»/);
  assert.match(read("start.md"), /Дальше `seed\.md` п\.2–3/);
});

test("AC-3: начало и конец запуска — dev_run start/end с run_key; текстом «запуск начат» Дедал не пишет", () => {
  const core = read("SKILL.md"), start = read("start.md");
  assert.match(core, /начало — вызов `dev_run` `action: start` до первой роли/);
  assert.match(part(core, "Конец запуска"), /затем `dev_run` `action: end` \(те же `run_key` и `task_id`\): конец запуска диспетчер узнаёт по вызову/);
  assert.match(start, /7\. \*\*Начало запуска\*\* — `dev_run` `action: start` \(`run_key`, `task_id`, `started_at` из шага 1\)/);
  assert.match(read("fast.md"), /`dev_run` `action: start`/);
  for (const f of ["SKILL.md", "start.md", "task.md", "fast.md", "tracker.md"]) {
    assert.doesNotMatch(read(f), /«Дедал: запуск начат|«запуск начат»|«Запуск начат»/, f);
    assert.doesNotMatch(read(f), /узнаёт только по этому началу/, f);
    assert.doesNotMatch(read(f), /ни одной записи без вида/, f);
  }
});

test("AC-2: разбор листа Голема — исходы set_finding_outcome, список и повторы из task_pack; поиска по тексту нет", () => {
  const g = part(read("golem-sheet.md"), "Находки — в трекере (T-1417)");
  for (const a of ["`set_finding_outcome`", "`task_pack`", "«не разобрана»", "«в задачу»", "«дубль»", "«так задумано»", "«номер позже»"])
    assert.ok(g.includes(a), `нет ${a}`);
  // круг 1: комментарий «разобран» остаётся — по нему диспетчер гасит golem_list; поиск по нему (повтор Големом) убран
  assert.match(g, /Лист разобран, когда в `task_pack` у него нет «не разобрана», — комментарий[^\n]*«Дедал: лист Голема разобран — доделки: T-…, T-…»[^\n]*гасит повод `golem_list`/);
  // круг 1: находок в трекере нет или меньше строк таблицы — Дедал вносит недостающие сам
  assert.match(g, /строки нет в трекере \(сбой Голема, лист до T-1417\) — вносишь сам `add_finding` по таблице/);
  assert.match(read("start.md"), /Лист без твоего комментария «разобран»/);
  // круг 1: повтор находки, по которой ждут ответа, — «дубль», новое не заводишь
  assert.match(g, /«номер позже» \(ждёт ответа Q-… или пачки Даниилу\) — «дубль», новое не заводишь/);
  const all = ["golem-sheet.md", "start.md", "task.md", "SKILL.md"].map(read).join("\n");
  assert.doesNotMatch(all, /F3 — не F30/);
  assert.doesNotMatch(all, /text «Дедал: лист Голема разобран»/);
  assert.doesNotMatch(all, /`include_closed`, сначала без `in`/);
  assert.doesNotMatch(all, /\*\*Метка находки Голема\*\*/);
});

test("AC-1: Голем вносит каждую находку листа add_finding (id прогона и находки первой строкой, ext_key); лист в комментарии остаётся", () => {
  const s = readFileSync(join(skills, "golem", "SKILL.md"), "utf8");
  const p4 = s.slice(s.indexOf("4. Лист проблем — комментарием"), s.indexOf("5. Запись в журнал"));
  assert.match(p4, /\*\*Находки — в трекер\*\* \(T-1417\): после комментария каждую строку таблицы вносишь в ту же задачу `add_finding`/);
  assert.match(p4, /первой строкой «<id прогона> <id находки>»/);
  assert.match(p4, /`ext_key` — «<id прогона> <id находки>»/);
  assert.match(p4, /Находки блока «Уже решено» не вносишь/);
  assert.match(s, /Дедал разбирает находки из трекера/);
  assert.doesNotMatch(s, /пока он читает листы только оттуда/);
  assert.match(s, /В трекер пишешь только журнал, комментарии и находки \(`add_finding`, п\.4\)/);   // круг 1
});
