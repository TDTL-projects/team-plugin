// node --test plugins/tdtl-team/skills/take-task/scripts/test_t1594_own_rows_3.mjs
// T-1594, круг 2 ревьюера: сторож узнавал форму по списку разрешённых записей и молчал на незнакомой. Теперь молчит только доказанное (AC-3) и граница из
// спеки («Не видим»). (а) список строками из SQL сверен с перечнем, который назван именем или собран выражением; (б) новый случай в таблице сверок;
// остальное — то же правило на прочих развилках. У каждого чистого образца есть порча: без своего отбора или без «до» строка обязана напечататься.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { main } from "./own-rows.mjs";

const tmp = mkdtempSync(join(tmpdir(), "t1594-3-"));
let n = 0;
/** Строки, напечатанные для файла: номер → текст. added — номера добавленных строк; нет — файл новый целиком. */
function check(path, text, added) {
  const root = join(tmp, `d${n++}`), put = (p, s) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), s); return join(root, p); };
  const lines = text.replace(/\n$/, "").split("\n"), all = lines.map((_, i) => i + 1);
  const hunks = (added ?? all).map((at) => `@@ -${at},0 +${at},1 @@\n+${lines[at - 1]}\n`).join("");
  put(path, text);
  const r = main(["--files", put("files.txt", `${path}\n`), "--diff", put("own.diff", `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n${hunks}`), "--root", root]);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /просмотрено файлов: 1; не разобрано: нет/, r.out);
  return new Map(r.out.split("\n").filter((l) => l.startsWith(`${path}:`)).map((l) => [Number(l.slice(path.length + 1).split(" ")[0]), l]));
}
/** Все формы сразу: красный тест называет каждую несработавшую. */
function table(forms, one) {
  const bad = forms.flatMap(([name, ...form]) => { const why = one(...form); return why ? [`${name}: ${why}`] : []; });
  assert.deepEqual(bad, [], `не так: ${bad.length} из ${forms.length}`);
}
/** Печатается ровно строка line и названа таблица what. */
const printed = (path) => (text, line, what) => {
  const got = check(path, text);
  if (got.size !== 1 || !got.has(line)) return `ждали строку ${line}, напечатаны ${JSON.stringify([...got.keys()])}`;
  return got.get(line).includes(what) ? "" : `не названо «${what}»: ${got.get(line)}`;
};
/** Чистый образец молчит, испорченный (from → to) печатается. */
const cleanThenSpoiled = (path) => (text, from, to) => {
  const got = check(path, text);
  if (got.size) return `чистый образец напечатан: ${[...got.values()].join(" | ")}`;
  assert.ok(text.includes(from), `в образце нет «${from}»`);
  return check(path, text.replace(from, to)).size ? "" : `порча «${from}» → «${to}» не напечатана`;
};
/** Добавлены только строки added — печатаются строки want. */
const byAdded = (path) => (text, added, want) => {
  const got = [...check(path, text, added).keys()];
  return JSON.stringify(got) === JSON.stringify(want) ? "" : `добавлена строка ${added}: ждали ${JSON.stringify(want)}, напечатаны ${JSON.stringify(got)}`;
};
const SQL = "db/access/tests/access.sql", TS = "db/org/tests/rules.test.ts";
const HEAD = 'import { expect, it } from "vitest";\nimport { WANTED, act, client, one, rows, sql } from "./support";\n';
const body = (s) => `${HEAD}it("проба", async () => {\n${s}\n});\n`;
const KINDS = 'await rows("select code from public.kinds")', CODES = `(${KINDS}).map((r) => r.code)`;

