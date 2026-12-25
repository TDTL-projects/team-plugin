// node --test plugins/tdtl-team/skills/asterion/scripts/test_t1607_attempt.mjs
// T-1607: в вызове от Studio Астерион называет номер попытки (`attempt`) и кончает запуск на отказе по прежней попытке.
// Спека — specs/T-1607/spec.md. Каждое место вызова проверяется отдельно; тест сам убирает `attempt` из места в копии текста.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const S9 = readFileSync(join(dir, "9-studio-call.md"), "utf8");

const FIELD = /`attempt(`|\s*[=:])/; // `attempt`, `attempt = N`; код `op_attempt_stale` полем не считается
const strip = (s) => s.replace(/`attempt(`|\s*[=:][^`]*`)/g, "");
const STALE = /прежн[а-яё]* попытк|op_attempt_stale|уже не ид[её]т/i;
const NOT = /(^|[^а-яё])(ни|не|нет|без|нельзя|никак[а-яё]*)([^а-яё]|$)/i;
const sentences = (s) => s.split("\n").flatMap((l) => l.split(/(?<=[.!?])\s+/));

// Абзац — непустые строки подряд вместе с ближайшим заголовком над ними.
const BLOCKS = (() => {
  const out = [];
  let heading = "";
  let cur = null;
  for (const l of S9.split("\n")) {
    if (l.startsWith("#")) { heading = l; cur = null; continue; }
    if (!l.trim()) { cur = null; continue; }
    if (!cur) out.push((cur = { heading, lines: [] }));
    cur.lines.push(l);
  }
  return out.map((b) => ({ heading: b.heading, text: b.lines.join("\n") }));
})();

const lineOf = (text, pred) => text.split("\n").find(pred) ?? "";
const block = (text, mark) => text.split(/\n\s*\n/).find((b) => b.includes(mark)) ?? "";
// От строки, начинающейся с `head`, до следующего пункта списка или пустой строки.
const item = (text, head) => {
  const lines = text.split("\n");
  const from = lines.findIndex((l) => l.startsWith(head));
  if (from < 0) return "";
  let to = from + 1;
  while (to < lines.length && lines[to].trim() && !/^(\d+\. |#)/.test(lines[to])) to++;
  return lines.slice(from, to).join("\n");
};
const ПР = (t) => item(t, "3. **Вердикт в Studio**");

// Место: кусок текста и вызов, рядом с которым (в том же предложении) стоит поле; предложение об отказе не в счёт.
const place = (name, scope, ...call) => ({
  name,
  scope,
  has: (t) => sentences(scope(t)).some((s) => !STALE.test(s) && [FIELD, ...call].every((r) => r.test(s))),
});
const PLACES = [
  place("«не вышло проверить по вине среды», `op_step` `stop`", (t) => block(t, "«среда отказала»"), /`op_step`/, /`stop`/),
  place("конец дела по поводу, `op_step` `end`", (t) => lineOf(t, (l) => l.includes("«сделано»") && l.includes("`end`")), /`end`/, /«сделано»/),
  place("`asterion_call`, всё отвечено — `end`", (t) => lineOf(t, (l) => l.includes("«отвечать нечего»")), /`end`/),
  place("ФАБ-04.20 п.3, `review_verdict`", ПР, /`review_verdict`/),
  place("ФАБ-02.20 п.4, `seed_verdict`", (t) => item(t, "4. **Вердикт в Studio** — `seed_verdict`"), /`seed_verdict`/),
  place("ФАБ-02.20 п.5, повтор после сторожа", (t) => item(t, "5. **Отказ Studio**"), /повтор[а-яё]* `seed_verdict`/),
];

test("T-1607 AC-2: номер попытки из claim_op — `attempt` в op_step, review_verdict и seed_verdict во всех трёх видах вызова", () => {
  const common = S9.slice(0, S9.indexOf("\n### "));
  const head = common.split("\n").find((l) =>
    /`claim_op`/.test(l) && FIELD.test(l) && /номер[а-яё]* попытки|«попытка N»|попытк[а-яё]* N/i.test(l));
  assert.ok(head, "9-studio-call.md: не сказано запомнить номер попытки из ответа `claim_op` и передавать его `attempt`");
  assert.match(head, /(этого|этот|своего) (же )?запуск/i, "номер — из ответа `claim_op` этого запуска");
  assert.ok(sentences(common).some((s) => [/`get_op`/, /`list_ops`/, /отказ/i, NOT].every((r) => r.test(s))),
    "9-studio-call.md: не сказано, что номер не берут из `get_op`, `list_ops` и текста отказа");
  assert.ok(sentences(common).some((s) =>
    [FIELD, /`op_step`/, /`review_verdict`/, /`seed_verdict`/, /кажд|всех|все /i].every((r) => r.test(s))),
  "9-studio-call.md: нет общего правила «`attempt` в каждом `op_step`, `review_verdict`, `seed_verdict`»");

  for (const p of PLACES) assert.ok(p.has(S9), `9-studio-call.md, ${p.name}: рядом с вызовом нет поля`);
  // проверка самой проверки: без `attempt` в одном этом месте она падает
  for (const p of PLACES) {
    const s = p.scope(S9);
    assert.ok(!p.has(S9.replace(s, strip(s))), `проверка не ловит пропажу поля: ${p.name}`);
  }
});

test("T-1607 AC-3: отказ по прежней попытке — узнаётся по трём словам базы, одна строка и конец, дальше ничего", () => {
  const hit = BLOCKS.find((b) => b.text.includes("замолчал, и сверка закрыла его"));
  assert.ok(hit, "9-studio-call.md: нет правила об отказе по прежней попытке");
  assert.doesNotMatch(hit.heading, /ФАБ-0[24]\.20|asterion_call|after_merge/, "правило — общее для всех видов вызова");
  const own = /прежн/i.test(hit.heading);
  const r = BLOCKS.filter((b) => (own ? b.heading === hit.heading : b === hit))
    .map((b) => `${own ? `${b.heading}\n` : ""}${b.text}`).join("\n");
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
    ["смена статуса", /статус/i],
    ["push", /push/],
    ["новые вызовы по этой операции", /вызов[а-яё]*[^.;]*по (этой |ней |той )?(операци|ней)/i],
  ];
  for (const [what, re] of banned) assert.match(no, re, `после отказа не запрещено: ${what}`);

  // после отказа на review_verdict допуск и комментарий (пп.4–5) не делаются
  assert.ok(sentences(ПР(S9)).some((s) => STALE.test(s) && /4\s*[–—-]\s*5|так же|то же самое/.test(s)),
    "ФАБ-04.20 п.3: после отказа по прежней попытке пп.4–5 не делаются");
});

test("T-1607 AC-5: номер попытки — только в вызове от Studio: другие разделы asterion его не требуют", () => {
  assert.ok(S9.split("\n").some((l) => FIELD.test(l) && /только[^.;]{0,40}Studio/i.test(l)),
    "9-studio-call.md: не сказано, что `attempt` — только в вызове от Studio");
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".md") && f !== "9-studio-call.md")) {
    assert.doesNotMatch(readFileSync(join(dir, f), "utf8"), FIELD, `${f}: номер попытки вне вызова от Studio не требуется`);
  }
});
