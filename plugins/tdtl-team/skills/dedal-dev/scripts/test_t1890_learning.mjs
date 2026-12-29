// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1890_learning.mjs
// T-1890: опыт, ориентир, обрыв и подтверждённый урок — тексты навыков по смысловым якорям (пункт 10, программа, — в
// take-task/scripts/test_t1890_gate.mjs). Формат строк — specs/T-1890/spec.md, «Формат строк урока».
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const skills = join(plugin, "skills");
const dd = join(skills, "dedal-dev");
const at = (path) => { assert.ok(existsSync(path), `нет файла ${path}`); return readFileSync(path, "utf8"); };
const d = (f) => at(join(dd, f));
const agent = (f) => at(join(plugin, "agents", f));
const learning = () => d("refs/learning.md");
const show = (re) => String(re);

/** Есть строка (абзац или пункт списка), в которой есть всё названное. */
function line(text, where, ...res) {
  const found = text.split("\n").find((l) => res.every((re) => re.test(l)));
  assert.ok(found, `${where}: нет строки, где есть всё из ${res.map(show).join(" и ")}`);
  return found;
}

/** record-kinds.md: у записи названного слова — этот вид (строка таблицы вида или часть фразы между «;»). */
function kind(word, want) {
  const rows = at(join(skills, "how-we-work", "record-kinds.md")).split("\n");
  const re = new RegExp(`[«\`]${word}`);
  const other = want === "ход" ? "итог" : "ход";
  const wantRe = new RegExp(`(?<![\\p{L}])${want}(?![\\p{L}])`, "u");
  const ok = rows.some((l) => re.test(l) && (l.startsWith("|")
    ? l.startsWith(`| ${want} |`)
    : l.split(/;|\.\s/).some((c) => re.test(c) && wantRe.test(c))));
  assert.ok(ok, `record-kinds.md: «${word}» не назван видом «${want}»`);
  assert.ok(!rows.some((l) => l.startsWith(`| ${other} |`) && re.test(l)), `record-kinds.md: «${word}» стоит в строке вида «${other}»`);
}

/** start.md: одна ссылка на refs/learning.md, в шагах начала запуска (не в условных 4а–4д и не после них). */
function startLink() {
  const s = d("start.md");
  assert.equal(s.split("learning.md").length - 1, 1, "start.md: ровно одна ссылка на refs/learning.md");
  const i = s.indexOf("refs/learning.md");
  assert.ok(i >= 0, "start.md: нет ссылки refs/learning.md");
  assert.ok(i < s.indexOf("**Короткий запуск**"), "start.md: ссылка стоит после шагов начала запуска — прочтут поздно");
  const l = s.slice(s.lastIndexOf("\n", i) + 1).split("\n")[0];
  assert.doesNotMatch(l, /^4[а-д]?\./, "start.md: ссылка в условном шаге — её прочтут не в каждом запуске");
}

test("T-1890 AC-1: опыт — до трёх похожих задач, порядок поиска, удача и возврат, строка «опыт», «ранний», до первой роли", () => {
  const t = learning();
  line(t, "learning.md", /опыт/i, /до тр[её]х/i);
  assert.match(t, /репозитор[^\n]*папк[^\n]*вид[^\n]{0,10}ошибк/i, "порядок: репозиторий, затем папка, затем вид ошибки");
  assert.match(t, /удачн[^\n]*с возвратом|с возвратом[^\n]*удачн/i);
  assert.match(t, /опыт: T-…[^\n]*взято:[^\n]*не повторять:/);
  assert.match(t, /опыт: аналогов нет/);
  line(t, "learning.md", /14 дней/, /«ранний»/);
  line(t, "learning.md", /опыт/i, /до первой роли/i, /кто бы ни/i);
  assert.match(d("seed.md"), /refs\/learning\.md/, "seed.md (постановка, техплан) не ведёт к опыту");
  startLink();
  kind("опыт", "ход");
});

