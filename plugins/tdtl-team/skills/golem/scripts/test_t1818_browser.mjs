// node --test plugins/tdtl-team/skills/golem/scripts/test_t1818_browser.mjs
// T-1818: Голем работает во встроенном браузере Claude Desktop, Chrome — запасной.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const read = (f) => readFileSync(join(root, f), "utf8");
const agent = () => read("agents/golem.md");
const skill = () => read("skills/golem/SKILL.md");
const sed = () => read("skills/golem/sed.md");

const line = (text, start) => {
  const l = text.split("\n").find((x) => x.startsWith(start));
  assert.ok(l, `нет пункта «${start}»`);
  return l;
};
const section = (text, title) => {
  const i = text.indexOf(`\n## ${title}`);
  assert.ok(i >= 0, `нет раздела «${title}»`);
  const j = text.indexOf("\n## ", i + 4);
  return text.slice(i, j < 0 ? undefined : j);
};
const sentences = (s) => s.split(/(?<=[.!?])\s+(?=[«А-ЯЁA-Z*`(])|\n/);
// Встроенный браузер назван, и назван раньше Chrome: он основной.
const builtinFirst = (s, what) => {
  const b = s.search(/встроенн/i);
  const c = s.indexOf("Chrome");
  assert.ok(b >= 0 && (c < 0 || b < c), `${what}: основным должен быть встроенный браузер — ${s.slice(0, 200)}`);
};

// Правила AC-6 — одна функция для файлов и для испорченных копий.
const BAN = [
  /во встроенном браузере( в узком окне)?,? файлы?( на стенд)? не (загружаешь|прикладываешь)/i,
  /файлы?( на стенд)? во встроенном браузере не (загружаешь|прикладываешь)/i,
  /файл только в Chrome/i,
];
const isDownloadRule = (l) =>
  l.includes("не проверено: скачивание, нужен человек") && /«Скачать»[^.]*не нажима|не нажима[^.]*«Скачать»/.test(l);
const problems = (golemText, skillText) => {
  const out = [];
  if (BAN.some((re) => re.test(golemText) || re.test(skillText))) out.push("вернулся запрет на файлы во встроенном браузере");
  if (!golemText.split("\n").some(isDownloadRule)) out.push("в agents/golem.md нет правила о скачивании");
  if (!skillText.split("\n").some((l) => /\bSave\b/.test(l) && /\bReplace\b/.test(l))) out.push("в SKILL.md нет просьбы нажать Save и Replace");
  return out;
};

test("T-1818 AC-1: стенд и почта — во встроенном браузере, на широком окне и на 375×812", () => {
  const g = agent();
  const s = skill();
  builtinFirst(line(g, "description:"), "описание агента");
  builtinFirst(line(g, "- **Стенд и почта**"), "agents/golem.md, «Стенд и почта»");
  const narrow = line(g, "- **Узкое окно**");
  assert.match(narrow, /375×812/);
  assert.match(narrow, /встроенн/i);
  assert.doesNotMatch(narrow, /читаешь в Chrome/, "письмо с кодом в узком окне читают уже не в Chrome");

  const before = section(s, "Перед проходом");
  const p3 = line(before, "3. ").split(";");
  const stand = p3.find((c) => c.includes("tradelab-staging.vercel.app")) ?? "";
  assert.match(stand, /встроенн/i, "п.3 «Перед проходом»: стенд открывается во встроенном браузере");
  assert.ok(p3.some((c) => /почт/i.test(c) && /встроенн/i.test(c)), "п.3 «Перед проходом»: почта — во встроенном браузере");
  assert.doesNotMatch(p3.join(";"), /ящик открываются в Chrome/);

  // Остальные места, где назван Chrome (data.md п.5).
  assert.match(line(s, "- **Один проход за раз.**"), /встроенн/i, "«Один проход за раз»: общий и встроенный браузер");
  const letter = line(s, "6. **Письмо со снимками**");
  assert.match(letter, /встроенн/i, "п.6: письмо со снимками — из почты во встроенном браузере");
  assert.doesNotMatch(letter, /из почты Голема в Chrome/);
  assert.match(line(s, "7. **Вкладки**"), /встроенн/i, "п.7: вкладки встроенного браузера");
});

test("T-1818 AC-2: Chrome — запасной (Telegram Web, СЭД, встроенного браузера нет или он не отвечает), без Chrome проход стенда начинается", () => {
  const g = agent();
  const s = skill();
  assert.ok(
    g.split("\n").some((l) => [/Chrome/, /запасн/i, /Telegram/, /СЭД/, /не отвеча/, /(^|[^а-яё])нет([^а-яё]|$)/i].every((re) => re.test(l))),
    "agents/golem.md: нет правила «Chrome — запасной: Telegram Web, СЭД, встроенного браузера нет или он не отвечает»",
  );

  for (const [name, text] of [["agents/golem.md", g], ["SKILL.md", s]]) {
    assert.ok(
      text.split("\n").some((l) =>
        /Chrome/.test(l) &&
        /(всё|все) равно|без Chrome[^.]*начина|(?<!не )начина[^.]*без Chrome/.test(l) &&
        /не проверено/.test(l) &&
        /только[^.]*шаг|шаг[^.]*нуж/i.test(l)),
      `${name}: нет правила «нет Chrome — проход стенда всё равно начинается, «не проверено» только у шагов, которым он нужен»`,
    );
  }
  assert.doesNotMatch(g, /Chrome, встроенного браузера или[^.]*проход не начинаешь/, "вступление агента: без Chrome проход не стоит");
  for (const x of sentences(line(section(s, "Перед проходом"), "3. "))) {
    if (x.includes("проход не начат — Chrome не подключён")) assert.match(x, /СЭД/, "п.3: без Chrome не начинают только СЭД");
  }
  assert.match(line(section(s, "Проход"), "5. "), /браузер/i, "п.5: причины «проход прерван» — про браузер, а не только про Chrome");

  // Сбой посреди прохода (data.md п.4): без двойных записей и после перехода из встроенного в Chrome.
  const retry = g.split("\n").find((l) => l.includes("следа нет"));
  assert.ok(retry, "agents/golem.md: правило «повторяешь, только если следа нет» пропало");
  assert.match(retry, /встроенн/i);
  assert.match(retry, /Chrome/);
  assert.match(retry, /не отвеча|переход|переш|переключ/i);
  assert.match(
    sentences(retry).find((x) => x.includes("следа нет")) ?? "",
    /встроенн|любом браузере|обоих|переход|переш|переключ/i,
    "«повторяешь, только если следа нет» — не только про Chrome",
  );
  assert.ok(
    sentences(g).some((x) => x.includes("не проверено: узкое окно") && /встроенн|Chrome/i.test(x)),
    "agents/golem.md: без встроенного браузера — «не проверено: узкое окно»",
  );

  // СЭД (data.md п.3): в разделе, который уходит агенту дословно.
  const rules = section(sed(), "Правила боевого сайта");
  assert.ok(
    rules.split("\n").some((l) => /СЭД[^.]*почт[^.]*только в Chrome/.test(l) && /Chrome нет[^.]*проход не начинаешь/.test(l)),
    "sed.md, «Правила боевого сайта»: СЭД и почта только в Chrome, нет Chrome — проход не начинаешь",
  );
  assert.match(line(rules, "- **Узкое окно.**"), /не проверено: узкое окно/);
});

test("T-1818 AC-3: файл на стенд — во встроенном браузере, и в узком окне; запрет убран, путь — только от вызвавшего", () => {
  const g = agent();
  const s = skill();
  const file = line(g, "- **Файл на стенд**");
  builtinFirst(file, "agents/golem.md, «Файл на стенд»");
  assert.match(file, /узк|375/i, "загрузка работает и в узком окне");
  assert.match(file, /только полный путь, который дал вызвавший/);
  for (const re of BAN) {
    assert.doesNotMatch(g, re);
    assert.doesNotMatch(s, re);
  }
  assert.doesNotMatch(line(g, "- `not_checked.kind`"), /файл в узком окне/, "файл в узком окне больше не ручная проверка");
});

test("T-1818 AC-4: скачивание — без человека «Скачать» не нажимает, с человеком — Save и Replace", () => {
  const g = agent();
  const s = skill();
  const rule = g.split("\n").find(isDownloadRule);
  assert.ok(rule, "agents/golem.md: нет правила «„Скачать“ не нажимаешь — не проверено: скачивание, нужен человек»");
  assert.match(rule, /встроенн/i);
  assert.match(rule, /человек у компьютера/, "правило зависит от того, что передал вызвавший");
  assert.match(rule, /не сказан|не передан|не назван/, "не сказано — то же, что «нет»");
  assert.match(rule, /ручн|manual/, "с шагами ручной проверки");

  const run = section(s, "Перед проходом") + section(s, "Проход");
  assert.ok(
    run.split("\n").some((l) => /человек/i.test(l) && /\bSave\b/.test(l) && /\bReplace\b/.test(l)),
    "SKILL.md: до запуска агента человеку у компьютера говорят про Save и Replace",
  );
  assert.match(run, /человек у компьютера: да/, "SKILL.md: агенту передают «человек у компьютера: да / нет»");
  assert.match(run, /по расписанию — нет/);
});

test("T-1818 AC-5: прежние запреты действуют и во встроенном браузере", () => {
  const g = agent();
  builtinFirst(line(g, "- **Стенд и почта**"), "agents/golem.md, «Стенд и почта»");
  assert.match(g, /только по коду из письма/);
  assert.match(g, /«Войти по паролю» не открываешь/);
  assert.match(g, /Пароли не вводишь/);
  const exit = sentences(g).find((x) => /выходишь из учёток стенда/i.test(x)) ?? "";
  assert.match(exit, /встроенн/i, "выход из учёток стенда — и во встроенном браузере");
  assert.match(exit, /почт[^.]*(не трогаешь|оста[её]тся|не выходишь)/i, "почта остаётся");
  const shots = line(g, "- **Снимки**");
  assert.match(shots, /встроенн/i);
  assert.match(shots, /код входа[^.]*снимка нет/);
  assert.match(shots, /видны чужие[^.]*снимок не делаешь/);
  assert.match(shots, /Почту[^.]*не снимаешь/);
  assert.match(line(section(skill(), "Перед проходом"), "3. "), /со входом, а не на странице входа/);
});

test("T-1818 AC-6: проверка краснеет, если вернуть запрет на файлы или убрать правило о скачивании", () => {
  const g = agent();
  const s = skill();
  assert.deepEqual(problems(g, s), []);

  const spoil = (text, re, to) => {
    const out = text.replace(re, to);
    assert.notEqual(out, text, `порча не применилась: ${re}`);
    return out;
  };
  const fileLine = /^- \*\*Файл на стенд\*\*.*$/m;
  const banned = "вернулся запрет на файлы во встроенном браузере";
  assert.ok(problems(spoil(g, fileLine, "$& Во встроенном браузере файл не загружаешь."), s).includes(banned));
  assert.ok(problems(spoil(g, fileLine, "$& Шаг с файлом в узком окне — «не проверено: узкое окно, файл только в Chrome»."), s).includes(banned));

  const noRule = "в agents/golem.md нет правила о скачивании";
  const without = (text, pred) => {
    const out = text.split("\n").filter((l) => !pred(l)).join("\n");
    assert.notEqual(out, text, "порча не применилась");
    return out;
  };
  assert.ok(problems(without(g, isDownloadRule), s).includes(noRule));
  const pressed = g.split("\n").map((l) => (isDownloadRule(l) ? l.replace(/не нажима/g, "нажима") : l)).join("\n");
  assert.notEqual(pressed, g, "порча не применилась");
  assert.ok(problems(pressed, s).includes(noRule));
  assert.ok(problems(g, without(s, (l) => /\bSave\b/.test(l) && /\bReplace\b/.test(l))).includes("в SKILL.md нет просьбы нажать Save и Replace"));
});
