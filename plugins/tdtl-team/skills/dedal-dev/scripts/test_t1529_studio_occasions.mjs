// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1529_studio_occasions.mjs
// T-1529, часть 1: вызов Дедала от Studio по поводу (`occasion`), остановки, которые Studio продолжает, и сверка после слияния.
// Спека — specs/T-1529/spec.md, договор — specs/T-1529/data.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dd = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dd, f), "utf8");
const CALL = read("studio-call.md");
const LINES = CALL.split("\n");
const sentences = (s) => s.split("\n").flatMap((l) => l.split(/(?<=[.!?])\s+/));
const need = (list, what, ...res) =>
  assert.ok(list.some((x) => res.every((r) => (typeof r === "string" ? x.includes(r) : r.test(x)))), `studio-call.md: ${what}`);
const ONE_LINE = /одн(а строка|ой строкой|у строку)/i;
// Абзац — непустые строки подряд вместе с ближайшим заголовком над ними.
const blocks = (text) => {
  const out = [];
  let heading = "";
  let cur = null;
  for (const l of text.split("\n")) {
    if (l.startsWith("#")) { heading = l; cur = null; continue; }
    if (!l.trim()) { cur = null; continue; }
    if (!cur) out.push((cur = { heading, lines: [] }));
    cur.lines.push(l);
  }
  return out.map((b) => ({ heading: b.heading, text: b.lines.join("\n") }));
};

test("T-1529 AC-1: без occasion — «разработка»; с occasion — своё дело в своём файле; незнакомый — конец до claim_op", () => {
  assert.ok(LINES.some((l) => (/^\|\s*(нет|—|без)/.test(l) && /«разработка»/.test(l)) ||
    (l.includes("occasion") && /(^|[^а-яё])(нет|без)([^а-яё]|$)/i.test(l) && /разработк/i.test(l))),
    "studio-call.md: не сказано, что без `occasion` это «разработка»");
  need(LINES, "`golem_list` — лист Голема по golem-sheet.md", "golem_list", "golem-sheet.md");
  need(LINES, "`run_red` с `run_id` и `branch` — по run-checks.md", "run_red", "run_id", "branch", "run-checks.md");
  need(LINES, "`automerge` с `pr` — по merge.md, трекер — tl-pm-demo.md", "`automerge`", "`pr`", /(^|[^-a-z])merge\.md/, "tl-pm-demo.md");
  need(LINES, "`seed_plan` с `version` и ФАБ-02.22 — seed.md п.2–3", "seed_plan", "version", "ФАБ-02.22", "seed.md", /п\.\s?2/);
  need(LINES, "`seed_plan`: «К работе» не ставит", "seed_plan", /«К работе»[^.;|]*не став|не став[а-я]* «К работе»/i);
  need(LINES, "`seed_plan`: код не пишет", "seed_plan", /код[а-я]* не пиш|не пиш[а-я]* код|без кода/i);
  need(LINES, "незнакомый `occasion` — одна строка и конец до `claim_op`",
    "occasion", /незнаком|неизвестн|друг(ой|ом) |не из (списка|таблицы)/i, ONE_LINE, /конец|конч/i,
    /(до|без) `claim_op`|`claim_op`[^.]*не зов/i);
});

test("T-1529 AC-2: дело по поводу кончается op_step end «сделано» с note; по вине среды — stop «среда отказала», не «сбой»", () => {
  assert.ok(blocks(CALL).some((b) => /`end`|action: end/.test(b.text) && b.text.includes("«сделано»") && /`note`/.test(b.text) &&
    b.text.includes("`op_step`") && /occasion|повод/i.test(`${b.heading}\n${b.text}`)),
    "studio-call.md: нет конца дела по поводу — `op_step` `end`, «сделано», `note`");
  need(LINES, "по вине среды — `stop` «среда отказала»", /сред/i, /`stop`|action: stop/, "«среда отказала»");
  need(sentences(CALL), "`end` «сбой» не используется", "`end`", "«сбой»", /(^|[^а-яё])не /i);
});

test("T-1529 AC-3: остановки, которые Studio продолжает: вопрос с адресатом, ответ Астериона, полный прогон", () => {
  need(LINES, "вопрос человеку — `stop` «вопрос» с `to_role`, `to`, `due_at`, `resume_point`",
    /`stop`|action: stop/, "«вопрос»", "`to_role`", "`to`", "`due_at`", "`resume_point`");
  need(LINES, "адресат `to` обязателен", /`to`[^.;]*обязател|обязател[^.;]*`to`|без `to`(?![_a-z])[^.;]*не/i);
  need(LINES, "есть вопрос Q — `wait_ref` «Q-…»", "`wait_ref`", "«Q-…»");
  need(LINES, "ответ Астериона не по PR — `wait` «событие другой операции», «Астерион: ответ»",
    /`wait`|action: wait/, "«событие другой операции»", "«Астерион: ответ»");
  need(LINES, "полный прогон — `wait` «прогон», «полный прогон <ветка>»", /`wait`|action: wait/, "«прогон»", "«полный прогон <ветка>»");
  need(LINES, "записи «остановка» с `waiting` остаются для старого диспетчера", /остановк/i, "`waiting`", /диспетчер/i);
});

test("T-1529 AC-4: продолжение «разработки» — четыре начала resume_point, дальше тот же файл, что и по старому поводу", () => {
  for (const start of ["ответ на вопрос:", "ответ Астериона:", "полный прогон <ветка>:", "автослияние не слило PR #N"]) {
    assert.ok(CALL.includes(start), `studio-call.md: нет начала продолжения «${start}»`);
  }
  const b = blocks(CALL).find((x) => x.text.includes("ответ на вопрос:"));
  const t = `${b.heading}\n${b.text}`;
  for (const word of [/зел[её]н/i, /красн/i, /отмен/i]) assert.match(CALL, word, `полный прогон: нет исхода ${word}`);
  assert.match(t, /resume_point|продолж/i, "названные начала не отнесены к продолжению");
  assert.match(CALL, /тот же файл|по старому поводу|как и по старому/i, "не сказано, что дальше — тот же файл, что по старому поводу");
});

test("T-1529 AC-5: есть запись «Трекер: сверка после слияния PR #N» — просьбу о сверке не пишет", () => {
  const line = (f, head) => read(f).split("\n").find((l) => l.startsWith(head)) ?? "";
  const p15 = line("task.md", "**15. ");
  const x = sentences(p15).find((s) => s.includes("«Трекер: сверка после слияния PR #N"));
  assert.ok(x, "task.md п.15: нет записи «Трекер: сверка после слияния PR #N»");
  assert.match(x, /не пиш|не прос|без просьбы|просьбы нет|просьбу не/i, "task.md п.15: при такой записи просьбу не пишут");
  assert.match(p15, /«Астерион, сверь после слияния:/, "без записи просьба — прежняя");
  assert.match(line("start.md", "4в. "), /`task\.md` п\.15|«Трекер: сверка после слияния PR #N/, "start.md 4в не ведёт к правилу");
});
