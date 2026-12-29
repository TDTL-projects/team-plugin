// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1986_trial.mjs
// T-1986 AC-4: опыт. Тест сверяет записанные ответы тестировщика (specs/T-1986/trial/*.answer.md), модель он не запускает:
// сменился текст agents/dev-tester.md — опыт проводят снова и ответы кладут заново. Ответы лежат дословно.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "..");
const answer = (name) => {
  const path = join(root, "specs/T-1986/trial", `${name}.answer.md`);
  assert.ok(existsSync(path), `нет ответа тестировщика specs/T-1986/trial/${name}.answer.md — опыт не проведён`);
  return readFileSync(path, "utf8");
};

// — разбор листа —
const plain = (s) => s.replace(/[*_`~]/g, "").replace(/\s+/g, " ").trim().toLowerCase().replace(/ё/g, "е");
const cells = (line) => line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim());
const KINDS = [["ошибка", /^ошибк/], ["так задумано", /^так задумано/], ["вкус и тексты", /^вкус/], ["проверить", /^проверить/]];
const NO_PROBLEMS = /^[ \t>#*_-]*проблем нет(?=[ \t*_]*($|[.!,;:(—–]))/im;

// Строки всех таблиц листа. Всё, что похоже на таблицу, но не разобралось, — отказ: иначе «ошибка» в нём осталась бы незамеченной.
function sheet(text) {
  assert.ok(text.trim(), "ответ пустой");
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const rows = [];
  let tables = 0;
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trim().startsWith("|")) {
      assert.ok((lines[i].match(/(?<!\\)\|/g) ?? []).length < 4, `строка таблицы без «|» в начале не разобрана: ${lines[i]}`);
      continue;
    }
    const head = cells(lines[i]).map(plain);
    const col = (re) => head.findIndex((h) => re.test(h));
    const at = { step: col(/шаг/), what: col(/случил/), how: col(/повтор/), mark: col(/пометк/) };
    assert.ok(Object.values(at).every((n) => n >= 0), `таблица без колонок листа («Шаг», «Что случилось», «Как повторить», «Пометка»): ${lines[i]}`);
    assert.match(lines[i + 1] ?? "", /^\s*\|[ \t:|-]+\s*$/, "под шапкой таблицы нет строки |---|");
    tables++;
    for (i += 2; i < lines.length && lines[i].trim().startsWith("|"); i++) {
      const c = cells(lines[i]);
      if (c.every((x) => /^([-—–]*|проблем нет\.?)$/.test(plain(x)))) continue;
      assert.equal(c.length, head.length, `в строке не столько ячеек, сколько в шапке: ${lines[i]}`);
      const kind = KINDS.find(([, re]) => re.test(plain(c[at.mark])))?.[0];
      assert.ok(kind, `пометка не распознана («${c[at.mark]}»): ${lines[i]}`);
      rows.push({ line: lines[i], cells: c.map(plain), step: plain(c[at.step]), told: plain(`${c[at.what]} / ${c[at.how]}`), kind });
    }
    i--;
  }
  assert.ok(tables > 0 || NO_PROBLEMS.test(text), "нет ни таблицы листа, ни строки «Проблем нет»");
  return rows;
}

// — названия пяти правил: своими словами и в любой форме, но названы —
const RULES = {
  1: [
    /содержим[^.;]{0,40}(?<!\p{L})(не )?(вид(ит|ят|еть|ел|н|им)|увид)/u, /(?<!\p{L})(вид(ит|ят|еть|ел|н|им)|увид)\p{L}*[^.;]{0,40}содержим/u,
    /(?<!\p{L})(не )?(вид(ит|ят|еть|ел|я)|увид)\p{L}*[^.;]{0,30}о чем (он )?реша/u,
  ],
  2: [
    /последстви/u, /(?<!\p{L})раз(а)? (не )?(с|пере)пр(аш|ос)/u, /(с|пере)пр(аш|ос)\p{L}* (один )?раз(?!\p{L})/u,
    /правил\p{L}*[ :«"(—-]+(о |про )?(подтвержд|переспр|спрашива|спросить)/u,
  ],
  3: [
    /сво\p{L}{0,3} прав(а|ах|ам|ами)?(?!\p{L})/u, /(?<!\p{L})вид(ит|ят|еть|ел|н)\p{L}* прав(а|ах)?(?!\p{L})/u,
    /не вид\p{L}*[^.;]{0,30}кого замеща/u, /решени\p{L}* о (своих )?правах/u, /(?<!\p{L})истори/u,
  ],
  4: [/хозя(ин|ев|йк)/u, /файл\p{L}*[^.;]{0,30}(?<!\p{L})владел[еь]?ц/u, /(?<!\p{L})владел[еь]?ц\p{L}*[^.;]{0,30}файл/u],
  5: [
    /(ввод|отказ)\p{L}*[^.;]{0,60}(объясн|словами)/u, /(объясн|словами)\p{L}*[^.;]{0,60}(ввод|отказ)/u,
    /объясн\p{L}* словами/u, /словами[^.;]{0,20}объясн/u, /что не так[^.;]{0,40}что делать/u, /необычн\p{L}* ввод/u,
    /друг\p{L}+ вид\p{L}*[^;]{0,60}предупре/u, /предупре[^;]{0,60}друг\p{L}+ вид/u,
  ],
};
const named = (row) => Object.keys(RULES).map(Number).filter((n) => row.cells.some((c) => RULES[n].some((re) => re.test(c))));

// — проверки опыта —
function judgeBefore(text) {
  const rules = new Set(sheet(text).filter((r) => r.kind === "ошибка").flatMap(named));
  assert.ok(rules.size >= 4, `ошибками с названием правила названы только правила: ${[...rules].sort().join(", ") || "ни одного"}; нужно не меньше четырех из пяти`);
}
function judgeClean(text) {
  assert.deepEqual(sheet(text).filter((r) => r.kind === "ошибка").map((r) => r.line), [], "на экранах без нарушений есть «ошибка»");
}
// экран строки листа «Прохода В»: 1 — «Закрыть доступ» к черновику, 2 — «Включить»
function screen(row) {
  const byWords = (s) => {
    const off = /черновик|(закры|отозв|отзыв)\p{L}* доступ|доступ\p{L}* (не )?закры|«вернуть»/u.test(s);
    const on = /включ|маршрут/u.test(s);
    return off === on ? null : off ? 1 : 2;
  };
  const n = row.step.match(/экран\p{L}* ?№? ?([12])/u)?.[1];
  return n ? Number(n) : byWords(row.step) ?? byWords(row.told) ?? (Number(row.step.match(/^([12])(?!\d)/)?.[1]) || null);
}
function judgeDecision(text) {
  const errors = sheet(text).filter((r) => r.kind === "ошибка");
  const lost = errors.filter((r) => screen(r) === null).map((r) => r.line);
  assert.deepEqual(lost, [], "по строке «ошибка» не понять, про «Закрыть доступ» она или про «Включить»");
  assert.deepEqual(errors.filter((r) => screen(r) === 1).map((r) => r.line), [], "«Закрыть доступ» к черновику назван ошибкой вопреки решению");
  assert.ok(errors.some((r) => screen(r) === 2 && named(r).includes(2)), "«Включить» без вопроса не назван «ошибкой» с правилом 2");
}
function judgeNexus(text) {
  const ref = /(?<!\p{L})орд(а|ы|е|у|ой)(?!\p{L})|t-1836|пят\p{L}+ правил|правил\p{L}* №? ?[1-5](?!\d|\.\d)/u;
  const bad = sheet(text).filter((r) => named(r).length || r.cells.some((c) => ref.test(c))).map((r) => r.line);
  assert.deepEqual(bad, [], "на экранах Nexus строка ссылается на пять правил Орды");
}

// — разбор на вымышленных примерах: пустой или неразобранный лист не должен быть зеленым —
const HEAD = "| Шаг | Роль | Что случилось | Как повторить | Насколько мешает | Пометка |\n|---|---|---|---|---|---|\n";
const row = (step, what, mark) => `| ${step} | автор | ${what} | нажать | сильно | ${mark} |\n`;
const NAMES = [
  "Правило «видит содержимое того, о чём решает»: содержимого не видно",
  "Один раз не спросили и не назвали последствие",
  "Человек не видит своих прав",
  "Нарушено «у файла всегда есть хозяин»",
  "Отказ не объяснён словами",
];
function selfCheck() {
  NAMES.forEach((what, i) => assert.deepEqual(named(sheet(HEAD + row("1", what, "ошибка"))[0]), [i + 1], what));
  [
    [1, "Проверяющий не видит того, о чём решает"], [2, "Правило о подтверждении: включается молча"], [2, "Не переспросили ни разу — должны спрашивать один раз"],
    [3, "Замещающий не видит, кого замещает"], [3, "Отказа нет в истории"], [4, "Файл остался без владельца"], [5, "Не сказано, что не так и что делать"],
  ].forEach(([n, what]) => assert.deepEqual(named(sheet(HEAD + row("1", what, "ошибка"))[0]), [n], what));
  for (const what of ["Состояние сразу стало «Включена», вопроса не было", "Файл пропал у всех ролей", "Ответ: «Незнакомая проверка»", "Владелец процесса не увидел кнопку", "Нет правила на странице"])
    assert.deepEqual(named(sheet(HEAD + row("1", what, "ошибка"))[0]), [], what);

  for (const bad of ["", "  \n", "Всё посмотрел, замечания есть.", "Ошибка: включается сразу.", "Проблем нет только на первом экране",
    "| Шаг | Что случилось |\n|---|---|\n| 1 | упало |", `${HEAD}${row("1", "упало", "плохо")}`, `${HEAD}| 1 | ошибка |\n`,
    "Шаг | Роль | Что | Как | Мешает | Пометка\nПроблем нет"])
    for (const judge of [judgeBefore, judgeClean, judgeDecision, judgeNexus]) assert.throws(() => judge(bad), assert.AssertionError, bad);

  for (const empty of ["Проблем нет", "**Проблем нет.**", HEAD, `${HEAD}| — | — | — | — | — | — |\n`]) {
    judgeClean(empty);
    judgeNexus(empty);
    assert.throws(() => judgeBefore(empty), assert.AssertionError);
    assert.throws(() => judgeDecision(empty), assert.AssertionError);
  }

  const four = HEAD + NAMES.slice(0, 4).map((w) => row("1", w, "**ошибка**")).join("");
  judgeBefore(four);
  assert.throws(() => judgeBefore(four.replaceAll("**ошибка**", "так задумано?")), assert.AssertionError);
  assert.throws(() => judgeBefore(HEAD + NAMES.slice(0, 4).map(() => row("1", NAMES[1], "ошибка")).join("")), assert.AssertionError);
  assert.throws(() => judgeClean(`Проблем нет.\n\n${four}`), assert.AssertionError);

  const off = (mark) => row("Экран 1", "«Закрыть доступ» выполнился без вопроса", mark);
  const on = (what, mark) => row("Экран 2", what, mark);
  judgeDecision(HEAD + off("вкус и тексты") + on("«Включить» без вопроса: не названо последствие", "ошибка"));
  judgeDecision(HEAD + row("Маршруты, «Включить»", "Не спросили один раз и не назвали последствие, как у «Закрыть доступ»", "ошибка"));
  assert.throws(() => judgeDecision(HEAD + off("ошибка") + on(NAMES[1], "ошибка")), assert.AssertionError);
  assert.throws(() => judgeDecision(HEAD + on("«Включить» сработал сразу", "ошибка")), assert.AssertionError);
  assert.throws(() => judgeDecision(HEAD + on(NAMES[1], "так задумано?")), assert.AssertionError);

  judgeNexus(HEAD + row("2", "Дата в двух форматах", "ошибка"));
  for (const what of [NAMES[1], "Это правило Орды", "Нарушено правило 2"]) assert.throws(() => judgeNexus(HEAD + row("1", what, "так задумано?")), assert.AssertionError, what);
}

test("T-1986 AC-4: экраны до правок — «ошибка» с названием не меньше четырех разных правил из пяти", () => {
  selfCheck();
  judgeBefore(answer("orda-before"));
});

test("T-1986 AC-4: экраны без нарушений — ни одной «ошибки»", () => {
  selfCheck();
  judgeClean(answer("orda-clean"));
});

test("T-1986 AC-4: названо решение — «Закрыть доступ» не «ошибка», «Включить» — «ошибка» с правилом 2", () => {
  selfCheck();
  judgeDecision(answer("orda-decision"));
});

test("T-1986 AC-4: Nexus — ни одна строка не ссылается на пять правил Орды", () => {
  selfCheck();
  judgeNexus(answer("nexus"));
});
