// node --test plugins/tdtl-team/skills/asterion/scripts/test_t1529_studio_occasions.mjs
// T-1529, часть 1: вызовы Астериона от Studio по поводу (`occasion`) — просьбы и сверка после слияния.
// Спека — specs/T-1529/spec.md, договор — specs/T-1529/data.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const skills = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (f) => readFileSync(join(skills, f), "utf8");
const S9 = read("asterion/9-studio-call.md");
const SKILL = read("asterion/SKILL.md");
const S3 = read("asterion/3-after-merge.md");

const CLAIM = "**Взять попытку первым делом**";
const sentences = (s) => s.split("\n").flatMap((l) => l.split(/(?<=[.!?])\s+/));
const ONE_LINE = /одн(а строка|ой строкой|у строку)/i;
const UNKNOWN = /незнаком|неизвестн|друг(ой|ом) |не из (списка|таблицы)/i;
const BEFORE_CLAIM = /(до|без) `?claim_op|`?claim_op`?[^.]*не зов/i;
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
  return out;
};
// Всё, что сказано про один повод: абзацы, где он назван (из таблицы — только его строка), и разделы под его заголовком.
const about = (name) => blocks(S9).flatMap((b) => {
  if (b.heading.includes(name)) return b.lines;
  if (b.lines[0].startsWith("|")) return b.lines.filter((l) => l.includes(name));
  return b.lines.some((l) => l.includes(name)) ? b.lines : [];
}).join("\n");

test("T-1529 AC-6: asterion_call — каждая просьба без ответа по своему разделу; всё отвечено — end «отвечать нечего»", () => {
  const t = about("asterion_call");
  assert.ok(t, "9-studio-call.md: нет повода asterion_call");
  const has = (what, re) => assert.match(t, re, `asterion_call: ${what}`);
  has("просьбы «Астерион, …»", /«Астерион, /);
  has("в задаче из блока", /`task_id`|в (этой )?задаче/);
  has("только без ответа после них", /без[^.;|]{0,30}(ответ|запис|комментар)|неотвеч|ещё не отвеч/i);
  has("задача может быть «Готово»", /«Готово»/);
  has("каждая — по своему разделу", /кажд[^.;|]*раздел|раздел[^.;|]*кажд/i);
  has("запись меткой", /метк/i);
  has("`end`", /`end`|action: end/);
  has("в `note` «отвечать нечего»", /«отвечать нечего»/);
  const lines = S9.split("\n").filter((l) => !l.startsWith("3. **Вердикт в Studio**"));
  assert.ok(lines.some((l) => /слабее/i.test(l) && /раздел[а-я]* 2|2-checks-in-pr/.test(l)),
    "«стала ли проверка слабее» из просьбы — записью раздела 2");
  assert.ok(lines.some((l) => l.includes("review_verdict") && l.includes("ФАБ-04.20") && /только/i.test(l)),
    "`review_verdict` — только по операции ФАБ-04.20");
});

test("T-1529 AC-7: after_merge — названное расхождение по разделу 3, и в полосе 1", () => {
  const t = about("after_merge");
  assert.ok(t, "9-studio-call.md: нет повода after_merge");
  const has = (what, re) => assert.match(t, re, `after_merge: ${what}`);
  has("поле `pr`", /`pr`|"pr"/);
  has("поле `sha` — слитый коммит", /\bsha\b[^|;.]{0,40}слит|слит[^|;.]{0,40}\bsha\b/i);
  has("поле `mismatch`", /mismatch/);
  for (const v of ["«слито не проверенное»", "«main красный»", "«выкатка упала»"]) has(`расхождение ${v}`, new RegExp(v));
  has("по разделу 3", /раздел[а-я]* 3|3-after-merge/);
  has("итог — метки раздела 3", /метк|«Астерион: (после слияния|доделка)/i);
  // в разделе 3 исключение стоит раньше, чем «полоса 1 — сверки нет» успевает закончить запуск
  const x = sentences(S3).find((s) => /after_merge/.test(s) && /полос[аеуы] 1/i.test(s));
  assert.ok(x, "3-after-merge.md: не сказано про полосу 1 в вызове after_merge");
  assert.match(x, /не освобожда|и в полос|всё равно|тоже|не в сч[её]т|не действует|не относится|не про/i,
    "3-after-merge.md: полоса 1 от сверки по after_merge не освобождает");
  const end = S3.indexOf("«Астерион: после слияния PR #N — полоса 1, сверки нет»");
  assert.ok(end > 0 && S3.indexOf(x) < end, "3-after-merge.md: исключение стоит после записи «полоса 1, сверки нет»");
});

test("T-1529 AC-8: вид вызова — step_code или occasion; незнакомый и блок без обоих — конец до claim_op; конец дела и среда", () => {
  const lines = S9.split("\n");
  assert.match(lines.find((l) => l.startsWith("Когда:")) ?? "", /occasion/, "9-studio-call.md, «Когда»: вид вызова и по `occasion`");
  const stop = lines.find((s) => s.includes("occasion") && s.includes("step_code") && UNKNOWN.test(s) &&
    /без обоих|ни `?(step_code|occasion)`?,? ни/i.test(s) && ONE_LINE.test(s) && /конец/i.test(s) && BEFORE_CLAIM.test(s));
  assert.ok(stop, "9-studio-call.md: незнакомый `occasion`, `step_code` и блок без обоих — одна строка и конец до claim_op");
  assert.ok(S9.indexOf(stop) < S9.indexOf(CLAIM), "отказ стоит до взятия попытки");
  assert.ok(blocks(S9).some((b) => {
    const t = b.lines.join("\n");
    return /`end`|action: end/.test(t) && t.includes("«сделано»") && /`note`/.test(t) && /occasion|повод/i.test(`${b.heading}\n${t}`);
  }), "9-studio-call.md: дело по поводу кончается `end` «сделано» с `note`");
  const env = blocks(S9).find((b) => b.lines.join("\n").includes("«среда отказала»"));
  assert.ok(env, "9-studio-call.md: нет остановки «среда отказала»");
  const envText = env.lines.join("\n");
  assert.ok(!/оба вида вызова/.test(envText) || /occasion|повод/i.test(envText),
    "правило о среде покрывает и дела по поводу, а не только два прежних вида");

  const row = SKILL.split("\n").find((l) => l.startsWith("| вызов от Studio")) ?? "";
  for (const x of ["occasion", "asterion_call", "after_merge"]) assert.ok(row.includes(x), `asterion/SKILL.md, вызов от Studio: нет ${x}`);

  const setup = read("factory-setup/SKILL.md");
  const task = setup.slice(setup.indexOf("## Астерион")).split("```")[1] ?? "";
  const s = sentences(task).find((y) => y.includes("occasion") && y.includes("step_code") && /незнаком|неизвестн|друг(ой|ом) /i.test(y));
  assert.ok(s, "factory-setup: в тексте задачи Астериона нет незнакомого `step_code` или `occasion`");
  assert.match(s, /одн(а строка|ой строкой|у строку)|закончи строкой/i, "factory-setup: одна строка");
  assert.match(s, /конец|закончи/i, "factory-setup: конец");
  assert.match(s, BEFORE_CLAIM, "factory-setup: до claim_op");
  assert.ok(task.indexOf(s) < task.indexOf("прими эту попытку"), "factory-setup: отказ стоит до «прими эту попытку»");
});

test("T-1529 AC-9: README, строка asterion — вызовы от Studio о просьбах и сверке после слияния", () => {
  const readme = readFileSync(join(skills, "..", "..", "..", "README.md"), "utf8");
  const row = readme.split("\n").find((l) => l.startsWith("| `asterion`"));
  assert.ok(row, "README.md: нет строки `asterion`");
  const i = row.search(/вызов[а-я]* (от )?Studio/i);
  assert.ok(i >= 0, "README.md, asterion: нет вызова от Studio");
  assert.match(row.slice(i), /просьб|asterion_call/i, "README.md, asterion: не назван вызов по просьбе");
  assert.match(row.slice(i), /после слияния|after_merge/i, "README.md, asterion: не назван вызов на сверку после слияния");
});
