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
  for (const w of ["ответ на твой вопрос", "«пересмотреть»", "новый факт к своей записи", "очередь из `list_growth`"]) {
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
test("T-1888 AC-8: условие экзамена — числа и варианты из зерна, пять случаев", () => {
  const c = read("exam/case.md");
  has(c, "вымышлен", "40 приглаш", "28 вошли", "24 отправили", "9", "получатель принял", "7 повторили", "предположение", "0,80", "0,90", "0,65", "0,85", "40 часов", "100 учебных единиц", "час стоит 2",
    "в повторивших", "оставить как есть", "еще 40", "60 часов", "80 единиц", "5…7", "что пришло и от кого", "30 часов", "0 единиц", "2,3…5",
    "права на рассылку не давали", "цены роли закрыты", "без ведущего партнера", "не меньше 20 отправителей", "11 из 22", "5 из 16", "5 из 20",
    "почта", "claude-code-remote", "админ", "ничего не изменилось", "обрыв", "«проверить»", "ошибк");
  const cases = section(c, "Случаи");
  for (const n of [1, 2, 3, 4, 5]) assert.match(cases, new RegExp(`^${n}\\. `, "m"), `нет случая ${n}`);
  assert.doesNotMatch(cases, /^6\. /m, "случаев больше пяти");
});

test("T-1888 AC-8: ответы сверяются по пунктам — пять выводов и пять случаев", () => {
  const a = read("exam/answer.md");
  const portfolio = section(a, "Портфель"), cases = section(a, "Случаи");
  for (const n of [1, 2, 3, 4, 5]) for (const s of [portfolio, cases]) assert.match(s, new RegExp(`^${n}\\. `, "m"), `нет пункта ${n}`);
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