test("T-1890 AC-2: ориентир — одна строка прогноза до первой роли, одна сверка на задачу в записи конца запуска", () => {
  const t = learning();
  assert.ok(t.includes("прогноз: A–B мин, середина C; аналоги: T-…, T-…, всего N; ориентир"), "нет строки прогноза дословно");
  line(t, "learning.md", /прогноз/i, /до первой роли/i);
  line(t, "learning.md", /«Ориентир:/, /`task_pack`/);
  line(t, "learning.md", /Ориентира нет/, /прогноза нет/);
  line(t, "learning.md", /прогноз/i, /один раз на задачу/i, /перв(ом|ый) запуск/i);
  line(t, "learning.md", /в продолжении/i, /прежн/i);
  assert.ok(t.includes("сверка: M мин, внутри или вне; причина — "), "нет строки сверки дословно");
  line(t, "learning.md", /сверк/i, /(один раз|одна (тоже )?на задачу|тоже одна на задачу)/i);
  line(t, "learning.md", /сверк/i, /последн[^\n]{0,20}PR/i, /слит/i);
  line(t, "learning.md", /«задача»/, /`totals`/, /текущего запуска/);
  line(t, "learning.md", /«сессия»/, /ещё не записан/i);
  line(t, "learning.md", /«задача»/, /нет/, /M[^\n]{0,30}минутам текущего запуска/);
  assert.match(t, /промежуточн[^\n]*(сверк[^.;\n]*(нет|не пиш|не дела)|(нет|не пиш|без)[^.;\n]*сверк)/i, "в промежуточных запусках сверки нет");
  assert.match(t, /доделк[^.;\n]*(второй не|не даёт второй|второй сверки (не|нет))/i, "доделка второй сверки не даёт");
  assert.match(t, /прогноза не было[^.\n]*сверки нет/i);
  line(t, "learning.md", /сверк/i, /(вход|част)[^\n]{0,40}запис[^\n]{0,20}конц/i);
  assert.match(t, /отдельн[^.\n]{0,20}запис[^\n]*«остановк[^\n]*«вопрос[^\n]*не пиш/i, "отдельной записью после остановки или вопроса не пишется");
  line(t, "learning.md", /сверк/i, /«Дедал: запуск закончен — остановка:/, /после причины/i);
  line(t, "learning.md", /прогноз/i, /не останавлив/i, /очеред[^\n]*не мен|не мен[^\n]*очеред/i);
  const c = d("cost.md");
  assert.equal(c.split("learning.md").length - 1, 1, "cost.md: ровно одна ссылка на refs/learning.md");
  assert.ok(c.includes("refs/learning.md"));
  line(c, "cost.md", /refs\/learning\.md/, /сверк/i, /(?<![\p{L}])до(?![\p{L}])/iu);
  kind("прогноз", "ход");
  const kinds = at(join(skills, "how-we-work", "record-kinds.md"));
  line(kinds, "record-kinds.md", /сверк/i, /(вида не имеет|своего вида (не|нет)|часть записи)/i);
});

test("T-1890 AC-3: начало — context у dev_run start; отказ по нему не держит запуск и убирает только context", () => {
  const t = learning();
  line(t, "learning.md", /`dev_run`/, /start/, /`context`/);
  assert.match(t, /items[^\n]*номер[^\n]{0,20}верси/i);
  assert.ok(t.includes("«T-1853 в. 8»"), "образец номера с версией");
  line(t, "learning.md", /point/, /операци/i, /шаг/i, /200/);
  line(t, "learning.md", /skipped/, /ref/, /why/);
  line(t, "learning.md", /why/, /лимит/, /доступ/, /нет версии/);
  line(t, "learning.md", /forecast/, /low/, /mid/, /high/, /analogs/);
  line(t, "learning.md", /items/, /урок/i, /файл/i, /не (пиш|клад|перед|вход)/i);
  line(t, "learning.md", /AF-/, /AC-/, /AR-/, /данных клиентов/i);
  const marks = d("refs/fab-marks.md");
  const i = marks.indexOf("**Отказ `dev_run` `start`:**"), j = marks.indexOf("**Версии карточек**");
  assert.ok(i >= 0 && j > i, "fab-marks.md: раздел «Отказ `dev_run` `start`» на месте");
  const sec = marks.slice(i, j);
  const refusal = line(sec, "fab-marks.md", /Повторите начало без context/, /без `context`/, /`run_key`/);
  assert.match(refusal, /запис[^.\n]*(не (пиш|нужн|дела)|нет)|без записи|в журнал[^.\n]*не /i, "записи в журнал об этом нет");
  assert.match(refusal, /работ[^.\n]*ид[её]т|не останавлив|продолжа/i, "работа идёт");
  assert.match(sec, /остальн[^.\n]*(прежн|те же|как был)|прочие[^.\n]*(прежн|те же)/i, "остальные поля прежние");
  line(sec, "fab-marks.md", /незнаком|не знает/i, /context/, /только (его|`context`|context|это поле)|`context`[^.\n]*только/i);
  const rows = sec.split("\n");
  const firstContext = rows.findIndex((l) => l.includes("context"));
  const dropsBoth = rows.findIndex((l) => /без обоих/i.test(l));
  assert.ok(dropsBoth < 0 || firstContext <= dropsBoth, "исключение для context стоит после пункта «без обоих полей» — тот перехватит его раньше");
});

