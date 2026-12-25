// node --test plugins/tdtl-team/skills/dedal-architect/scripts/test_t1610_skill.mjs
// T-1610: описания навыков не перехватывают друг друга; навык короткий, ссылки живые; метки плана релиза у Астериона.
// Смысл описаний программа не видит: выбор навыка моделью проверяют вслепую по evals/routing.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkDecisions, parseDecision } from "./release-plan.mjs";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const skills = join(dir, "..");
const read = (f) => readFileSync(join(skills, f), "utf8");
const names = readdirSync(skills).filter((d) => existsSync(join(skills, d, "SKILL.md")));
const desc = Object.fromEntries(names.map((n) => {
  const raw = /^description:[ \t]*(.+)$/m.exec(read(`${n}/SKILL.md`))[1].trim();
  return [n, raw.startsWith('"') ? JSON.parse(raw) : raw];
}));
const { cases } = JSON.parse(readFileSync(join(dir, "evals", "routing.json"), "utf8"));

// фразы вызова - «…» после «Использ…» и до «Не для …»; слово сравнивается по началу: «релиза» и «релиз»
const words = (s) => s.replace(/T-(\d+|…)/g, "T").toLowerCase().replaceAll("ё", "е").match(/[a-zа-я0-9]+(-[a-zа-я0-9]+)*/g) ?? [];
const stem = (w) => (w.length > 5 ? w.slice(0, 5) : w);
const phrases = (n) => [...(/Использ[а-я]+ на ([\s\S]*)/.exec(desc[n])?.[1] ?? "").split(/\. Не |\. Линию /)[0].matchAll(/«([^»]+)»/g)].map((m) => m[1]);
/** Самая длинная фраза навыка, все слова которой есть в запросе. */
const score = (n, q) => {
  const have = new Set(words(q).map(stem));
  return Math.max(0, ...phrases(n).map((p) => words(p).map(stem)).filter((p) => p.length && p.every((w) => have.has(w))).map((p) => p.length));
};

test("фразы вызова dedal-architect ни у кого не повторяются", () => {
  const mine = phrases("dedal-architect");
  assert.ok(mine.length >= 6, "фраз вызова мало");
  const key = (p) => words(p).map(stem).join(" ");
  for (const n of names) if (n !== "dedal-architect") for (const p of phrases(n)) assert.ok(!mine.some((m) => key(m) === key(p)), `«${p}» уже у ${n}`);
  for (const p of mine) for (const w of [/техпроект/i, /ошибк/i, /опечатк/i, /зерн/i, /Хугин|Мунин|Паровоз/]) assert.doesNotMatch(p, w, `чужая фраза: «${p}»`);
});

for (const c of cases) {
  test(`${c.id} «${c.query}» → ${c.expect.join(" или ")}`, () => {
    for (const n of [...c.expect, ...c.not]) assert.ok(n === "none" || desc[n], `нет навыка ${n}`);
    const best = Math.max(0, ...c.expect.filter((n) => n !== "none").map((n) => score(n, c.query)));
    if (c.by !== "смысл") assert.ok(best > 0, "ни одна фраза ожидаемого навыка не подошла");
    for (const n of c.not) assert.ok(score(n, c.query) === 0 || score(n, c.query) < best, `перехватывает ${n}`);
  });
}

test("SKILL.md короткий, режимы и остановки - первым экраном, ссылки живые и на один переход", () => {
  const s = read("dedal-architect/SKILL.md");
  assert.ok(s.split("\n").length <= 150);
  assert.ok(desc["dedal-architect"].length <= 1024, "описание длиннее предела");
  const first = s.split("\n").slice(0, 40).join("\n");
  for (const w of ["**Вход:**", "**Результат:**", "**анализ** (по умолчанию)", "**черновик**", "**применение**", "## Где остановиться"]) assert.ok(first.includes(w), `на первом экране нет: ${w}`);
  const files = ["release.md", "decisions.md", ...readdirSync(join(dir, "templates")).map((f) => `templates/${f}`)];
  for (const f of ["release.md", "decisions.md", "templates/README.md"]) assert.ok(s.includes(`\`${f}\``), `SKILL.md не ведёт к ${f}`);
  for (const f of files) {
    const t = read(`dedal-architect/${f}`);
    for (const [, p] of t.matchAll(/`((?:templates|scripts)\/[\w./-]+\.\w+)`/g)) assert.ok(existsSync(join(dir, p)), `${f}: нет ${p}`);
  }
  for (const f of files.filter((x) => /templates\/(?!README)/.test(x))) assert.ok(read("dedal-architect/templates/README.md").includes(`\`${f.slice(10)}\``), `таблица соответствия не называет ${f}`);
});

test("правила - номерами (СП-195)", () => {
  const s = read("dedal-architect/SKILL.md"), sec = s.slice(s.indexOf("\n## Правила по номерам\n"));
  for (const id of ["СП-126", "СП-195", "СП-335", "СП-336", "СП-345"]) assert.match(sec, new RegExp(`${id}(?!\\d)`));
  assert.match(sec, /get_rules/);
  for (const f of ["SKILL.md", "release.md", "decisions.md"]) for (const [id] of read(`dedal-architect/${f}`).matchAll(/СП-\d+/g)) assert.match(sec, new RegExp(`${id}(?!\\d)`), `${f}: ${id} нет в разделе`);
});

test("модели и их номера - только в roles.md", () => {
  for (const f of ["SKILL.md", "release.md", "decisions.md"]) assert.doesNotMatch(read(`dedal-architect/${f}`), /\b(opus|sonnet|haiku|fable)\b/i, f);
  assert.match(read("dedal-architect/SKILL.md"), /`dedal-dev\/roles\.md`/);
});

test("коды отказа программы - ровно коды договора", () => {
  const code = readFileSync(join(dir, "scripts", "release-plan.mjs"), "utf8");
  const have = [...new Set([...code.matchAll(/"(plan_[a-z]+)"/g)].map((m) => m[1]))].sort();
  assert.deepEqual(have, ["plan_contract", "plan_cycle", "plan_key", "plan_order", "plan_ref", "plan_scenario", "plan_shape", "plan_task", "plan_uncovered"]);
});

test("шаблон решения проходит проверку программы, когда заполнен номер", () => {
  const t = read("dedal-architect/templates/decision.md").replace("ТА-NNN", "ТА-001");
  assert.deepEqual(checkDecisions([parseDecision(t, "ТА-001.md")]), []);
  for (const h of ["Решение", "Почему", "Совместимость", "Переход", "Проверка", "Откат", "Исключения"]) assert.ok(t.includes(`\n## ${h}\n`), h);
});

test("Астерион: метки плана релиза одни и те же в таблице, разделе и релизе", () => {
  const a = read("asterion/SKILL.md"), r = read("asterion/1-release.md");
  for (const m of ["Астерион: план релиза проверен (версия N)", "Астерион: план релиза не готов (версия N)"]) {
    assert.match(a, new RegExp(`^\\| «${m.replace(/[()]/g, "\\$&")}.*\\| вердикт \\|$`, "m"));
    assert.ok(r.includes(`«${m}`), m);
  }
  assert.ok(a.includes("`1-release.md`"));
});

test("точки входа ведут в dedal-architect ссылкой", () => {
  for (const f of ["dedal/SKILL.md", "wave/SKILL.md", "pm/SKILL.md", "how-we-work/SKILL.md", "asterion/1-release.md"]) assert.match(read(f), /dedal-architect/, f);
});
