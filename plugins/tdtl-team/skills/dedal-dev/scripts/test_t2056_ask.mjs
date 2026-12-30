// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t2056_ask.mjs
// T-2056: просьба Астериону о вердикте на PR — ровно строка шаблона; пояснение уходит в описание PR. Правило — в task.md п.11,
// в пункте «правки проверок», рядом с шаблоном; у шаблонов волны и уроков — только ссылка. Сами три шаблона не меняются.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const skill = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(skill, f), "utf8");

const TEMPLATES = {
  "task.md": "«Астерион, стала ли проверка слабее в PR #N <репозиторий> (коммит <6 знаков головы>)? Правила — `asterion/2-checks-in-pr.md`.»",
  "wave.md": "«Астерион, стала ли проверка слабее в волне N — PR #M, `wave/<N>` в `main` (коммит <6 знаков головы>)? Правила — `asterion/2-checks-in-pr.md`.»",
  "fix-lesson.md": "«Астерион, стала ли проверка слабее — PR #N (коммит <6 знаков>)? В нём уроки: <список>. Правила — `asterion/2-checks-in-pr.md`.»",
};

/** Где в файле стоит шаблон: пункт «правки проверок» п.11, абзац п.13, абзац «Внесение». */
const PLACE = {
  "task.md": (t) => {
    const ls = t.split("\n");
    const from = ls.findIndex((l) => l.startsWith("**11. "));
    const to = ls.findIndex((l, k) => k > from && l.startsWith("**12. "));
    if (from < 0 || to < 0) return "";
    const section = ls.slice(from, to);
    const i = section.findIndex((l) => l.startsWith("- **правки проверок**"));
    if (i < 0) return "";
    const j = section.findIndex((l, k) => k > i && (l.startsWith("- ") || l.trim() === ""));
    return section.slice(i, j < 0 ? undefined : j).join("\n");
  },
  "wave.md": (t) => t.split("\n").find((l) => l.startsWith("**13. ")) ?? "",
  "fix-lesson.md": (t) => t.split("\n").find((l) => l.startsWith("Внесение — ")) ?? "",
};

/** Пункт «правки проверок» без самого шаблона: его слова правилом не считаются. */
const ruleText = (task) => PLACE["task.md"](task).split(TEMPLATES["task.md"]).join("«…»");

const NOTHING_EXTRA = /(ни\s+(одного\s+)?слова|ничего)[^.;]{0,40}(сверх|больше|кроме|от\s+себя|не\s+допис|не\s+добавл)|(сверх|кроме|не\s+дописыва[а-яё]*|не\s+добавля[а-яё]*)[^.;]{0,30}(ни\s+слова|ничего)/i;

/** Части правила по пунктам «Готово, когда»: [что должно быть сказано, выражение]. */
const RULE = {
  "AC-1": [
    ["просьба — ровно строка шаблона", /ровно[^.;:]{0,40}(шаблон|строк)/i],
    ["ни слова сверх неё", NOTHING_EXTRA],
    ["относится и к просьбе о волне", /волн/i],
    ["относится и к просьбе об уроках", /урок/i],
    ["в списке уроков — только номера и «T-xxxx/n»", /урок[^\n]{0,100}(только|одни)\s+номера[^\n]{0,60}T-(xxxx|…)\/<?n>?/i],
  ],
  "AC-2": [
    ["пояснение — в описание PR", /описани[а-яё]*\s+PR/i],
    ["раздел «Правки проверок»", /раздел[а-яё]*[\s,:—-]+«Правки проверок»/i],
    ["до просьбы", /(до|прежде)\s+(самой\s+)?просьбы|перед\s+просьбой|сначала[^.]{0,200}(потом|затем)[^.]{0,20}просьб|сначала[^.;]{0,100}просьб/i],
    ["пути файлов — там же", /(пут(и|ь|ей)(?![а-яё])|какие\s+файлы)[^.;]{0,100}(описани|там\s+же|туда)|(описани|там\s+же|туда)[^.;]{0,120}(пут(и|ь|ей)(?![а-яё])|какие\s+файлы)/i],
    ["«было → стало» и в «Проверках» спеки", /было\s*(→|->)\s*стало[^.;]{0,80}Проверк[^.;]{0,20}спек|Проверк[^.;]{0,20}спек[^.;]{0,80}было\s*(→|->)\s*стало/i],
    ["комментарий с пояснением не начинается с «Астерион,»", /(комментари|пояснени)[^.;]{0,80}не\s+(начина[а-яё]*\s+)?(со?\s+)(слова\s+)?«Астерион,|не\s+начина[а-яё]*[^.;]{0,60}(комментари|пояснени)[^.;]{0,40}«Астерион,/i],
  ],
};

/** AC-3 — причина одной фразой: всё нужное в одном предложении. */
const REASON = [
  ["лишнее слово", /слов/i],
  ["Studio", /Studio/],
  ["принимает за вторую просьбу", /(втор[а-яё]+|ещё\s+одн[а-яё]+)\s+просьб/i],
  ["проверка запускается дважды", /дважды|два\s+(раза|запуска)/i],
];
const sentences = (t) => t.split(/(?<=[.!?]»?)\s+(?=[«*]*[А-ЯЁA-Z])|\n/);
const hasReason = (task) => sentences(ruleText(task)).some((s) => REASON.every(([, re]) => re.test(s)));

const missing = (task, ac) => RULE[ac].filter(([, re]) => !re.test(ruleText(task))).map(([what]) => what);