test("T-1890 AC-4: обрыв — пакет до нового start, четыре источника, спека дополняется, внешний шаг не вслепую, одна запись", () => {
  const t = learning();
  line(t, "learning.md", /пакет/i, /Последнее начало/, /до [^\n]{0,30}start/i);
  line(t, "learning.md", /зерн/i, /раздел[^\n]{0,10}доступа/i, /техпроект/i, /журнал/i, /комментари/i, /ветк/i);
  line(t, "learning.md", /спек/i, /нет в спеке/i, /(внос|внес|впис|допис)/i);
  assert.match(t, /тесты готовы[^.\n]*без ветки[^.\n]*не /i, "метка «тесты готовы» без ветки — не результат");
  line(t, "learning.md", /внешн/i, /не повтор/i, /PR/, /просьб/i, /письм/i);
  assert.ok(t.includes("«восстановлено N, пропущено M, продолжаю с шага …»"), "нет строки записи дословно");
  startLink();
  kind("восстановлено", "ход");
});

test("T-1890 AC-5: вид ошибки — ревьюер ставит одно слово у каждого блокера из списка; новый вид предлагает lesson-checker", () => {
  const r = agent("reviewer.md");
  const list = r.split(/\n\s*\n/).find((p) => p.includes("чужие-строки"));
  assert.ok(list, "reviewer.md: нет начального списка видов");
  for (const w of ["чужие-строки", "прямой-адрес", "чужая-компания", "путь-к-файлу", "порядок-блокировок", "версия-без-замка",
    "нет-предела", "обход-сторожа", "правка-без-замка", "потерян-ввод", "повод-вернулся", "пропущен-читатель", "прочее"])
    assert.match(list, new RegExp(`(?<![\\p{L}-])${w}(?![\\p{L}-])`, "u"), `reviewer.md: в списке нет «${w}»`);
  assert.match(r, /(кажд[^\n]{0,20}блокер[^\n]*вид|блокер[^\n]{0,30}кажд[^\n]*вид|вид[^\n]*у каждого блокера)/i, "вид — у каждого блокера");
  assert.match(r, /одн(о|им) слов[^\n]*вид|вид[^\n]*одн(о|им) слов/i);
  const both = `${r}\n${agent("lesson-checker.md")}`;
  line(both, "reviewer.md или lesson-checker.md", /нов(ый|ого) вид/i, /lesson-checker|предлагаешь ты|ты предлагаешь/i, /предлага/i);
  line(agent("lesson-checker.md"), "lesson-checker.md", /вид/i, /предлага/i);
});

test("T-1890 AC-6: урок применён — строка автора спеки по каждому уроку, ответ ревьюера «подтверждён / не подтверждён»", () => {
  const s = agent("spec-tests.md");
  for (const part of ["урок ", ": применён — ", "; тест ", "; теста нет: ", ": не подошёл — ", "@1"])
    assert.ok(s.includes(part), `spec-tests.md: в формате строки урока нет «${part}»`);
  assert.match(s, /кажд[^\n]{0,30}урок[^\n]*(одн|строк)/i, "по каждому рассмотренному уроку — одна строка");
  line(s, "spec-tests.md", /(нет спеки|спеки нет|без спеки)/i, /ответ/i, /описани[^\n]{0,10}PR/i);
  line(`${s}\n${learning()}`, "spec-tests.md или learning.md", /применён/, /не подошёл/, /нарушен/);
  const r = agent("reviewer.md");
  line(r, "reviewer.md", /урок/i, /применён/, /(?<!не )подтвержд[её]н/i, /не подтвержд[её]н/i);
  assert.match(r, /(без подтверждения|не подтвержд[её]н)[^\n]*не счита/i, "без подтверждения урок применённым не считается");
  assert.match(r, /подтвержд[^\n]*не блокер|не блокер[^\n]*подтвержд/i, "сам по себе это не блокер");
  line(r, "reviewer.md", /урок/i, /описани[^\n]{0,10}PR/i, /(спек)/i);
});