// ───────────────────────── (а) ─────────────────────────
test("T-1594 AC-2: (а) SQL в строке TypeScript, список строками, а перечень назван именем или собран выражением", () => {
  table([
    ["имя", body(`  const WANT = ["a", "b"];\n  expect(${CODES}).toEqual(WANT);`), 5, "kinds"],
    ["имя из другого файла", body(`  expect(${CODES}).toEqual(WANTED);`), 4, "kinds"],
    ["split", body(`  expect(${CODES}).toEqual("a b".split(" "));`), 4, "kinds"],
    ["Array.fill", body('  const late = await rows("select minutes from public.case_steps");\n  expect(late.map((r) => Number(r.minutes))).toEqual(Array(6).fill(3 * 1440));'), 4, "case_steps"],
    ["map", body('  const see = ["controller", "methodologist"];\n  const held = await rows("select distinct r.code from public.role_actions a join public.roles r on r.id = a.role_id where a.action = any($1)", [["x"]]);\n  expect(held).toEqual(see.map((c) => ({ code: c })));'), 5, "role_actions"],
    ["new Set", body(`  expect(new Set(${CODES})).toEqual(new Set(["a", "b"]));`), 4, "kinds"],
    ["объект", body(`  expect(Object.fromEntries((${KINDS}).map((r) => [r.code, 1]))).toEqual({ a: 1 });`), 4, "kinds"],
    ["join", body(`  expect(${CODES}.join(" ")).toBe("a b");`), 4, "kinds"],
    ["toMatchObject", body('  expect(await client.query("select code from public.kinds")).toMatchObject({ rows: [{ code: "a" }] });'), 4, "kinds"],
    ["весь столбец одним текстом", body('  expect(sql("select name from public.orgs")).toBe("После копии");'), 4, "orgs"],
    ["готовый перечень со своим номером внутри", body('  const a = (await one("select id from public.kinds where code = \'a\'")).id;\n  expect(await rows("select id from public.kinds")).toEqual([{ id: a }]);'), 5, "kinds"],
    ["функция теста с обеих сторон", `${HEAD}const want = () => ["a", "b"];\nconst codes = async () => ${CODES};\nit("проба", async () => { expect(await codes()).toEqual(want()); });\n`, 4, "kinds"],
  ], printed(TS));
});

test("T-1594 AC-3: (а) своё, одна строка для дальнейших шагов, до и после молчат и с перечнем за именем; порча каждого печатается", () => {
  const W = '  const WANT = ["a"];\n';
  table([
    ["свой отбор", body(`${W}  expect((await rows("select code from public.kinds where order_id = $1", [7])).map((r) => r.code)).toEqual(WANT);`), " where order_id = $1", ""],
    ["отобрано по своему в TypeScript", body(`${W}  expect((await rows("select id, code from public.kinds")).filter((r) => r.id === "T-98001").map((r) => r.code)).toEqual(WANT);`), 'r.id === "T-98001"', 'r.code !== "x"'],
    ["первая строка", body('  const NAME = "a";\n  expect((await rows("select name from public.orgs"))[0].name).toBe(NAME);'), "[0].name", ""],
    ["one(…).id", body('  const ID = "a";\n  expect((await one("select id from public.orgs")).id).toBe(ID);'), '(await one("select id from public.orgs")).id', 'await rows("select id from public.orgs")'],
    ["limit 1", body('  const WANT = "a";\n  expect(sql("select code from public.kinds limit 1")).toBe(WANT);'), " limit 1", ""],
    ["строка образцом слева", body('  const [{ id }] = await rows("select id from public.packs");\n  const WANT = "a";\n  expect(id).toBe(WANT);'), "[{ id }]", "id"],
    ["параметр другого запроса", body('  const id = sql("select id from public.packs");\n  const WANT = "taken 1";\n  expect(sql(`select state from public.outbox where id = ${id}`)).toBe(WANT);'), "sql(`select state from public.outbox where id = ${id}`)", "id"],
    ["до и после", body(`  const WANT = ${KINDS};\n  await act();\n  expect(${KINDS}).toEqual(WANT);`), `WANT = ${KINDS}`, 'WANT = [{ code: "a" }]'],
    ["до и после с добавкой", body(`  const before = ${KINDS};\n  await act();\n  expect(${KINDS}).toEqual([...before, { code: "x" }]);`), `before = ${KINDS}`, 'before = [{ code: "a" }]'],
  ], cleanThenSpoiled(TS));
});

