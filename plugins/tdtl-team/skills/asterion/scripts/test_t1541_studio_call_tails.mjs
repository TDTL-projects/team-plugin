// node --test plugins/tdtl-team/skills/asterion/scripts/test_t1541_studio_call_tails.mjs
// T-1541: хвосты T-1540 в вызове от Studio — остановка по вине среды, нумерация, метка, задание в factory-setup, README.
// Спека — specs/T-1541/spec.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const skills = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (f) => readFileSync(join(skills, f), "utf8");
const S9 = read("asterion/9-studio-call.md");
const SKILL = read("asterion/SKILL.md");

const CLAIM = "**Взять попытку первым делом**";
const sentences = (s) => s.split("\n").flatMap((l) => l.split(/(?<=[.!?])\s+/));
const ONE_LINE = /одн(а строка|ой строкой|у строку)/i;

// Абзац — непустые строки подряд; heading — ближайший заголовок над ним.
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

test("T-1541 AC-1: проверку взял, а проверить не вышло по вине среды — op_step stop, общее для обоих видов вызова", () => {
  const b = blocks(S9).find((x) => x.lines.join("\n").includes("«среда отказала»"));
  assert.ok(b, "9-studio-call.md: нет остановки с `code` «среда отказала»");
  assert.doesNotMatch(b.heading, /ФАБ-0[24]\.20/, "правило об остановке — общее, не внутри части одного вида вызова");
  // строка п.1 не в счёт: в ней свои «одна строка» и «конец» про отказ claim_op
  const t = b.lines.filter((l) => !l.includes(CLAIM)).join("\n");
  const has = (what, re) => assert.match(t, re, `остановка по вине среды: ${what}`);
  has("попытка уже взята", /взят|взял|после `claim_op`/i);
  has("условие — по вине среды", /по вине сред|из-за сред|мешает сред/i);
  has("`op_step`", /`op_step`/);
  has("`stop`", /`stop`/);
  has("`id` = `op`", /`id` = `op`/);
  has("`code` «среда отказала»", /`code`[^`]*«среда отказала»/);
  has("`to_role` «СТД.администратор»", /`to_role`[^.]*СТД\.администратор/);
  has("`resume_point` — с чего продолжить", /`resume_point`/);
  has("`resume_point`: с чего продолжить", /продолж/i);
  has("причину — и в `resume_point` (`note` в «Фабрика сейчас» не видна)",
    /(причин|что (именно )?не )[^`]*`resume_point`|`resume_point`[^`]*(причин|что (именно )?не |не открыл)/i);
  has("`due_at` — сутки от сейчас", /`due_at`[^`]*сутк/i);
  has("`due_at` по времени Алматы", /`due_at`[^`]*Алмат/i);
  has("`note` — что именно не открылось", /`note`[^`]*(что|причин)|что (именно )?не открыл[^`]*`note`/i);
  has("потом одна строка", ONE_LINE);
  has("и конец", /конец/i);
  has("вердикт наугад не пишется", /вердикт[^.]*(наугад|не пиш|не став|не вынос)|(наугад|не пиш|не став|не вынос)[^.]*вердикт/i);
  const s = sentences(t);
  assert.ok(s.some((x) => x.includes("«сбой»") && x.includes("`end`") && /(^|[^а-яё])не /i.test(x)), "не сказано, что `end` «сбой» не используется");
  assert.ok(s.some((x) => x.includes("«Астерион: проблема среды") && /сначала|до (остановк|`stop`|`op_step`)|перед|раньше|потом|затем/i.test(x)),
    "сначала запись «Астерион: проблема среды: …» (T-1313), потом `stop`");
  has("запись о проблеме среды — вид «ход»", /вид[а]? «ход»/);
  assert.ok(s.some((x) => x.includes("`op_step`") && /не отвеча|не отвеч|молчит|недоступ/i.test(x) && ONE_LINE.test(x) && /конец/i.test(x)),
    "`op_step` сам не отвечает — одна строка и конец");
});

test("T-1541 AC-2: зерно, версия другая уже после claim_op — операцию гасит сама Studio, останавливать не надо", () => {
  const l = S9.split("\n").find((x) => x.includes("`get_task`") && /верси/i.test(x) && /друг/i.test(x));
  assert.ok(l, "9-studio-call.md: нет пункта о другой версии зерна");
  assert.match(l, /Studio[^.]*(гас|отмен|снима|закрыва|закроет)|(гас|отмен|снима|закрыва|закроет)[^.]*Studio/i, "не сказано, что операцию гасит сама Studio");
  assert.match(l, /не (надо|нужно)[^.]*(останавлива|`stop`)|(останавлива|`stop`|`op_step`)[^.]*не (надо|нужно|нужен|зов[её]шь)|не останавлива/i,
    "не сказано, что останавливать операцию не надо");
});

test("T-1541 AC-3: «п.1» в разделе 9 один — взятие попытки; в отказах claim_op назван автор зерна", () => {
  const ones = S9.split("\n").filter((l) => /^\s*1[.)]\s/.test(l));
  assert.equal(ones.length, 1, `пунктов «1.» в разделе 9 — ${ones.length}, «п.1» читается двояко`);
  assert.ok(ones[0].includes(CLAIM), "п.1 — взятие попытки");
  assert.match(ones[0], /автор(а|ом)? зерна/i, "в отказах `claim_op` не назван автор зерна");
});

test("T-1541 AC-4: фраза под таблицей меток называет метку дословно — «к разработке не готово»", () => {
  const l = SKILL.split("\n").find((x) => !x.startsWith("|") && x.includes("seed_verdict"));
  assert.ok(l, "asterion/SKILL.md: нет фразы о метке по зерну из вызова");
  assert.match(l, /к разработке не готово/, "метка названа не дословно");
  assert.ok(!l.includes("«не готово»"), "в той же фразе осталась метка «не готово»");
});

test("T-1541 AC-5: factory-setup — в задании Астериона незнакомый step_code: одна строка и конец до claim_op", () => {
  const s = read("factory-setup/SKILL.md");
  const text = s.slice(s.indexOf("## Астерион")).split("```")[1] ?? "";
  assert.match(text, /9-studio-call\.md/, "factory-setup: нет текста задачи Астериона");
  const x = sentences(text).find((y) => y.includes("step_code") && /друг|незнаком|неизвестн|ин(ой|ом) |не из |ни ФАБ/i.test(y));
  assert.ok(x, "factory-setup: в тексте задачи Астериона нет случая незнакомого step_code");
  assert.match(x, /одн(а строка|ой строкой|у строку)|закончи строкой/i, "незнакомый step_code: одна строка");
  assert.match(x, /конец|закончи/i, "незнакомый step_code: конец");
  assert.match(x, /до `?claim_op|claim_op`? не |без `?claim_op|не зов\S* `?claim_op/i, "незнакомый step_code: до claim_op");
  assert.ok(text.indexOf(x) < text.indexOf("прими эту попытку"), "исключение стоит до «прими эту попытку»");
});

test("T-1541 AC-6: п.1 ниже проверки ловится; строка asterion в README называет оба вызова от Studio", () => {
  const CHECKS = ["2-checks-in-pr.md", "1-tech-and-seeds.md"];
  const at = (lines, f) => lines.findIndex((l) => !l.startsWith("#") && l.includes(f));
  const orderOk = (text) => {
    const lines = text.split("\n");
    const claim = lines.findIndex((l) => l.includes(CLAIM));
    return claim >= 0 && CHECKS.every((f) => at(lines, f) > claim);
  };
  assert.ok(orderOk(S9), "9-studio-call.md: взятие попытки стоит не раньше обеих проверок");
  // проверка самой проверки: п.1, перенесённый ниже каждой из проверок, она ловит
  for (const f of CHECKS) {
    const lines = S9.split("\n");
    const [claim] = lines.splice(lines.findIndex((l) => l.includes(CLAIM)), 1);
    lines.splice(at(lines, f) + 1, 0, claim);
    assert.ok(!orderOk(lines.join("\n")), `тест порядка не видит п.1 ниже проверки по ${f}`);
  }
  const readme = readFileSync(join(skills, "..", "..", "..", "README.md"), "utf8");
  const row = readme.split("\n").find((l) => l.startsWith("| `asterion`"));
  assert.ok(row, "README.md: нет строки `asterion`");
  const i = row.search(/вызов[а-я]* (от )?Studio/i);
  assert.ok(i >= 0, "README.md, asterion: нет вызова от Studio");
  assert.match(row.slice(i), /PR/, "README.md, asterion: не назван вызов на проверку PR");
  assert.match(row.slice(i), /з[её]рн/i, "README.md, asterion: не назван вызов на проверку зерна");
});