const LINK = /task\.md`?,?\s+п\.\s?11(?!\d)/g;

/** Есть ли ссылка на task.md п.11 у шаблона (в том же абзаце, не дальше 200 знаков). */
function hasLink(file, text) {
  const p = PLACE[file](text);
  const from = p.indexOf(TEMPLATES[file]);
  if (from < 0) return false;
  const to = from + TEMPLATES[file].length;
  return [...p.matchAll(LINK)].some((m) => (m.index < from ? from - (m.index + m[0].length) : m.index - to) <= 200);
}

/** Шаблон стоит на своём месте, ровно один раз в файле и без второй, изменённой копии. */
const templateOk = (file, text) => PLACE[file](text).includes(TEMPLATES[file])
  && text.split(TEMPLATES[file]).length === 2
  && text.split("«Астерион, стала ли").length === 2;

const global = (re) => new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
/** Копия task.md, где из пункта «правки проверок» (вне шаблона) вырезано всё, что ловит re. */
function cut(task, re) {
  const place = PLACE["task.md"](task);
  const spoiled = place.split(TEMPLATES["task.md"]).map((part) => part.replace(global(re), "")).join(TEMPLATES["task.md"]);
  return task.replace(place, () => spoiled);
}

test("T-2056 AC-4: три шаблона просьбы прежние до знака, каждый один раз на своём месте", () => {
  for (const file of Object.keys(TEMPLATES)) assert.ok(templateOk(file, read(file)), `${file}: шаблон изменён, пропал, переехал или повторён`);
});

test("T-2056 AC-4: порча — слово, вставленное в любое место любого из трёх шаблонов, ловится", () => {
  for (const [file, template] of Object.entries(TEMPLATES)) {
    const text = read(file);
    assert.ok(templateOk(file, text), `${file}: порчу проверять не на чем — шаблона уже нет`);
    const spaces = [...template.matchAll(/ /g)].map((m) => m.index);
    // в начало (после «Астерион,» — это первый пробел), между всеми словами и перед закрывающей кавычкой
    for (const at of [1, ...spaces, template.length - 1]) {
      const spoiled = `${template.slice(0, at)} пожалуйста${template.slice(at)}`;
      assert.ok(!templateOk(file, text.replace(template, () => spoiled)), `${file}: не поймано — ${spoiled}`);
    }
    assert.ok(!templateOk(file, text.replace(template, () => `${template} ${template}`)), `${file}: повтор шаблона не пойман`);
  }
});

test("T-2056 AC-1: в п.11 task.md сказано: просьба — ровно строка шаблона, ни слова сверх; так же о волне и уроках", () => {
  assert.deepEqual(missing(read("task.md"), "AC-1"), [], "в пункте «правки проверок» п.11 task.md не сказано");
});

test("T-2056 AC-1: у шаблонов волны и уроков — ссылка на task.md п.11, само правило не повторено", () => {
  for (const file of ["wave.md", "fix-lesson.md"]) {
    const text = read(file);
    assert.ok(hasLink(file, text), `${file}: у шаблона нет ссылки на \`task.md\` п.11`);
    assert.doesNotMatch(text, NOTHING_EXTRA, `${file}: правило «ни слова сверх» повторено`);
    assert.doesNotMatch(text, /(втор[а-яё]+|ещё\s+одн[а-яё]+)\s+просьб/i, `${file}: причина повторена`);
    assert.doesNotMatch(PLACE[file](text), /ровно[^.;:]{0,40}шаблон|раздел[а-яё]*[\s,:—-]+«Правки проверок»/i, `${file}: правило повторено`);
  }
});

test("T-2056 AC-1: порча — без ссылки на task.md п.11 в wave.md или fix-lesson.md проверка краснеет", () => {
  for (const file of ["wave.md", "fix-lesson.md"]) {
    const text = read(file);
    assert.ok(hasLink(file, text), `${file}: порчу проверять не на чем — ссылки у шаблона нет`);
    const place = PLACE[file](text);
    const spoiled = text.replace(place, () => place.replace(LINK, ""));
    assert.ok(!hasLink(file, spoiled), `${file}: пропажа ссылки не поймана`);
  }
});

test("T-2056 AC-2: пояснение — в описание PR, раздел «Правки проверок», до просьбы; комментарий не с «Астерион,»", () => {
  assert.deepEqual(missing(read("task.md"), "AC-2"), [], "в пункте «правки проверок» п.11 task.md не сказано");
});

test("T-2056 AC-3: причина одной фразой — лишнее слово Studio принимает за вторую просьбу и проверяет дважды", () => {
  assert.ok(hasReason(read("task.md")), `в пункте «правки проверок» п.11 task.md нет одной фразы, где есть всё: ${REASON.map(([w]) => w).join("; ")}`);
});

function ruleSpoiled(ac) {
  const task = read("task.md");
  assert.deepEqual(missing(task, ac), [], "порчу проверять не на чем — правила нет");
  for (const [what, re] of RULE[ac]) assert.ok(missing(cut(task, re), ac).includes(what), `не поймана пропажа: ${what}`);
  const bare = RULE[ac].reduce((t, [, re]) => cut(t, re), task);
  assert.deepEqual(missing(bare, ac), RULE[ac].map(([what]) => what), "не поймана пропажа всего правила");
}

test("T-2056 AC-1: порча — без любой части правила и без всего правила проверка краснеет", () => ruleSpoiled("AC-1"));

test("T-2056 AC-2: порча — без любой части пояснения о том, куда его писать, проверка краснеет", () => ruleSpoiled("AC-2"));

test("T-2056 AC-3: порча — без любой части причины проверка краснеет", () => {
  const task = read("task.md");
  assert.ok(hasReason(task), "порчу проверять не на чем — причины нет");
  for (const [what, re] of REASON) assert.ok(!hasReason(cut(task, re)), `не поймана пропажа: ${what}`);
});