test("T-1890 AC-7: повтор — в записи назван один из четырёх исходов; строка «урок:» остаётся", () => {
  const t = d("fix-lesson.md");
  const sep = "[»`*]*\\s*[(—:|-][^)\\n;]*";
  assert.match(t, new RegExp(`недоступен${sep}не было`), "недоступен — урока не было в файле среды");
  assert.match(t, new RegExp(`не найден${sep}не рассмотрен`), "не найден — был, в спеке не рассмотрен");
  assert.match(t, new RegExp(`нарушен${sep}рассмотрен[^)\\n;]*(сделан|повтор)`), "нарушен — рассмотрен, ошибка сделана");
  assert.match(t, new RegExp(`совет неверный${sep}хуже`), "совет неверный — сделали по уроку, стало хуже");
  assert.match(t, /(один исход|один из|одно из|назван один|ровно один)/i, "исход один");
  assert.match(t, /нет теста на это состояние/, "прежний ответ «почему не поймал тест» в строке «урок:» остаётся");
  assert.match(t, /строка «урок:/);
});

test("T-1890 AC-8: третий случай — разные задачи за 30 дней во всех средах, ключ сторож:<вид>:<номер>, одно место", () => {
  const t = d("fix-lesson.md");
  assert.equal(t.split("\n").filter((l) => l.startsWith("## Повтор — сторож")).length, 1, "раздел «Повтор — сторож» один");
  const i = t.indexOf("\n## Повтор — сторож"), j = t.indexOf("\n## ", i + 4);
  const sec = t.slice(i, j < 0 ? undefined : j);
  assert.match(sec, /сторож:<вид>:<номер>/);
  assert.match(sec, /30 дней/);
  assert.match(sec, /разн(ые|ых) задач/i);
  assert.match(sec, /(всех|всем|все) сред/i);
  assert.match(sec, /круг[^.\n]*одной задачи[^.\n]*(один раз|за один|одним)/i, "круги одной задачи — один раз");
  assert.match(sec, /треть/i);
  assert.match(sec, /открыт[^\n]{0,20}задач/i);
  assert.match(sec, /сторож:<вид>:<номер>[\s\S]*дописыва|дописыва[\s\S]*сторож:<вид>:<номер>/i, "открытая есть — случай дописывается в неё");
  assert.match(sec, /`request_key`/);
  assert.match(sec, /после (выпуска )?сторож[^\n]*следующ[^\n]{0,10}номер/i);
  assert.doesNotMatch(sec, /своей линии|`direction` «TL»/, "счёт остался по своей линии — нужно по всем средам");
  const others = [...readdirSync(dd).filter((f) => f.endsWith(".md")), ...readdirSync(join(dd, "refs")).map((f) => `refs/${f}`)]
    .filter((f) => f !== "fix-lesson.md");
  for (const f of others) assert.ok(!d(f).includes("сторож:<вид>"), `${f}: второй порядок рядом с «Повтор — сторож»`);
});

test("T-1890 AC-9: приём — три условия, до того строка «приём:», образец файлом и коммитом, тот же путь внесения", () => {
  const t = [learning(), d("fix-lesson.md"), d("lesson-candidate.md")].join("\n");
  line(t, "learning.md, fix-lesson.md или lesson-candidate.md", /при[её]м/i, /с первого круга/i, /14 дней/, /втор(ой|ую) задач/i);
  line(t, "правила приёма", /приём:/, /журнал/i);
  line(t, "правила приёма", /ссылк/i, /файл/i, /коммит/i, /пересказ/i);
  assert.match(t, /образца нет[^\n]*пиш|нет образца[^\n]*пиш/i, "образца нет — так и пишется");
  line(t, "правила приёма", /при[её]м/i, /30/, /общ/i);
  assert.match(d("lesson-candidate.md"), /при[её]м(?!к)/i, "lesson-candidate.md: путь внесения приёма не назван");
  assert.match(agent("lesson-checker.md"), /при[её]м(?![кн])/i, "lesson-checker.md отклонит приём: знает только случаи-ошибки");
  kind("приём", "ход");
});

