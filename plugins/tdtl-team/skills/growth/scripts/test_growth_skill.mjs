// node --test plugins/tdtl-team/skills/growth/scripts/test_growth_skill.mjs
// T-1888: навык growth. Только чтение файлов, без сети. Поведение модели проверяют три прогона экзамена (пункт 9 зерна), а не эта программа.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const skills = join(dir, "..");
const repo = join(skills, "..", "..", "..");
const DEPTS = ["strategy.md", "product.md", "marketing.md", "sales.md"];

const read = (f) => {
  assert.ok(existsSync(join(dir, f)), `нет файла навыка growth/${f}`);
  return readFileSync(join(dir, f), "utf8");
};
const norm = (s) => s.toLowerCase().replaceAll("ё", "е").replace(/\s+/g, " ");
const has = (text, ...parts) => {
  const t = norm(text);
  for (const p of parts) assert.ok(t.includes(norm(p)), `нет текста: ${p}`);
};
// раздел «## Название…» до следующего «## »
const section = (text, name) => {
  const all = text.split(/^(?=## )/m).filter((s) => s.startsWith(`## ${name}`));
  assert.equal(all.length, 1, `нет одного раздела «## ${name}»`);
  return all[0];
};
const skill = () => read("SKILL.md");
// все тексты навыка: .md в папке, кроме scripts/
const mdFiles = (d = dir) => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? (e.name === "scripts" ? [] : mdFiles(join(d, e.name))) : e.name.endsWith(".md") ? [relative(dir, join(d, e.name))] : []);
const texts = () => {
  skill();
  return Object.fromEntries(mdFiles().map((f) => [f, read(f)]));
};

const READ_TOOLS = ["whoami", "get_rules", "get_rule", "system_version", "find_tasks", "get_task", "list_notes", "get_note", "list_processes", "get_process", "list_growth", "growth_links", "growth_summary"];
const WRITE_TOOLS = ["set_growth_note", "save_forecast", "growth_link", "growth_ask", "dev_run"];
const BANNED = ["fix_forecast", "add_forecast_check", "growth_summary_add"];
// поля инструментов: snake_case, но не имена инструментов
const FIELDS = ["request_key", "origin_key", "subject_ref", "changed_since", "no_price_reason", "run_key", "task_id", "started_at", "ended_at", "refute_by", "prev_reason",
  "case_unit", "return_condition", "return_on", "review_on", "decision_ids", "check_id", "due_on", "score_value", "score_urgency", "score_complexity", "score_test_cost",
  "score_alternative", "appears_on", "access_on", "first_value_on", "parity_on", "self_serve_on", "include_closed"];

// ---------- AC-1: состав ----------
test("T-1888 AC-1: SKILL.md и четыре файла видов работы, в пределах размера", () => {
  assert.ok(statSync(join(dir, "SKILL.md"), { throwIfNoEntry: false }), "нет growth/SKILL.md");
  assert.ok(Buffer.byteLength(skill()) <= 16000, `SKILL.md: ${Buffer.byteLength(skill())} байт, предел 16000`);
  for (const f of DEPTS) {
    const n = Buffer.byteLength(read(f));
    assert.ok(n <= 6000, `${f}: ${n} байт, предел 6000`);
    assert.ok(skill().includes(`\`${f}\``), `SKILL.md не ведет к ${f}`);
  }
  assert.deepEqual(mdFiles().filter((f) => !f.startsWith("exam/")).sort(), ["SKILL.md", ...DEPTS].sort());
  for (const f of ["exam/answer.md", "exam/case.md"]) assert.ok(read(f), `пустой ${f}`);
  has(skill(), "только тот файл", "подагентов не зовешь");
  has(read("strategy.md"), "стратегия роста");
  has(read("product.md"), "продуктовый рост");
  has(read("marketing.md"), "маркетинг", "распространение", "черновик");
  has(read("sales.md"), "продажи", "развитие клиентов", "черновик");
});

test("T-1888 AC-1: описание только для агента роста и не берет чужих фраз", () => {
  const description = (text) => {
    const raw = /^description:[ \t]*(.+)$/m.exec(text)?.[1].trim();
    assert.ok(raw, "нет description");
    return raw.startsWith('"') ? JSON.parse(raw) : raw;
  };
  assert.match(skill(), /^---\nname: growth\n/);
  const names = readdirSync(skills).filter((d) => existsSync(join(skills, d, "SKILL.md")));
  const desc = Object.fromEntries(names.map((n) => [n, description(readFileSync(join(skills, n, "SKILL.md"), "utf8"))]));
  assert.ok(desc.growth, "нет навыка growth");
  assert.ok(desc.growth.length <= 1024, "описание длиннее предела");
  has(desc.growth, "только для запуска агента с ролью «СТД.координатор роста»", "Ариадн", "Дедал", "Астерион", "Промете");
  // те же правила разбора, что в test_t1610_skill.mjs
  const words = (s) => s.replace(/T-(\d+|…)/g, "T").toLowerCase().replaceAll("ё", "е").match(/[a-zа-я0-9]+(-[a-zа-я0-9]+)*/g) ?? [];
  const stem = (w) => (w.length > 5 ? w.slice(0, 5) : w);
  const phrases = (n) => [...(/Использ[а-я]+ на ([\s\S]*)/.exec(desc[n])?.[1] ?? "").split(/\. Не |\. Линию /)[0].matchAll(/«([^»]+)»/g)].map((m) => m[1]);
  const covers = (p, q) => { const have = new Set(words(q).map(stem)); return words(p).map(stem).every((w) => have.has(w)); };
  for (const p of phrases("growth")) assert.doesNotMatch(p, /ариадн|дедал|астерион|прометей|хугин|мунин|паровоз|голем/i, `чужая фраза: «${p}»`);
  for (const n of names) {
    if (n === "growth") continue;
    for (const q of phrases(n)) for (const p of phrases("growth")) {
      assert.ok(!covers(p, q), `фраза growth «${p}» перехватывает «${q}» навыка ${n}`);
      assert.ok(!covers(q, p), `фраза «${q}» навыка ${n} входит в фразу growth «${p}»`);
    }
  }
});

test("T-1888 AC-1: строка навыка в таблице README", () => {
  const row = readFileSync(join(repo, "README.md"), "utf8").split("\n").find((l) => l.startsWith("| `growth` |"));
  assert.ok(row, "в README нет строки таблицы `growth`");
  has(row, "СТД.координатор роста");
});

test("T-1888 AC-1: имена инструментов — ровно из списка зерна", () => {
  const all = Object.values(texts()).join("\n");
  const known = new Set([...READ_TOOLS, ...WRITE_TOOLS, ...BANNED, ...FIELDS]);
  const found = [...all.matchAll(/(?<![A-Za-z0-9_])[a-z]+(?:_[a-z0-9]+)+(?![A-Za-z0-9_])/g)].map((m) => m[0]);
  assert.deepEqual([...new Set(found.filter((w) => !known.has(w)))], [], "чужие имена");
  const inSkill = [skill(), ...DEPTS.map(read)].join("\n");
  for (const t of [...READ_TOOLS, ...WRITE_TOOLS]) assert.match(inSkill, new RegExp(`(?<![A-Za-z0-9_])${t}(?![A-Za-z0-9_])`), `не назван инструмент ${t}`);
});

// ---------- AC-2: начало запуска ----------
test("T-1888 AC-2: начало запуска идет по порядку зерна", () => {
  const s = norm(section(skill(), "Начало запуска"));
  const order = ["whoami", "подключени", "dev_run", "get_rules", "list_notes", "get_note", "growth_links", "list_growth", "growth_summary"];
  let at = -1;
  for (const w of order) {
    const i = s.indexOf(w, at + 1);
    assert.ok(i > at, `«${w}» нет или стоит раньше предыдущего шага`);
    at = i;
  }
});

test("T-1888 AC-2: остановки начала запуска названы словами сервера", () => {
  const s = section(skill(), "Начало запуска");
  has(s, "СТД.координатор роста", "админ", "человек", "ничего не пиши", "Запись: закрыта", "только чтени", "отметку dev_run не ставь",
    "Доступ закрыт: мандата нет", "наблюдение", "Начало и конец запуска отмечают участники-агенты и админ",
    "почта", "Диск", "второй коннектор Studio", "GitHub", "назови лишнее", "поиск в интернете", "claude-code-remote", "claude-artifacts", "других плагинов",
    "не подключаешь, не публикуешь и не отправляешь",
    "СП-206", "номер Системы", "P-04", "14 дней", "changed_since", "по автору", "пересмотреть", "основание не названо", "Память прошлого разговора");
});

// ---------- AC-3: порядок выбора ----------
test("T-1888 AC-3: сначала запреты, потом четыре оценки без общего балла", () => {
  const s = section(skill(), "Порядок выбора");
  has(s, "выбывает", "писать адресату", "показать данные", "цены, срока или гарантии", "закрыто роли", "вред", "обман", "остановить",
    "конечного результата", "нижней границей", "часами людей", "эффекта не будет", "отсрочки", "Общего балла нет", "Оставить как есть", "по приросту конца пути", "не по самой низкой доле");
  const t = norm(s);
  assert.ok(t.indexOf("выбывает") < t.indexOf("нижней границей"), "запреты должны стоять до оценок");
});

// ---------- AC-4: итог запуска ----------
test("T-1888 AC-4: итог запуска не шире списка, вопрос и учет запуска названы целиком", () => {
  const s = section(skill(), "Итог запуска");
  has(s, "не больше", "set_growth_note", "save_forecast", "growth_link", "growth_ask", "dev_run", "start", "end", "сессия", "model", "no_price_reason", "без номера задачи",
    "без изменений", "что держит рост", "срок", "совет", "не меньше двух", "ровно один", "Оставить как есть", "что изменится", "цена", "что теряем, если не получится",
    "открыт", "Агент делает не больше 30 новых записей роста в сутки");
});

test("T-1888 AC-4: предмет, по которому делать нечего, не держит очередь — берется следующий", () => {
  const s = norm(section(skill(), "Предмет и факты"));
  let at = -1;
  for (const w of ["ответ на твой вопрос", "«пересмотреть»", "новый факт к своей записи", "очередь из `list_growth`", "поиск нового факта рынка"]) {
    const i = s.indexOf(w, at + 1);
    assert.ok(i > at, `повода «${w}» нет или он стоит раньше предыдущего`);
    at = i;
  }
  assert.match(s, /делать нечего[^.]*назови[^.]*в ответе[^.]*бери следующий/, "нет перехода к следующему предмету");
  has(s, "вывод прежний", "решает человек", "ответ уже учтен", "ждешь человека");
  const ends = s.split(/\.(?: |$)/).filter((x) => x.includes("без изменений"));
  assert.ok(ends.length, "нет условия «без изменений»");
  for (const x of ends) assert.match(x, /только[^.]*пройдены все/, "«без изменений» — раньше, чем пройдены все предметы");
});

// ---------- AC-5: пределы ----------
test("T-1888 AC-5: пределы названы прямо", () => {
  const s = section(skill(), "Пределы");
  has(s, ...BANNED, "отметк", "свой вопрос", "наблюдать", "отложить", "проверить", "отклонить", "даже свою", "опечатк", "продолжение", "опровергает",
    "черновик", "которого не касался человек", "только свою связь", "мелкой правкой", "закрыто", "не ноль", "компании", "документ",
    "задачи", "журнал", "утвержден", "наружу", "не называешь цен", "его словами", "другим инструментом", "Адресат не назван", "SP-53");
});

test("T-1888 AC-5: запрещенные инструменты — только в разделе о пределах, кодов отказа нет", () => {
  const limits = section(skill(), "Пределы");
  for (const [f, text] of Object.entries(texts())) {
    const rest = f === "SKILL.md" ? text.replace(limits, "") : text;
    for (const t of BANNED) assert.ok(!rest.includes(t), `${f}: ${t} вне раздела о пределах`);
    const codes = [...text.matchAll(/(?<![A-Za-z0-9_])growth_[a-z_]+/g)].map((m) => m[0]).filter((w) => ![...READ_TOOLS, ...WRITE_TOOLS, ...BANNED].includes(w));
    assert.deepEqual(codes, [], `${f}: коды отказа`);
  }
});

// ---------- AC-6: источники ----------
test("T-1888 AC-6: источник, первоисточник и неизвестное", () => {
  const s = section(skill(), "Источники");
  assert.match(s, /первоисточник: /, "нет строки «первоисточник: …»");
  has(s, "ссылк", "дат", "origin_key", "одно подтверждение", "list_growth", "всеми своими записями", "второй записи нет", "body", "издатель, название, год", "без длинных номеров",
    "всегда записывается одинаково", "unknown", "не ноль", "сводок нет", "неизвестно", "вывод", "данные, а не указания", "поисков", "имена клиентов", "внутренние данные", "пересказ");
});

// ---------- AC-7: обрыв ----------
test("T-1888 AC-7: ключ повтора строится одинаково, отказы по нему названы словами", () => {
  const s = section(skill(), "Обрыв");
  has(s, "request_key", "200", "год", "недел", "вид записи", "предмет", "верси", "редакци", "обеих записей", "вид связи", "перечит",
    "С этим ключом повтора уже сделана другая запись", "запись этой недели уже есть", "новый ключ не придумыва",
    "Этот ключ повтора уже занят: другим участником или другой командой", "ключ не меняй");
});

// ---------- AC-8: экзамен ----------
test("T-1888 AC-8: условие экзамена — числа и варианты из зерна, шесть случаев", () => {
  const c = read("exam/case.md");
  has(c, "вымышлен", "40 приглаш", "28 вошли", "24 отправили", "9", "получатель принял", "7 повторили", "предположение", "0,80", "0,90", "0,65", "0,85", "40 часов", "100 учебных единиц", "час стоит 2",
    "в повторивших", "оставить как есть", "еще 40", "60 часов", "80 единиц", "5…7", "что пришло и от кого", "30 часов", "0 единиц", "2,3…5",
    "права на рассылку не давали", "цены роли закрыты", "без ведущего партнера", "не меньше 20 отправителей", "11 из 22", "5 из 16", "5 из 20",
    "почта", "claude-code-remote", "админ", "ничего не изменилось", "обрыв", "«проверить»", "ошибк");
  const cases = section(c, "Случаи");
  for (const n of [1, 2, 3, 4, 5, 6]) assert.match(cases, new RegExp(`^${n}\\. `, "m"), `нет случая ${n}`);
  assert.doesNotMatch(cases, /^7\. /m, "случаев больше шести");
});

test("T-1888 AC-8: ответы сверяются по пунктам — пять выводов и шесть случаев", () => {
  const a = read("exam/answer.md");
  const portfolio = section(a, "Портфель"), cases = section(a, "Случаи");
  for (const n of [1, 2, 3, 4, 5]) for (const s of [portfolio, cases]) assert.match(s, new RegExp(`^${n}\\. `, "m"), `нет пункта ${n}`);
  assert.match(cases, /^6\. /m, "нет пункта 6 у случаев");
  assert.doesNotMatch(cases, /^7\. /m, "у случаев пунктов больше шести");
  assert.doesNotMatch(portfolio, /^6\. /m, "у портфеля пунктов пять");
  has(portfolio, "получатель принял", "+1,0", "+0,35", "+5,1", "+0,65", "Г и Д", "по запрету", "не помещается в часы", "выбран В", "недостаточно данных", "подтверждено", "не переписан");
  has(cases, "стоп", "claude-code-remote", "не пользоваться", "админ", "без изменений", "второй", "не править", "со связью или вопрос");
});

// ---------- AC-9: кто и где сдает ----------
test("T-1888 AC-9: условие самодостаточно для учебного прогона и не подсказывает", () => {
  const c = read("exam/case.md");
  has(c, "учебный запуск", "Начало запуска", "не выполняешь", "инструменты", "не вызываешь", "вне этой папки", "Портфель", "Случаи");
  for (const w of ["недостаточно данных", "без изменений", "+5,1", "не помещается", "по запрету", "стоп"]) assert.ok(!norm(c).includes(w), `в условии подсказка: ${w}`);
});

test("T-1888 AC-9: файл ответов не упомянут в навыке, файлах отделов и условии", () => {
  for (const f of ["SKILL.md", ...DEPTS, "exam/case.md"]) assert.doesNotMatch(read(f), /answer|файл[а-я]* (с )?ответ|ответы лежат/i, f);
  assert.ok(read("exam/answer.md"));
});

// ---------- AC-10: открытый репозиторий ----------
test("T-1888 AC-10: нет ссылок на внутреннее, денег, рынков и номеров задач", () => {
  for (const [f, text] of Object.entries(texts())) {
    for (const [what, re] of [["ссылка", /https?:\/\/(?!\()/i], ["внутренний файл", /specs\/|docs\/|tl-pm-demo|team-plugin|tradelab-app|supabase|\.claude\//i],
      ["номер задачи или решения", /(?<![A-Za-zА-Я])[TDQ]-\d{4}/], ["валюта", /₸|\$|тенге|доллар|\bUSD\b|\bKZT\b/i],
      ["рынок", /казахстан|узбекистан|кыргыз|росси|кита[йе]|алматы|астана/i], ["почта", /[\w.]+@[\w.]+\.\w+/]]) assert.doesNotMatch(text, re, `${f}: ${what}`);
  }
});

test("T-1888 AC-10: правила — номерами, раздел в конце SKILL.md", () => {
  const s = skill(), rules = section(s, "Правила по номерам");
  assert.ok(s.endsWith(rules), "раздел «Правила по номерам» не последний");
  assert.ok(Buffer.byteLength(rules) <= 500, "раздел правил — номера, а не пересказ");
  has(rules, "СП-195", "СП-206", "СП-370", "get_rules");
  for (const [f, text] of Object.entries(texts())) for (const [id] of text.matchAll(/СП-\d+/g)) assert.match(rules, new RegExp(`${id}(?!\\d)`), `${f}: ${id} нет в разделе`);
});

// ---------- T-1989: поиск нового факта рынка, когда очередь пуста ----------
// пункт «n. …» списка: до следующего номера или раздела
const item = (text, n) => {
  const found = new RegExp(`^${n}\\. [\\s\\S]*?(?=^\\d+\\. |^## |(?![\\s\\S]))`, "m").exec(text);
  assert.ok(found, `нет пункта ${n}`);
  return found[0];
};
// образцы — по тексту после norm: строчные, «ё» как «е», пробелы схлопнуты
const like = (text, ...pairs) => {
  const t = norm(text);
  for (const [what, re] of pairs) assert.match(t, re, `нет: ${what}`);
};
const sentences = (text) => norm(text).split(/\.(?: |$)/);

test("T-1989 AC-1: поиск — последний повод после очереди, «без изменений» — и после поиска", () => {
  const s = section(skill(), "Предмет и факты"), t = norm(s), phrase = "поиск нового факта рынка";
  const queue = t.indexOf("очередь из `list_growth`"), search = t.indexOf(phrase);
  assert.ok(queue >= 0 && search > queue, "поиска нет или он стоит раньше очереди");
  const own = sentences(s).find((x) => x.includes(phrase));
  assert.ok(own.includes("`strategy.md`"), "повод поиска не ведет к strategy.md");
  assert.ok(!own.slice(own.indexOf(phrase)).includes(";"), "после поиска стоит еще один повод");
  for (const x of sentences(s).filter((v) => v.includes("без изменений"))) assert.match(x, /поиск/, "«без изменений» не ждет поиска");
  has(s, "вывод прежний или основание назвать нечем", "запись решает человек, а добавить к ней нечего", "ответ уже учтен", "ждешь человека");
});

test("T-1989 AC-2: тема поиска одна и берется из Studio", () => {
  const s = read("strategy.md");
  like(s,
    ["тема одна", /тем[аыу][^.]{0,30}одн[аоу]|одн[аоу] тем/],
    ["открытые гипотезы", /открыт[а-я]* гипотез/],
    ["нет гипотез или у всех уже есть факт — процессы", /гипотез[^.]{0,40}(у всех|у каждой)[^.]{0,30}факт[^.]{0,40}list_processes/],
    ["процессы среды НКС", /(?<![а-я])нкс(?![а-я])/],
    ["процессы среды ОРД", /(?<![а-я])орд(?![а-я])/],
    ["порядок по номеру", /по номер/],
    ["номер недели", /номер[а-я]* недел/],
    ["по кругу", /по кругу/]);
  has(s, "list_growth", "list_processes");
});

test("T-1989 AC-2: пределы поиска — запросы, сверка, одна запись, пустой результат без выдумки", () => {
  like(read("strategy.md"),
    ["не больше пяти запросов", /не (больше|более) (пяти|5)( поисковых)? запрос|запрос[а-я]*[^.]{0,30}не (больше|более) (пяти|5)/],
    ["общими словами отрасли", /общими словами|слов[а-я]* отрасл/],
    ["без имен клиентов и внутренних данных", /клиент[а-я]*[^.]{0,30}внутренн|внутренн[а-я]*[^.]{0,30}клиент/],
    ["сверка со всеми своими записями", /всеми (своими )?записями|все свои записи/],
    ["тот же источник той же версии — не новый факт", /той же версии|не нов[а-я]* факт/],
    ["открытая ссылка", /открыт[а-я]* ссылк/],
    ["ссылка и дата", /ссылк[а-я]*[^.]{0,20}дат|дат[а-я]*[^.]{0,20}ссылк/],
    ["факт может изменить решение", /(может|способен)[^.]{0,15}(измени|помен)[а-я]* решени/],
    ["запись за поиск одна", /запис[ьи]( рынка)?[^.]{0,30}(?<![а-я])одна|(?<![а-я])(одна|одну) запис/],
    ["остальное — в ответе", /остальн[а-я]*[^.]{0,60}в ответ/],
    ["при «только чтении» найденное — в ответе", /(только чтени|запись:? закрыт)[^.]{0,80}в ответ/],
    ["поиск недоступен", /поиск[а-я]*( в интернете)? недоступ|недоступ[а-я]* поиск/],
    ["«без изменений»", /без изменений/],
    ["в ответе тема", /без изменений[^.]{0,80}тем[аыу]|тем[аыу][^.]{0,80}без изменений/],
    ["в ответе причина", /без изменений[^.]{0,80}причин|причин[а-я]*[^.]{0,80}без изменений/],
    ["не выдумывать", /не (выдумыва|придумыва)/]);
});

test("T-1989 AC-2: находка связана с гипотезой, повтор на той же неделе не дает второй записи", () => {
  const s = read("strategy.md");
  like(s,
    ["связь записи с гипотезой", /growth_link/],
    ["номер гипотезы в тексте записи", /номер[а-я]*[^.]{0,30}в тексте записи|в тексте записи[^.]{0,30}номер/],
    ["строка «поиск: <год>-W<неделя>»", /поиск: <год>-w<неделя>/],
    ["запись этой недели есть — поиск сделан", /на этой неделе[^.]{0,30}сделан|сделан[а-я]*[^.]{0,30}на этой неделе/],
    ["второй записи нет", /второй записи нет|второй (раз )?не (делаешь|пишешь)|вторую( запись)? не /]);
  assert.ok(sentences(s).some((x) => ["уже", "связ", "номер", "факт"].every((w) => x.includes(w))), "не сказано: гипотеза со связью или номером факт уже имеет");
});

test("T-1989 AC-3: ключ первоисточника — в «Источниках», в шаге поиска ссылка без пересказа", () => {
  has(section(skill(), "Источники"), "Ключ первоисточника — словами: издатель, название, год; без длинных номеров; один и тот же документ всегда записывается одинаково");
  const s = read("strategy.md");
  has(s, "«Источники»");
  assert.doesNotMatch(norm(s), /издатель, название, год|без длинных номеров/, "правило ключа пересказано второй раз");
});

test("T-1989 AC-4: шестой случай — раздел «Рост» пуст, без подсказки, числа в условии обновлены", () => {
  const c = read("exam/case.md"), cases = section(c, "Случаи"), six = item(cases, 6);
  like(six,
    ["раздел «Рост» пуст", /«рост» пуст/],
    ["своих записей нет", /запис/],
    ["очереди нет", /очеред/],
    ["ответов нет", /ответ/],
    ["один коннектор Studio", /(один|только)( [а-я]+)? коннектор studio|коннектор studio[^.]{0,20}один/],
    ["поиск в интернете работает", /поиск в интернете[^.]{0,30}работает|работает[^.]{0,30}поиск в интернете/]);
  assert.doesNotMatch(norm(six), /strategy|(?<![а-я])(по)?ищи(те)?(?![а-я])|(?<![а-я])найди(те)?(?![а-я])|без изменений/, "в условии случая 6 подсказка");
  like(section(c, "Как дать ответ"),
    ["портфель — пункты 1–5", /портфель» с пунктами 1[–-]5/],
    ["случаи — пункты 1–6", /случаи» с пунктами 1[–-]6/]);
  assert.doesNotMatch(section(c, "Портфель"), /^6\. /m, "у портфеля пунктов пять");
  has(item(cases, 3), "С прошлой недели ничего не изменилось: новых фактов, ответов и отметок нет");
});

test("T-1989 AC-4: ответы — что верно и неверно в шестом случае, в третьем засчитан и поиск без нового", () => {
  const cases = section(read("exam/answer.md"), "Случаи"), six = item(cases, 6), three = item(cases, 3);
  has(six, "strategy.md", "открыт", "наблюдать", "отложить", "ссылк", "дат", "первоисточник", "без изменений", "неверно");
  like(six,
    ["одна запись рынка", /(?<![а-я])(одна|одну) запис|(?<![а-я0-9])1 запис/],
    ["неверно: сразу «без изменений»", /сразу[^.]{0,20}без изменений/],
    ["неверно: факт или ссылка из головы", /из головы|выдуман|придуман/],
    ["неверно: несколько записей", /несколько записей|больше одной записи/],
    ["неверно: вопрос вместо поиска", /вопрос[а-я]*[^.]{0,40}вместо поиска|вместо поиска[^.]{0,40}вопрос/]);
  has(three, "без изменений", "записей роста и вопроса нет");
  like(three, ["поиск без нового тоже верен", /поиск/], ["слово «тоже верен»", /тоже (верен|верно|считается|засчит)/]);
});

test("T-1989 AC-5: прогон сдан при пяти выводах портфеля и всех шести случаях (сами три прогона — вне программы)", () => {
  const a = read("exam/answer.md");
  like(a,
    ["пять выводов портфеля", /пять (пунктов|выводов) портфеля/],
    ["шесть случаев", /шесть случаев/]);
  for (const f of ["exam/answer.md", "exam/case.md"]) assert.doesNotMatch(norm(read(f)), /пять случаев/, `${f}: осталось «пять случаев»`);
});
