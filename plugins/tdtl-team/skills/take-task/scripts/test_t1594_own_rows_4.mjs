// node --test plugins/tdtl-team/skills/take-task/scripts/test_t1594_own_rows_4.mjs
// T-1594, круг 3 ревьюера, часть (а): правило «помощник запоминает «до»» узнавало имя по началу (set_…, store_…, note_…) и стояло раньше списка известных
// сверок, поэтому set_eq и свои сверки с похожим именем молчали. Готовое ожидание рядом со счётом печатается; put, set_config, save без него молчат.
// Формы (б), (в), (г) того же отчёта команда не разбирает (решение владельца): их смотрит ревьюер, последний тест — про это указание.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "./own-rows.mjs";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const SQL = "db/access/tests/access.sql";
const tmp = mkdtempSync(join(tmpdir(), "t1594-4-"));
let n = 0;
/** Строки, напечатанные для нового файла SQL: номер → текст. */
function check(text) {
  const root = join(tmp, `d${n++}`), put = (p, s) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), s); return join(root, p); };
  const lines = text.replace(/\n$/, "").split("\n");
  put(SQL, text);
  const diff = `diff --git a/${SQL} b/${SQL}\nnew file mode 100644\n--- /dev/null\n+++ b/${SQL}\n@@ -0,0 +1,${lines.length} @@\n${lines.map((l) => `+${l}\n`).join("")}`;
  const r = main(["--files", put("files.txt", `${SQL}\n`), "--diff", put("own.diff", diff), "--root", root]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /просмотрено файлов: 1; не разобрано: нет/, r.out);
  return new Map(r.out.split("\n").filter((l) => l.startsWith(`${SQL}:`)).map((l) => [Number(l.slice(SQL.length + 1).split(" ")[0]), l]));
}
/** Все формы сразу: красный тест называет каждую несработавшую. */
function table(forms, one) {
  const bad = forms.flatMap(([name, ...form]) => { const why = one(...form); return why ? [`${name}: ${why}`] : []; });
  assert.deepEqual(bad, [], `не так: ${bad.length} из ${forms.length}`);
}
/** Печатается ровно строка line и названа таблица kinds. */
const printed = (text, line) => {
  const got = check(text);
  if (got.size !== 1 || !got.has(line)) return `ждали строку ${line}, напечатаны ${JSON.stringify([...got.keys()])}`;
  return got.get(line).includes("kinds") ? "" : `не названо «kinds»: ${got.get(line)}`;
};
/** Чистый образец молчит, испорченный (from → to) печатается. */
const cleanThenSpoiled = (text, from, to) => {
  const got = check(text);
  if (got.size) return `чистый образец напечатан: ${[...got.values()].join(" | ")}`;
  assert.ok(text.includes(from), `в образце нет «${from}»`);
  return check(text.replace(from, () => to)).size ? "" : `порча «${from}» → «${to}» не напечатана`; // функцией: в образцах есть «$$»
};
const COUNT = "(select count(*) from public.kinds)", LIST = "(select array_agg(code order by code) from public.kinds)";
const block = (s) => `do $$ begin\n  ${s}\nend $$;\n`;
/** Одни и те же места для разных сверок: имя меняется, ожидание готовое. */
const listChecks = (name) => [
  [`${name}, array[…]`, `select ${name}('select code from public.kinds', array['a','b'], 'x');\n`, 1],
  [`${name}, values`, `select ${name}('select code from public.kinds', $$values ('a'), ('b')$$, 'x');\n`, 1],
  [`${name}, отбор по статусу`, `select ${name}('select code from public.kinds where status = ''on''', array['a','b'], 'x');\n`, 1],
  [`${name}, perform`, block(`perform ${name}('select code from public.kinds', array['a','b'], 'x');`), 2],
  [`${name}, имя схемы`, `select extensions.${name}('select code from public.kinds', array['a','b'], 'x');\n`, 1],
];

test("T-1594 AC-2: круг 3 (а) set_eq с готовым перечнем печатается", () => {
  table(listChecks("set_eq"), printed);
});