// ───────────────────────── (б) ─────────────────────────
test("T-1594 AC-1: (б) добавлен случай в таблицу сверок, запрос и сверка прежние — печатается строка запроса; прочие добавленные строки её не будят", () => {
  const total = `${HEAD}const total = (t) => sql(\`select count(*) from public.\${t}\`);\n`;
  const each = `${total}it.each([\n  ["a", "1"],\n  ["b", "2"],\n])("%s", (t, n) => {\n  expect(1 + 1).toBe(2);\n  expect(total(t)).toBe(n);\n});\n`;
  const own = each.replace("from public.${t}", "from public.kinds where order_id = '${t}'");
  table([
    ["it.each", each, [6], [3]],
    ["it.each: чужая строка", each, [8], []],
    ["it.each: свой отбор", own, [6], []],
    ["for … of", `${total}it("проба", () => {\n  for (const [t, n] of [\n    ["a", "1"],\n    ["b", "2"],\n  ]) expect(total(t)).toBe(n);\n});\n`, [7], [3]],
    ["таблица за именем", `${total}const CASES = [\n  { t: "a", n: "1" },\n  { t: "b", n: "2" },\n];\nit("проба", () => {\n  CASES.forEach(({ t, n }) => { expect(total(t)).toBe(n); });\n});\n`, [6], [3]],
    ["счёт под именем", `${total}it.each([\n  ["a", "1"],\n  ["b", "2"],\n])("%s", (t, n) => {\n  const got = total(t);\n  expect(got).toBe(n);\n});\n`, [6], [3]],
    ["объект случаев", `${total}it("проба", () => {\n  for (const [t, n] of Object.entries({\n    a: "1",\n    b: "2",\n  })) expect(total(t)).toBe(n);\n});\n`, [7], [3]],
    ["вызов своего помощника", `${total}const same = (t, n) => { expect(total(t)).toBe(n); };\nit("проба", () => {\n  same("a", "1");\n  same("b", "2");\n});\n`, [7], [3]],
    ["таблица шаблоном", `${total}it.each\`\n  t | n\n  \${"a"} | \${"1"}\n  \${"b"} | \${"2"}\n\`("%s", ({ t, n }) => { expect(total(t)).toBe(n); });\n`, [7], [3]],
    ["имена собраны map", `${total}const T = [\n  "a",\n  "b",\n];\nit("проба", () => { expect(T.map((t) => total(t))).toEqual(["1", "2"]); });\n`, [6], [3]],
    ["изменён отбор списка", 'import { KINDS } from "./lists";\nconst rest = KINDS.filter((k) => k.code !== "a")\n  .filter((k) => k.status === "off");\nexpect(1 + 1).toBe(2);\nexpect(rest).toEqual([]);\n', [3], [5]],
    ["список модуля", 'import { KINDS, SECTIONS } from "./lists";\nit.each([\n  [KINDS, 1],\n  [SECTIONS, 2],\n])("%s", (list, n) => {\n  expect(list).toHaveLength(n);\n});\n', [4], [6]],
  ], byAdded("e2e/orders/any-order.spec.ts"));
});

test("T-1594 AC-1: (б) сам запрос стоит в таблице сверок; в SQL добавлена строка перечня, который назван выше", () => {
  table([
    ["число рядом с запросом", body('  for (const [q, want] of [["select count(*) from public.kinds", "3"]]) expect(sql(q)).toBe(want);'), 4, "kinds"],
    ["перечень рядом с запросом", body('  for (const [q, want] of [["select code from public.kinds", ["a"]]]) expect(await rows(q)).toEqual(want);'), 4, "kinds"],
  ], printed(TS));
  table([["перечень переменной", "do $$ declare want text[] := array[\n  'a',\n  'b'];\nbegin\n  assert (select array_agg(code) from public.kinds) = want, 'проба';\nend $$;\n", [3], [5]]], byAdded(SQL));
});