test("T-1890 AC-11: Астерион сверяет спеку и тесты с разделом доступа техпроекта, без техпроекта — с зерном", () => {
  const t = at(join(skills, "asterion", "2-checks-in-pr.md"));
  line(t, "2-checks-in-pr.md", /спек/i, /тест/i, /раздел[^\n]{0,10}доступа/i, /техпроект/i, /кто что видит/i);
  assert.match(t, /без техпроекта[^.\n]*(сверя|сверь|—|,)[^.\n]*с зерном/i, "одиночная задача без техпроекта — с зерном");
});

test("T-1890 AC-12: просьба Архонту — комментарий в T-1631, начинается с «Архонт, проверь:», не записался — в свой журнал", () => {
  const t = learning();
  line(t, "learning.md", /T-1631/, /комментари/i);
  line(t, "learning.md", /T-1631/, /по номеру/i);
  line(t, "learning.md", /порядок работы/i, /противоречит/i);
  line(t, "learning.md", /на причину/i, /ссылк/i, /без данных клиентов/i);
  line(t, "learning.md", /начина/i, /«Архонт, проверь:»/, /после двоеточия/i);
  assert.match(t, /ошибк[^.\n]{0,10}код[^.\n]*не /i, "ошибка в коде сюда не идёт");
  line(t, "learning.md", /не записал/i, /журнал/i, /(своей|этой) задач|в задач/i);
});

test("T-1890 AC-13: новое вынесено в refs/learning.md, по одной ссылке в start.md и cost.md, пределы чтения прежние", () => {
  learning();
  for (const f of ["start.md", "cost.md"]) assert.equal(d(f).split("learning.md").length - 1, 1, `${f}: ровно одна ссылка`);
  const slim = d("scripts/test_t1373_slim.mjs"), skill = d("scripts/test_t1417_skill.mjs");
  for (const n of [46500, 55000, 63000, 60500, 66850]) assert.match(slim, new RegExp(`<= ${n}\\b`), `предел ${n} изменён`);
  assert.match(skill, /<= 35000\b/, "предел 35000 изменён");
  const sum = (list) => list.reduce((a, f) => a + Buffer.byteLength(d(f), "utf8"), 0);
  const run = ["SKILL.md", "start.md", "merge.md", "roles.md", "tracker.md", "cost.md", "return.md"];
  assert.ok(sum([...run, "wave.md"]) <= 60500, `волна: ${sum([...run, "wave.md"])}`);
  assert.ok(sum(["SKILL.md", "start.md", "task.md", "tracker.md"]) <= 35000, "запуск задачи больше 35000");
});

test("T-1890 AC-14: итог правки — отдельная строка на каждую, четыре слова, ставит не автор, не для arch_set_effect", () => {
  const t = learning();
  assert.ok(t.includes("правка: <что> — помогла, навредила, не видно или не отделить; основание: <задача или прогон>"), "нет строки итога дословно");
  line(t, "learning.md", /при[её]м/i, /правк[^\n]{0,10}навыка/i, /по каждой/i, /отдельн/i);
  line(t, "learning.md", /вместе/i, /порознь/i, /«не отделить»/);
  assert.match(t, /одного случая[^.\n]*«помогла»[^.\n]*мало|одного случая[^.\n]*мало[^.\n]*«помогла»/i);
  line(t, "learning.md", /отклон[её]нн/i, /снят/i, /причин/i);
  line(t, "learning.md", /не автор/i, /ревьюер/i, /lesson-checker/, /Астерион/);
  line(t, "learning.md", /перенос/i, /чей/i);
  line(t, "learning.md", /`arch_set_effect`/, /не переда|не идут|не пиш/i);
  kind("правка:", "итог");
});
