// node --test plugins/tdtl-team/skills/asterion/scripts/test_t1540_studio_call.mjs
// T-1540: раздел 9 навыка asterion знает два вызова от Studio — проверку PR (ФАБ-04.20) и проверку зерна (ФАБ-02.20).
// Спека — specs/T-1540/spec.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const skills = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (f) => readFileSync(join(skills, f), "utf8");
const S9 = read("asterion/9-studio-call.md");
const SKILL = read("asterion/SKILL.md");

// Проверка PR — слово в слово из origin/main (ba80b0a). Из п.1 взято всё, кроме оговорки про полный sha.
const PR_CLAIM =
  "**Взять попытку первым делом** — инструмент коннектора `claim_op` с `id` = `op` и `token` из блока. Отказ (чужой или просроченный `token`, ты автор изменения, у тебя нет роли, проверку уже взял другой) — одна строка в ответе запуска, что и почему, и конец: ничего не проверяешь и никуда не пишешь.";
const PR_LINES = [
  "2. **Проверить ровно `sha`** в `repo` по разделу 2 (`2-checks-in-pr.md`): `git fetch origin pull/<pr>/head` и рабочая копия на `sha`, стоп-список и дифф — против базы PR. Голова PR ушла дальше — всё равно смотришь только `sha`: вердикт относится к нему. Код PR не запускаешь, кроме того, что раздел 2 велит гонять.",
  "3. **Вердикт в Studio** — `review_verdict` с `id` = `op`, `sha` = полный `sha` из блока, `verdict`: «не ослаблена» или «ослаблена», `note` — одна-три строки, что смотрел (при «ослаблена» — что именно, чем грозит, как поправить). Отказ «SHA устарел» — в PR новый коммит, Studio откроет новую проверку: одна строка и конец, пункты 4–5 не делаешь.",
  "4. **Пересчитать допуск** — `gh api -X POST repos/TDTL-projects/<repo>/actions/workflows/merge-gate.yml/dispatches -f ref=main -f inputs[pr]=<pr>`: статус «Studio: допуск» на голове PR обновится. Это не CI и не слияние; сам не сливаешь.",
  "5. **Как раньше, для совместимости** — запись в журнал `task_id` и комментарий в PR меткой из SKILL.md: «Астерион: проверка не ослаблена — PR #N (коммит <6 знаков sha>)» или «Астерион: проверка ослаблена — PR #N: …» (раздел 2, последние пункты). Нет `task_id` — только комментарий в PR.",
  "Вердикт Studio «ослаблена» на этот `sha` не обходит ни автослияние, ни утверждение Ф8 (D-0199): исправляет автор в той же ветке, новый коммит — новая проверка.",
];

// Всё, что не прежние строки про PR: общее и проверка зерна. Утверждения про зерно ищем здесь, чтобы их не «закрыли» строки про PR.
const REST = S9.split("\n").filter((l) => !PR_LINES.includes(l));
const sentences = (lines) => lines.flatMap((l) => l.split(/(?<=[.!?])\s+/));
const has = (l, ...res) => res.every((r) => (typeof r === "string" ? l.includes(r) : r.test(l)));
const need = (list, what, ...res) => assert.ok(list.some((x) => has(x, ...res)), `9-studio-call.md: ${what}`);
const ONE_LINE = /одн(а строка|ой строкой|у строку)/i;
const END = /конец|так же/i;

test("T-1540 AC-1: два вида вызова по step_code; проверка PR — слово в слово", () => {
  assert.ok(S9.includes("`step_code`"), "9-studio-call.md: вид вызова не различается по `step_code`");
  for (const code of ["ФАБ-04.20", "ФАБ-02.20"]) assert.ok(S9.includes(code), `9-studio-call.md: нет шага ${code}`);
  assert.ok(S9.includes(PR_CLAIM), "п.1: взятие попытки и отказ изменились");
  assert.equal(S9.split("**Взять попытку первым делом**").length, 2, "общее (взять попытку, отказ) — один раз");
  const lines = S9.split("\n");
  let at = -1;
  for (const l of PR_LINES) {
    const i = lines.indexOf(l);
    assert.ok(i > at, `прежний пункт про PR изменён, пропал или переставлен: ${l.slice(0, 60)}`);
    at = i;
  }
  // Оговорка «нет полного sha — конец» действует только для проверки PR: в той же строке до неё или в заголовке над ней — ФАБ-04.20.
  let heading = "";
  let found = 0;
  for (const l of lines) {
    if (l.startsWith("#")) heading = l;
    for (const s of l.split(/(?<=[.!?])\s+/)) {
      if (!/нет (в нём )?полного `sha`/i.test(s) || /не причина|не повод|не основание/i.test(s)) continue;
      found++;
      const before = l.slice(0, l.indexOf(s) + s.length);
      assert.ok(before.includes("ФАБ-04.20") || heading.includes("ФАБ-04.20"), `оговорка про sha не отнесена к ФАБ-04.20: ${s}`);
    }
  }
  assert.ok(found > 0, "для ФАБ-04.20 пропала оговорка «нет полного `sha` — конец»");
});

test("T-1540 AC-1: factory-setup — задание облачной задачи Астериона различает SHA и версию зерна", () => {
  const s = read("factory-setup/SKILL.md");
  const part = s.slice(s.indexOf("## Астерион"));
  const text = part.split("```")[1] ?? "";
  assert.match(text, /9-studio-call\.md/, "factory-setup: нет текста задачи Астериона");
  assert.match(text, /ФАБ-04\.20[^.;]*ровно[^.;]*SHA/, "factory-setup: для ФАБ-04.20 — ровно этот SHA");
  assert.match(text, /ФАБ-02\.20[^.;]*ровно[^.;]*верси[^.;]*зерн/, "factory-setup: для ФАБ-02.20 — ровно эта версия зерна");
  assert.match(text, /claim_op/);
  assert.match(text, /«Астерион: вызова нет, ключ на месте»/);
});