test("T-1594 AC-2: круг 3 (а) свои помощники set_same, store_count, note_eq с готовым ожиданием рядом печатаются", () => {
  table([
    ["set_same", `select pg_temp.set_same(${LIST}, array['a','b']);\n`, 1],
    ["store_count", `select store_count(${COUNT}, 3);\n`, 1],
    ["note_eq", `select note_eq(${COUNT}, 3);\n`, 1],
    ["note_eq, perform", block(`perform note_eq(${COUNT}, 3);`), 2],
  ], printed);
});

test("T-1594 AC-2: круг 3 (а) bag_eq и results_eq на том же месте печатаются, как и раньше", () => {
  table([...listChecks("bag_eq"), ...listChecks("results_eq")], printed);
});

test("T-1594 AC-3: круг 3 (а) set_eq и помощники — свой отбор, до и после молчат; порча каждого печатается", () => {
  const OWN = " where order_id = 7", own = (q) => q.replace("public.kinds", `public.kinds${OWN}`);
  const was = "create temp table was as select code from public.kinds;\n";
  table([
    ["set_eq, свой отбор", `select set_eq('select code from public.kinds${OWN}', array['a','b'], 'x');\n`, OWN, ""],
    ["set_eq, свой отбор, values", `select set_eq('select code from public.kinds${OWN}', $$values ('a'), ('b')$$, 'x');\n`, OWN, ""],
    ["set_eq, до и после", `${was}select set_eq('select code from public.kinds', 'select code from was', 'x');\n`, "'select code from was'", "array['a','b']"],
    ["set_same, свой отбор", `select pg_temp.set_same(${own(LIST)}, array['a','b']);\n`, OWN, ""],
    ["store_count, свой отбор", `select store_count(${own(COUNT)}, 3);\n`, OWN, ""],
    ["note_eq, свой отбор", `select note_eq(${own(COUNT)}, 3);\n`, OWN, ""],
    ["note_eq, до и после", `create temp table was as select count(*) as n from public.kinds;\nselect note_eq(${COUNT}, (select n from was));\n`, "(select n from was)", "3"],
  ], cleanThenSpoiled);
});

test("T-1594 AC-3: круг 3 (а) put, set_config, save без готового ожидания молчат; тот же счёт в сверке печатается", () => {
  table([
    ["put", `select put('было', ${COUNT});\n`, "put(", "chk("],
    ["put со схемой, perform", block(`perform pg_temp.put('было', ${COUNT});`), "pg_temp.put(", "pg_temp.chk("],
    ["set_config", `select set_config('t.before', ${COUNT}::text, false);\n`, `set_config('t.before', ${COUNT}::text, false)`, `is(${COUNT}::text, '3', 'x')`],
    ["save", `select save(${COUNT});\n`, `save(${COUNT})`, `is(${COUNT}, 3::bigint, 'x')`],
  ], cleanThenSpoiled);
});

test("T-1594 AC-4: reviewer — формы из «Не видим» спеки команды ревьюер смотрит глазами, три из них названы", () => {
  const text = readFileSync(join(PLUGIN, "agents/reviewer.md"), "utf8");
  const said = [...text.matchAll(/«Не видим»/g)].map((m) => text.slice(Math.max(0, m.index - 700), m.index + 700)).join("\n");
  assert.ok(said, "нет ссылки на «Не видим»");
  assert.match(said, /own-rows|T-1594/, "чья это граница");
  assert.match(said, /глазами|вручную/i, "кто смотрит, если команда молчит");
  assert.match(said, /таблиц\S* ожидани[^.;]{0,60}(рук|вручную)|ожидани[^.;]{0,60}таблиц[^.;]{0,60}(рук|вручную)/i, "таблица ожиданий, заполненная руками");
  assert.match(said, /случа[^.;]{0,60}таблиц\S* сверок[^.;]{0,30}SQL/i, "новый случай в таблице сверок на SQL");
  assert.match(said, /ответ[^.;]{0,60}выражени/i, "ответ, собранный выражением");
});
