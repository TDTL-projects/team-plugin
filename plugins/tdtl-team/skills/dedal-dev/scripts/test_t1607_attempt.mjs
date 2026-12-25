// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1607_attempt.mjs
// T-1607: в запуске от Studio Дедал называет номер попытки (`attempt`) и кончает запуск на отказе по прежней попытке.
// Спека — specs/T-1607/spec.md. Каждое место вызова проверяется отдельно; тест сам убирает `attempt` из места в копии текста.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dd = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dd, f), "utf8");
const CALL = read("studio-call.md");

const FIELD = /`attempt(`|\s*[=:])/; // `attempt`, `attempt = N`; код `op_attempt_stale` полем не считается
const strip = (s) => s.replace(/`attempt(`|\s*[=:][^`]*`)/g, "");
const STALE = /прежн[а-яё]* попытк|op_attempt_stale|уже не ид[её]т/i;
const NOT = /(^|[^а-яё])(ни|не|нет|без|нельзя|никак[а-яё]*)([^а-яё]|$)/i;
const sentences = (s) => s.split("\n").flatMap((l) => l.split(/(?<=[.!?])\s+/));

const lineOf = (text, pred) => text.split("\n").find(pred) ?? "";
// Пункт списка «N. …» вместе со строками под ним — до следующего пункта.
const item = (text, n) => {
  const lines = text.split("\n");
  const from = lines.findIndex((l) => l.startsWith(`${n}. `));
  if (from < 0) return "";
  let to = from + 1;
  while (to < lines.length && lines[to].trim() && !/^\d+\. /.test(lines[to])) to++;
  return lines.slice(from, to).join("\n");
};
const section = (text, title) => {
  const from = text.indexOf(`## ${title}`);
  if (from < 0) return "";
  const to = text.indexOf("\n## ", from + 3);
  return text.slice(from, to < 0 ? undefined : to);
};
// Общее для «разработки» — всё до дел по поводу.
const common = (text) => text.slice(0, text.indexOf("## Дело по поводу"));

// Есть ли поле рядом с вызовом: предложение, где назван вызов, несёт `attempt` (предложение об отказе не в счёт).
const near = (scope, call, ...more) =>
  sentences(scope).some((s) => !STALE.test(s) && [FIELD, ...call, ...more].every((r) => r.test(s)));

// Место = куски текста, в одном из которых поле должно стоять рядом с вызовом.
const bullet = (text, mark) => lineOf(section(text, "Остановки"), (l) => l.startsWith("- ") && l.includes(mark));
const intro = (text) => lineOf(section(text, "Остановки"), (l) => l.startsWith("Сначала") && l.includes("`op_step`"));
const stops = (name, mark, call) => ({
  name,
  scopes: (t) => [bullet(t, mark), intro(t)],
  has: (t) => near(bullet(t, mark), [call]) || near(intro(t), [/`op_step`/]),
});
const line = (name, scope, ...res) => ({ name, scopes: (t) => [scope(t)], has: (t) => near(scope(t), res) });
const inCase = (mark) => (t) => lineOf(section(t, "Дело по поводу"), (l) => l.includes(mark));

const PLACES = [
  line("п.3, `report_pr` с `op_id` = `op`", (t) => item(t, 3), /`report_pr`/, /`op_id`\s*(=|—|:)\s*`op`/),
  line("п.4, `op_step` `wait`", (t) => item(t, 4), /`(action: )?wait`/),
  line("дело по поводу, `op_step` `end`", inCase("«сделано»"), /`end`/, /«сделано»/),
  line("дело по поводу, `op_step` `stop` по вине среды", inCase("«среда отказала»"), /`stop`/, /«среда отказала»/),
  line("дело по поводу, `report_pr` у `automerge`", (t) => lineOf(section(t, "Дело по поводу"), (l) => l.includes("`automerge`") && l.includes("`report_pr`")),
    /`automerge`/, /`report_pr`/),
  stops("остановки: вопрос человеку, `stop`", "«вопрос»", /`stop`/),
  stops("остановки: ответ Астериона, `wait`", "«Астерион: ответ»", /`wait`/),
  stops("остановки: полный прогон, `wait`", "«полный прогон <ветка>»", /`wait`/),
];

test("T-1607 AC-1: номер попытки из claim_op этого запуска — `attempt` в каждом op_step и в report_pr, там же `op_id` = `op`", () => {
  const head = common(CALL).split("\n").find((l) =>
    /`claim_op`/.test(l) && FIELD.test(l) && /номер[а-яё]* попытки|«попытка N»|попытк[а-яё]* N/i.test(l));
  assert.ok(head, "studio-call.md: не сказано запомнить номер попытки из ответа `claim_op` и передавать его `attempt`");
  assert.match(head, /(этого|этот|своего) (же )?запуск/i, "номер — из ответа `claim_op` этого запуска");
  assert.ok(sentences(common(CALL)).some((s) => [/`get_op`/, /`list_ops`/, /отказ/i, NOT].every((r) => r.test(s))),
    "studio-call.md: не сказано, что номер не берут из `get_op`, `list_ops` и текста отказа");
  assert.ok(sentences(common(CALL)).some((s) => [FIELD, /`op_step`/, /`report_pr`/, /кажд|всех|все /i].every((r) => r.test(s))),
    "studio-call.md: нет общего правила «`attempt` в каждом `op_step` и `report_pr`»");

  for (const p of PLACES) assert.ok(p.has(CALL), `studio-call.md, ${p.name}: рядом с вызовом нет поля`);
  // проверка самой проверки: без `attempt` в одном этом месте она падает
  for (const p of PLACES) {
    const broken = p.scopes(CALL).filter(Boolean).reduce((t, s) => t.replace(s, strip(s)), CALL);
    assert.ok(!p.has(broken), `проверка не ловит пропажу поля: ${p.name}`);
  }
});