test("T-1540 AC-2: блок ФАБ-02.20 — свои поля, без SHA и PR, и это не причина закончить; нет task_id или version — конец", () => {
  const fields = ["op", "token", "dispatch_no", "task_id", "repo", "version", "step_code", "role"];
  const block = REST.find((l) => l.includes("ФАБ-02.20") && fields.every((f) => new RegExp(`["\`]${f}["\`]`).test(l)));
  assert.ok(block, `9-studio-call.md: нет строки с блоком ФАБ-02.20 и полями ${fields.join(", ")}`);
  assert.ok(!/"(pr|sha)"\s*:/.test(block), "блок ФАБ-02.20: полей pr и sha в нём нет");
  need(REST, "не сказано, что без SHA и PR в блоке зерна — не причина закончить", /sha/i, /PR|`pr`/, /не причина|не повод|не основание/i);
  need(sentences(REST), "нет `task_id` или `version` — одна строка и конец", /нет/i, "`task_id`", "`version`", END);
  need(sentences(REST), "пропало «блока нет — конец»", /блока нет|нет блока/i);
});

test("T-1540 AC-3: зерно — claim_op, затем раздел 1 ровно той версии, затем seed_verdict с разбором целиком", () => {
  const rest = REST.join("\n");
  const claim = rest.indexOf("`claim_op`");
  const check = rest.indexOf("1-tech-and-seeds.md");
  assert.ok(check >= 0, "9-studio-call.md: зерно проверяется по разделу 1 (`1-tech-and-seeds.md`)");
  assert.ok(claim >= 0 && claim < check, "`claim_op` — раньше проверки зерна");
  assert.ok(rest.lastIndexOf("seed_verdict") > check, "`seed_verdict` — после проверки зерна");
  need(REST, "проверяется ровно версия из блока", /ровно/i, /верси/i, /из блока/i);
  need(REST, "`seed_verdict` с `id`, `version`, `verdict` «готово»/«не готово» и `note`",
    "seed_verdict", "`id`", "`version`", "`verdict`", "`note`", "«готово»", "«не готово»");
  need(REST, "в `note` — разбор целиком со строками «Как поправить (Имя): …»", "`note`", /целиком/i, "«Как поправить (");
});

test("T-1540 AC-4: другая версия или отказ Studio — одна строка и конец; пометка сторожа — не конец", () => {
  need(REST, "другая версия в `get_task` — одна строка и конец",
    "`get_task`", /верси/i, /друг|не та\b|не совпад|отлича|разош/i, ONE_LINE, END);
  need(REST, "отказы «версия устарела» и «вердикт на эту версию уже есть» — одна строка и конец, своих записей нет",
    "версия устарела", "вердикт на эту версию уже есть", ONE_LINE, /конец/i, /не пишешь|записей нет|своих записей|без записей/i);
  need(REST, "сторож пометил запись — убрать названный кусок из `note` и повторить `seed_verdict`, это не конец",
    /сторож/i, /убер|убир|убрать/i, "`note`", /повтор/i, "seed_verdict", /не конец|конца нет|не заканчива/i);
});

test("T-1540 AC-5: запись в журнал по зерну пишет Studio; сам второй раз не пишешь; допуск PR не пересчитывается", () => {
  need(REST, "запись «Астерион: готово / не готово (версия N)» пишет Studio по `seed_verdict`, сам не пишешь; вид «вердикт»",
    "Studio", "seed_verdict", "«Астерион: готово к разработке (версия N)»", /не готово/,
    /Studio[^.]*(пишет|запис)|(пишет|запис)[^.]*Studio/, /не пишешь|не дублиру|не повторяешь|втор(ым|ой) раз/i, /вид[а]? «вердикт»/);
  need(REST, "допуск PR для зерна не пересчитывается", /допуск|merge-gate/i, /не пересчит/i, /зерн/i);
});

test("T-1540 AC-6: таблица разделов и метки в SKILL.md говорят то же; шаг не из списка — конец", () => {
  const row = SKILL.split("\n").find((l) => l.startsWith("| вызов от Studio"));
  assert.ok(row, "asterion/SKILL.md: нет строки «вызов от Studio» в таблице разделов");
  for (const x of ["ФАБ-04.20", "ФАБ-02.20", "9-studio-call.md", "`claim_op`"]) {
    assert.ok(row.includes(x), `asterion/SKILL.md, строка вызова от Studio: нет ${x}`);
  }
  assert.match(row, /зерн/i, "asterion/SKILL.md, строка вызова от Studio: нет проверки зерна");
  const marks = SKILL.slice(SKILL.indexOf("## Метки"), SKILL.indexOf("## Чего не делаешь"));
  assert.ok(marks.split("\n").some((l) => has(l, "Studio", "seed_verdict")),
    "asterion/SKILL.md, «Метки»: не сказано, что по зерну из вызова метку пишет Studio по `seed_verdict`");
  need(sentences(REST), "шаг не из списка — одна строка и конец",
    /не из списка|друг(ой|ом) (шаг|`step_code`)|неизвестн|ни тот,? ни друг|ин(ой|ом) (шаг|`step_code`)/i, ONE_LINE, END);
});