// ───────────────────────── То же правило на прочих развилках: TypeScript ─────────────────────────
test("T-1594 AC-2: незнакомая сверка в TypeScript — сомнение, а сомнение печатается", () => {
  table([
    ["незнакомое имя", body(`  expect(${KINDS}).toBeListOf("a", "b");`), 4, "kinds"],
    ["меньше", body(`  expect((${KINDS}).length).toBeLessThan(4);`), 4, "kinds"],
    ["ждут пусто отрицанием", body(`  assert(!(${KINDS}).length);`), 4, "kinds"],
    ["отказ, если не столько", body(`  const list = ${KINDS};\n  if (list.length !== 3) throw new Error("проба");`), 4, "kinds"],
    ["ожидание слева", body(`  assert.deepEqual(["a", "b"], ${CODES});`), 4, "kinds"],
    ["помощник из другого файла", body(`  expectRows(${KINDS}, ["a", "b"]);`), 4, "kinds"],
    ["подпись первой", `${HEAD}const same = (name, a, b) => expect(a, name).toEqual(b);\nit("проба", async () => { same("коды", ${KINDS}, ["a", "b"]); });\n`, 4, "kinds"],
    ["часть ответа", body(`  const before = sql("select count(*) from public.orders");\n  expect([sql("select count(*) from public.kinds"), sql("select count(*) from public.orders")]).toEqual(["3", before]);`), 5, "kinds"],
    ["незнакомое поле ответа", body('  expect((await client.run("select code from public.kinds")).body).toEqual(["a"]);'), 4, "kinds"],
    ["собран в цикле", body(`  const seen = [];\n  for (const r of ${KINDS}) seen.push(r.code);\n  expect(seen).toEqual(["a", "b"]);`), 5, "kinds"],
    ["первой строки быть не должно", body('  expect((await rows("select id from public.subs where ended_at is null"))[0]).toBeUndefined();'), 4, "subs"],
    ["limit 1, а ждут пусто", body('  expect(await rows("select id from public.subs limit 1")).toEqual([]);'), 4, "subs"],
    ["остальные строки", body('  const [row, ...more] = await rows("select id, code from public.packs");\n  expect([row.code, more]).toEqual(["a", []]);'), 4, "packs"],
  ], printed(TS));
  const lists = 'import fs from "node:fs";\nimport { KINDS, VERSION } from "./lists";\n';
  table([
    ["перечень за именем", `${lists}const WANT = ["a", "b"];\nexpect(KINDS).toEqual(WANT);\n`, 4, "KINDS"],
    ["вторая часть ответа — список", `${lists}expect([VERSION, KINDS]).toEqual([1, ["a", "b"]]);\n`, 3, "KINDS"],
    ["справочник объектом", `${lists}expect(KINDS).toEqual({ a: { n: 1 }, b: { n: 2 } });\n`, 3, "KINDS"],
    ["папка через fs", `${lists}const files = fs.readdirSync("docs");\nexpect(files.filter((f) => f.endsWith(".txt"))).toEqual([]);\n`, 4, "files"],
    ["отказ, если есть лишние", `${lists}const miss = KINDS.filter((k) => !k.title);\nif (miss.length) throw new Error("проба");\n`, 4, "miss"],
  ], printed("scripts/kinds.test.ts"));
});

test("T-1594 AC-3: одно значение модуля, данные теста и «до» в части ответа молчат; порча каждого печатается", () => {
  const lists = 'import { KINDS, SECTIONS, VERSION, own } from "./lists";\n';
  table([
    ["версия", `${lists}const WANT = 1;\nassertEquals(VERSION, WANT);\n`, "WANT = 1", "WANT = [1]"],
    ["список против списка", `${lists}const WANT = SECTIONS.map((s) => s.kind);\nexpect(KINDS).toEqual(WANT);\n`, "SECTIONS.map((s) => s.kind)", '["a", "b"]'],
    ["данные теста", `${lists}const st = { added: [], kinds: KINDS };\nown(st);\nconst WANT = ["a"];\nexpect(st.added).toEqual(WANT);\n`, "expect(st.added)", "expect(KINDS)"],
  ], cleanThenSpoiled("scripts/kinds.test.ts"));
  table([
    ["счёт рядом с готовым значением", body('  const before = sql("select count(*) from public.kinds");\n  await act();\n  expect([sql("select count(*) from public.kinds"), await act()]).toEqual([before, "ok"]);'), '[before, "ok"]', '["3", before]'],
    ["помощнику передали «до»", `${HEAD}const same = (name, a, b) => expect(a, name).toEqual(b);\nit("проба", async () => {\n  const before = ${KINDS};\n  await act();\n  same("коды", ${KINDS}, before);\n});\n`, `before = ${KINDS}`, 'before = [{ code: "a" }]'],
  ], cleanThenSpoiled(TS));
});