// Правило об отказе — абзац с дословными словами базы; под своим заголовком «…прежн…» — весь раздел.
const rule = () => {
  const blocks = [];
  let heading = "";
  let cur = null;
  for (const l of CALL.split("\n")) {
    if (l.startsWith("#")) { heading = l; cur = null; continue; }
    if (!l.trim()) { cur = null; continue; }
    if (!cur) blocks.push((cur = { heading, lines: [] }));
    cur.lines.push(l);
  }
  const hit = blocks.find((b) => b.lines.join("\n").includes("замолчал, и сверка закрыла его"));
  if (!hit) return "";
  const own = /прежн/i.test(hit.heading);
  return blocks.filter((b) => (own ? b.heading === hit.heading : b === hit))
    .map((b) => `${own ? `${b.heading}\n` : ""}${b.lines.join("\n")}`).join("\n");
};

test("T-1607 AC-3: отказ по прежней попытке — узнаётся по трём словам базы, одна строка и конец, дальше ничего", () => {
  const r = rule();
  assert.ok(r, "studio-call.md: нет правила об отказе по прежней попытке");
  assert.match(r, /`op_attempt_stale`/, "код отказа назван");
  assert.match(r, /Попытка [^«»:]{1,8} операции [^«»:]{1,8} уже не ид[её]т/, "слова базы: попытка уже не идёт");
  assert.match(r, /Операция [^«»:]{1,8} уже не ид[её]т: работу по задаче вед[её]т другая/, "слова базы: операция уже не идёт");
  assert.match(r, /запусков замолчал, и сверка закрыла его/, "слова базы: запуск замолчал");
  assert.doesNotMatch(r, /из е[её] запусков замолчал/, "третий отказ бывает и без «её» — узнавать по общим словам");
  assert.ok(sentences(r).some((s) => /одн(а строка|ой строкой|у строку)/i.test(s) && /ответе запуска/.test(s) && /конец/i.test(s)),
    "одна строка в ответе запуска и конец");

  const no = sentences(r).filter((s) => NOT.test(s)).join("\n");
  const banned = [
    ["повтор", /повтор/i],
    ["записи в задачу", /запис[а-яё]* в задачу/i],
    ["запись «запуск закончен»", /«[^»]*запуск закончен/i],
    ["строка расхода", /строк[а-яё]* расхода/i],
    ["смена статуса", /статус/i],
    ["push", /push/],
    ["новые вызовы по этой операции", /вызов[а-яё]*[^.;]*по (этой |ней |той )?(операци|ней)/i],
    ["`dev_run` `end` и `report`", /`dev_run`[^.;]*`end`[^.;]*`report`/],
    ["`op_mark`", /`op_mark`/],
    ["комментарий в PR", /комментари[а-яё]* в PR/i],
    ["метка", /(^|[^а-яё])метк[аиу]/i],
  ];
  for (const [what, re] of banned) assert.match(no, re, `после отказа не запрещено: ${what}`);
  assert.ok(sentences(r).some((s) => /«Конц[а-яё]* запуска»/.test(s) && /сильнее|важнее|главнее|вместо|отменяет|не действует/i.test(s)),
    "сказано, что правило сильнее «Конца запуска»");

  // исключение у `wait` стоит до «это не ошибка» и «по другой причине — разбери»
  const p4 = item(CALL, 4);
  const at = p4.search(STALE);
  assert.ok(at >= 0 && at < p4.indexOf("это не ошибка"), "п.4: отказ по прежней попытке не исключён до «это не ошибка» и «разбери её»");
});

test("T-1607 AC-4: «работу не останавливаешь» у report_pr остаётся для других отказов; прежняя попытка исключена там же", () => {
  const p3 = item(CALL, 3);
  const keep = p3.indexOf("работу не останавливаешь");
  assert.ok(keep >= 0 && /строка в журнал задачи/.test(p3), "п.3: правило для других отказов пропало");
  const at = p3.search(STALE);
  assert.ok(at >= 0 && at < keep, "п.3: отказ по прежней попытке не исключён до правила «работу не останавливаешь»");
  assert.ok(sentences(p3).some((s) => STALE.test(s) && /кроме|исключ|конец|конч|не (это|сюда|про|относ|этот)/i.test(s)),
    "п.3: не сказано, что отказ по прежней попытке — не из этого правила");
});

test("T-1607 AC-5: без блока Studio всё по-прежнему — номер только в запуске от Studio, op_mark без `attempt`", () => {
  assert.ok(common(CALL).split("\n").some((l) => FIELD.test(l) && /только[^.;]{0,40}Studio/i.test(l)),
    "studio-call.md: не сказано, что `attempt` — только в запуске от Studio");
  assert.ok(read("refs/fab-marks.md").includes("`attempt` не передаёшь"), "refs/fab-marks.md: `op_mark` — без `attempt`");
  const others = [...readdirSync(dd), ...readdirSync(join(dd, "refs")).map((f) => `refs/${f}`)]
    .filter((f) => f.endsWith(".md") && f !== "studio-call.md" && f !== "refs/fab-marks.md");
  for (const f of others) assert.doesNotMatch(read(f), FIELD, `${f}: номер попытки вне запуска от Studio не требуется`);
});