// ───────────────────────── То же правило на прочих развилках: SQL ─────────────────────────
const COUNT = "(select count(*) from public.kinds)", LIST = "(select string_agg(code, ',') from public.kinds)";
test("T-1594 AC-2: незнакомая сверка в SQL — сомнение, а сомнение печатается", () => {
  const block = (vars, s) => `do $$ declare ${vars} begin\n${s}\nend $$;\n`;
  table([
    ["подпись первой", `select pg_temp.chk('подпись', ${COUNT}, 3);\n`, 1, "kinds"],
    ["подпись первой, запрос строкой", "select pg_temp.chk('подпись', 'select count(*)::text from public.kinds', '3');\n", 1, "kinds"],
    ["условие помощнику", `select pg_temp.yes(${COUNT} = 3);\n`, 1, "kinds"],
    ["тело блока строкой", `select pg_temp.point('AC-1', $t$ begin\n  perform pg_temp.eq(${COUNT}::text, '3', 'проба');\nend $t$);\n`, 2, "kinds"],
    ["меньше", `select ok(${COUNT} < 4, 'проба');\n`, 1, "kinds"],
    ["cmp_ok <=", `select cmp_ok(${COUNT}, '<=', 4::bigint, 'проба');\n`, 1, "kinds"],
    ["одно из двух", `select ok(${COUNT} in (3, 4), 'проба');\n`, 1, "kinds"],
    ["ждут пусто: is null", `select ok(${LIST} is null, 'проба');\n`, 1, "kinds"],
    ["отказ, если не пусто", block("x text;", `  select string_agg(code, ',') into x from public.kinds where status = 'bad';\n  if x is not null then raise exception 'проба'; end if;`), 2, "kinds"],
    ["отказ, если больше нуля", block("n int;", "  select count(*) into n from public.kinds;\n  if n > 0 then raise exception 'проба'; end if;"), 2, "kinds"],
    ["ответ «да» под именем", block("fine boolean;", "  fine := (select count(*) = 3 from public.kinds);\n  assert fine, 'проба';"), 2, "kinds"],
    ["запрос в execute", block("n int;", "  execute 'select count(*) from public.kinds' into n;\n  assert n = 3, 'проба';"), 2, "kinds"],
    ["перечень собран format", block("want text := format('%s,%s', 'a', 'b');", `  assert ${LIST} = want, 'проба';`), 2, "kinds"],
    ["\\gset", "select count(*) as n from public.kinds \\gset\nselect is(:n, 3, 'проба');\n", 1, "kinds"],
    ["перечень в \\set", `\\set want 'a,b'\nselect is(${LIST}, :'want', 'проба');\n`, 2, "kinds"],
    ["другая свёртка", "select is((select jsonb_agg_strict(code) from public.kinds), '[]', 'проба');\n", 1, "kinds"],
    ["проверка внутри другого вызова", `select string_agg(is(${COUNT}, 3, 'проба'), ' ') from unnest(array[1]) x;\n`, 1, "kinds"],
  ], printed(SQL));
});

test("T-1594 AC-3: SQL — своё, «до», ноль постороннего и «хоть одна есть» молчат и в этих формах; порча каждого печатается", () => {
  const chk = (got, want) => `select pg_temp.chk('подпись', ${got}, ${want});\n`;
  const block = (vars, s) => `do $$ declare ${vars} begin\n${s}\nend $$;\n`;
  table([
    ["свой номер", chk("(select count(*) from public.kinds where order_id = 7)", "3"), " where order_id = 7", ""],
    ["до и после", `create temp table was as select count(*) as n from public.kinds;\n${chk(COUNT, "(select n from was)")}`, "(select n from was)", "3"],
    ["до и после через \\gset", `select count(*) as n from public.kinds \\gset\nselect pg_temp.act();\nselect is(${COUNT}, :n + 1, 'проба');\n`, `is(${COUNT}, :n + 1,`, "is(:n, 3,"],
    ["ноль постороннего", `select login_as('nobody');\n${chk(COUNT, "0")}`, "login_as('nobody')", "login_as('postgres')"],
    ["отказ", "select pg_temp.denied('select count(*) from public.kinds');\n", "pg_temp.denied('select count(*) from public.kinds')", "pg_temp.chk('подпись', 'select count(*) from public.kinds', '3')"],
    ["больше", `select ok(${COUNT} > 3, 'проба');\n`, "> 3", "< 3"],
    ["хоть что-то есть", `select ok(${LIST} is not null, 'проба');\n`, "is not null", "is null"],
    ["отказ, если пусто", block("n int;", "  select count(*) into n from public.kinds;\n  if n = 0 then raise exception 'проба'; end if;"), "n = 0", "n > 0"],
    ["ветка, а не отказ", block("n int;", "  select count(*) into n from public.kinds;\n  if n > 5 then perform pg_temp.act(); end if;"), "then perform pg_temp.act()", "then raise exception 'проба'"],
    ["своё в теле блока строкой", "select pg_temp.point('AC-1', $t$ declare o text := pg_temp.op('T-98001'); begin\n  perform pg_temp.eq((select count(*)::text from public.events where instance_id = o), '1', 'проба');\nend $t$);\n", " where instance_id = o", ""],
  ], cleanThenSpoiled(SQL));
});
