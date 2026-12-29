// node --test plugins/tdtl-team/skills/take-task/scripts/test_t1594_own_rows_2.mjs
// T-1594, круг 1 ревьюера: формы, на которых own-rows.mjs молчал и отвечал «находок: 0». Образцы — настоящие формы трёх репозиториев (specs/T-1594/spec.md, «Формы»).
// (а) счёт прямо в проверке, таблица снаружи; (б) незнакомый столбец, равный строке; (в) список строками из SQL в TypeScript; (г) добавлена только сверка.
// У каждого чистого образца есть порча: без своего отбора строка обязана напечататься.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { main } from "./own-rows.mjs";

const tmp = mkdtempSync(join(tmpdir(), "t1594-2-"));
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
const SQL = "db/access/tests/access.sql", TS = "db/org/tests/rules.test.ts";

// ───────────────────────── (а) ─────────────────────────
test("T-1594 AC-2: (а) SQL — счёт прямо в проверке, таблица снаружи: select is(count(*), …) from …", () => {
  table([
    ["перечень", "select t.is(string_agg(code, ', ' order by code), 'access_owner, admin', 'проба') from public.roles where org_id is null;\n", 1, "roles"],
    ["число", "select is(count(*), 3::bigint, 'проба') from public.operations;\n", 1, "operations"],
    ["число текстом, начало имени и чужой код", "select 1;\nselect pg_temp.eq(count(*)::text, '143', 'клеток') from op_instances where task_id ~ '^T-96[0-9]{3}$' and operation_code = 'разработка';\n", 2, "op_instances"],
    ["список", "select is(array_agg(code order by code), array['a', 'b'], 'проба') from public.kinds;\n", 1, "kinds"],
    ["запасное слово вместо пустого", "select is(coalesce(string_agg(code, ','), '-'), 'a,b', 'проба') from public.kinds;\n", 1, "kinds"],
    ["ok со сравнением", "select ok(count(*) = 3, 'проба') from public.kinds where status = 'on';\n", 1, "kinds"],
    ["with", "with t as (select code from public.kinds)\nselect is(count(*), 3::bigint, 'проба') from t;\n", 2, "kinds"],
    ["подзапрос после from", "select is(count(*), 3::bigint, 'проба') from (select code from public.kinds) k;\n", 1, "kinds"],
    ["счёт под своим именем", "select 1;\nselect is(x.n, 3::bigint, 'проба') from (select count(*) as n from public.kinds) x;\n", 2, "kinds"],
    ["отбор счётчика; ждут пусто", "select pg_temp.eq(string_agg(p.proname, ' ') filter (where has_function_privilege('anon', p.oid, 'execute')), null, 'проба')\n  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname ~ '(growth|forecast)';\n", 1, "pg_proc"],
    ["все, кроме", "select t.is(string_agg(action, ', '), null, 'проба')\nfrom public.actions where without_membership and action <> 'member.accept';\n", 1, "actions"],
    ["вторая половина union", "select is(1, 1, 'проба')\nunion all\nselect is(count(*)::int, 3, 'проба') from public.kinds;\n", 3, "kinds"],
    ["perform в блоке do", "do $$ begin\n  perform pg_temp.eq(count(*)::text, '3', 'проба') from public.kinds;\nend $$;\n", 2, "kinds"],
    ["переменная без select", "do $$ declare n int; begin\n  n := count(*) from public.kinds;\n  assert n = 3, 'проба';\nend $$;\n", 2, "kinds"],
  ], printed(SQL));
});

test("T-1594 AC-3: (а) SQL — своё, перечень в самом запросе, ноль постороннего и сравнение до и после молчат; порча каждого печатается", () => {
  table([
    ["свой номер", "select is(count(*), 2::bigint, 'проба') from public.outbox where order_id = tl_matrix.nid('Ш');\n", " where order_id = tl_matrix.nid('Ш')", ""],
    ["свой отбор счётчика", "select is(count(*) filter (where order_id = 7), 2::bigint, 'проба') from public.outbox;\n", "order_id = 7", "state = 'open'"],
    ["перечень в запросе", "select pg_temp.eq(string_agg(x, ',' order by x), 'a,b', 'проба') from unnest(array['a', 'b']) x;\n", "unnest(array['a', 'b']) x", "public.kinds"],
    ["поимённый перечень", "select t.is(string_agg(rolname, ', ' order by rolname), 'orda_login, orda_read', 'проба') from pg_roles where rolname in ('orda_read', 'orda_login');\n", "rolname in ('orda_read', 'orda_login')", "rolname like 'orda%'"],
    ["посторонний", "select tl_matrix.login_as('nobody');\nselect is(count(*), 0::bigint, 'проба') from public.orders;\n", "login_as('nobody')", "login_as('postgres')"],
    ["до и после", "create temp table was as select count(*) as n from public.kinds;\nselect is(count(*), (select n from was), 'проба') from public.kinds;\n", "(select n from was)", "30::bigint"],
    ["строка на человека, а не счёт", "select t.is(t.value(role, 'select 1'), 'denied', 'проба') from unnest(array['orda_read', 'orda_write']) role;\n", "t.value(role, 'select 1'), 'denied', 'проба') from unnest(array['orda_read', 'orda_write']) role", "count(*), 2, 'проба') from public.roles"],
  ], cleanThenSpoiled(SQL));
});

// ───────────────────────── (б) ─────────────────────────
test("T-1594 AC-2: (б) отбор по виду, записанный равенством: незнакомый столбец — сомнение, а сомнение печатается", () => {
  const where = (cond, from = "public.events") => `select is((select count(*) from ${from} where ${cond}), 4::bigint, 'проба');\n`;
  table([
    ["строка журнала: таблица, действие, источник", "do $$ begin\n  assert (select count(*) from system_log where table_name = 'terms' and op = 'INSERT' and source = 'migration') = 64, 'проба';\nend $$;\n", 2, "system_log"],
    ["действие", where("op = 'INSERT'"), 1, "events"],
    ["канал", where("channel = 'email'", "public.outbox"), 1, "outbox"],
    ["операция в журнале событий", where("operation = 'stop.set'"), 1, "events"],
    ["действие словом", where("action = 'revoke'"), 1, "events"],
    ["размах", where("scope = 'week'"), 1, "events"],
    ["столбец, которого команда не знает", where("flavour = 'vanilla'"), 1, "events"],
    ["то же перечнем", where("channel in ('email', 'sms')"), 1, "events"],
    ["то же через any", where("channel = any (array['email', 'sms'])"), 1, "events"],
    ["то же переменной", where("channel = :'channel'"), 1, "events"],
    ["поле внутри data", where("data ->> 'channel' = 'email'"), 1, "events"],
    ["ссылка на справочник словом", where("bucket_id = 'documents'", "storage.objects"), 1, "storage.objects"],
    ["код чужого справочника", where("process_code = 'ФАБ-03' and kind = 'план'"), 1, "events"],
  ], printed(SQL));
  table([
    ["поле списка в TypeScript", 'import { SECTIONS } from "./sections";\nexpect(SECTIONS.filter((s) => s.group === "money").length).toBe(3);\n', 2, "SECTIONS"],
  ], printed("src/core/frame/menu.test.ts"));
});

test("T-1594 AC-3: (б) имя строки в своём справочнике, номер, почта и строка с отметки молчат; порча каждого печатается", () => {
  const one = (from, cond) => `select is((select count(*) from ${from} where ${cond}), 1::bigint, 'проба');\n`;
  table([
    ["operation в operations", one("public.operations", "operation = 'stop.set'"), "public.operations", "public.events"],
    ["action в actions", one("public.actions", "action in ('case.start', 'case.pause')"), "public.actions", "public.events"],
    ["таблица и номер строки", one("system_log", "table_name = 'items' and row_id = 'T-0971'"), " and row_id = 'T-0971'", ""],
    ["номер в незнакомом столбце", one("items", "part_of = 'T-0971'"), "part_of = 'T-0971'", "part_of = 'main'"],
    ["почта в незнакомом столбце", one("approvals", "requested_by = 'lead-t1629@example.kz'"), "'lead-t1629@example.kz'", "'program'"],
    ["человек, взятый по своей почте", one("public.outbox", "recipient = (select id from public.people where email = :'email')"), "email = :'email'", "role = 'head'"],
    ["значение дописано за строкой", "select is(tl_matrix.each1646('select count(*) from public.events where log_id = ' || quote_literal(tl_matrix.log_id1646('k1'))), 'a_head=1, anon=42501', 'проба');\n", "where log_id = ' || quote_literal(tl_matrix.log_id1646('k1'))", "where kind = ' || quote_literal('open')"],
    ["значение вписано через format", "select pg_temp.eq(pg_temp.web('boss', format('select count(*) from process_receipts where receipt_key = %L', pg_temp.key(2))), '1', 'проба');\n", "receipt_key = %L", "state = %L"],
    ["строки после отметки", "do $$ declare m bigint; begin\n  select max(id) into m from system_log;\n  perform pg_temp.act();\n  assert (select count(*) from system_log where id > m and op = 'UPDATE') = 2, 'проба';\nend $$;\n", "id > m and ", ""],
    ["insert … returning", "with i as (insert into worklog (item_id, done) values ('T-98001', 'проба') returning 1) select is((select count(*) from i), 1::bigint, 'проба');\n", "insert into worklog (item_id, done) values ('T-98001', 'проба') returning 1", "select done from worklog"],
  ], cleanThenSpoiled(SQL));
});

test("T-1594 AC-2: пустая строка '' в теле do не прячет сверки ниже неё; сравнение и свёртка вместе — тоже счёт", () => {
  table([
    ["после пустой строки", "do $$ begin\n  assert (select note from worklog where id = 5) = '', 'проба';\n  assert (select string_agg(code, ' ') from public.kinds) = 'a b', 'проба';\nend $$;\n", 3, "kinds"],
    ["count(*) = 1 and bool_and(…)", "do $$ begin\n  assert (select count(*) = 1 and bool_and(status = 'completed') from dev_ci_runs), 'проба';\nend $$;\n", 2, "dev_ci_runs"],
  ], printed("supabase/tests/dev_events_checks.sql"));
});

// ───────────────────────── (в) ─────────────────────────
const body = (s) => `import { expect, it } from "vitest";\nimport { one, rows, sql } from "./support";\nit("проба", async () => {\n${s}});\n`;
test("T-1594 AC-2: (в) SQL в строке TypeScript, список строками без счётчика: сверен с перечнем или по длине", () => {
  table([
    ["строки ответа — перечень", body('  expect(sql("select code from public.kinds order by code").split("\\n")).toEqual(["a", "b"]);\n'), 4, "kinds"],
    ["длина", body('  expect(await rows("select id from public.operations")).toHaveLength(3);\n'), 4, "operations"],
    ["длина числом", body('  expect((await rows("select id from public.operations")).length).toBe(3);\n'), 4, "operations"],
    ["ждут пусто", body('  expect(await rows("select id from public.substitutions where ended_at is null")).toEqual([]);\n'), 4, "substitutions"],
    ["ответ клиента базы", body('  expect((await admin.query("select org_id from public.events where channel = \'mail\'")).rows).toEqual([{ org_id: "a" }]);\n'), 4, "events"],
    ["список собран выше", body('  const got = (await rows("select distinct r.code from public.role_grants g join public.roles r on r.id = g.role_id")).map((r) => r.code);\n  expect(got).toEqual(["admin", "hr"]);\n'), 4, "roles"],
    ["перечень одним текстом", body('  expect(sql("select code from public.kinds order by code")).toBe("a\\nb");\n'), 4, "kinds"],
    ["with", body('  expect(sql("with t as (select code from public.kinds) select code from t").split("\\n")).toEqual(["a", "b"]);\n'), 4, "kinds"],
  ], printed(TS));
});

test("T-1594 AC-3: (в) своё, до и после и одна строка для дальнейших шагов молчат; порча каждого печатается", () => {
  table([
    ["свой номер", body('  expect(await rows("select id from public.documents where author_id = $1", [me])).toHaveLength(1);\n'), " where author_id = $1", ""],
    ["своё имя", body('  expect(await rows("select title from public.orgs where name = \'Проба\'")).toEqual([{ title: "x" }]);\n'), " where name = 'Проба'", ""],
    ["до и после", body('  const before = await rows("select id from public.operations");\n  await act();\n  expect(await rows("select id from public.operations")).toEqual(before);\n'), "toEqual(before)", 'toEqual(["a", "b"])'],
    ["одна строка для дальнейших шагов", body('  const org = (await one("select id from public.orgs")).id;\n  expect([await may("a", org), await may("b", org)]).toEqual([true, true]);\n'), '(await one("select id from public.orgs")).id;\n  expect([await may("a", org), await may("b", org)]).toEqual([true, true])', 'await rows("select id from public.orgs");\n  expect(org).toEqual([{ id: "7" }])'],
    ["первая строка", body('  expect(await rows("select id from public.operations order by id limit 1")).toHaveLength(1);\n'), " limit 1", ""],
    ["«есть среди прочих»", body('  expect(await rows("select action from public.actions")).toEqual(expect.arrayContaining([{ action: "x" }]));\n'), 'expect.arrayContaining([{ action: "x" }])', '[{ action: "x" }]'],
  ], cleanThenSpoiled(TS));
});

// ───────────────────────── (г) ─────────────────────────
test("T-1594 AC-1: (г) запрос в прежней строке, добавлена или изменена только сверка — печатается строкой запроса; прочие добавленные строки её не будят", () => {
  const total = 'import { expect, test } from "@playwright/test";\nimport { sql } from "../support/db";\nconst total = (t: string) => sql(`select count(*) from public.${t}`);\ntest("проба", () => {\n  expect(total("companies")).toBe("2");\n  expect(total("operations")).toBe("3");\n  expect(1 + 1).toBe(2);\n});\n';
  const list = 'import { sql } from "../support/db";\nconst WANT = [\n  "a",\n  "b",\n];\nconst codes = sql("select string_agg(code, \' \') from public.kinds").split(" ");\nexpect(codes).toEqual(WANT);\nexpect(1 + 1).toBe(2);\n';
  const module_ = 'import { SECTIONS } from "./sections";\nconst WANT = [\n  "a",\n  "b",\n];\nexpect(SECTIONS.map((s) => s.id)).toEqual(WANT);\nexpect(1 + 1).toBe(2);\n';
  table([
    ["новая сверка прежним помощником", total, [6], [3]],
    ["чужая добавленная строка", total, [7], []],
    ["добавлен сам запрос", total, [3], [3]],
    ["перечень ожидания стоит выше", list, [4], [6]],
    ["сверка списка", list, [7], [6]],
    ["список: чужая добавленная строка", list, [8], []],
    ["чистый TypeScript: перечень ожидания стоит выше", module_, [4], [6]],
    ["чистый TypeScript: чужая добавленная строка", module_, [7], []],
  ], (text, added, want) => {
    const got = [...check("e2e/orders/any-order.spec.ts", text, added).keys()];
    return JSON.stringify(got) === JSON.stringify(want) ? "" : `добавлена строка ${added}: ждали ${JSON.stringify(want)}, напечатаны ${JSON.stringify(got)}`;
  });
});

// ───────────────────────── Часть ответа — список ─────────────────────────
test("T-1594 AC-2: TypeScript — длины списков, собранные в один ответ, и перечень из готовых имён; поле, сравнение и ответ функции молчат", () => {
  const head = 'import { readFileSync } from "node:fs";\nimport { LEAD, REV, ROLES, SECTIONS, pages } from "./lib";\nconst kinds = JSON.parse(readFileSync("docs/kinds.json", "utf8")).kinds;\n';
  table([
    ["две длины", `${head}expect([kinds.length, SECTIONS.length]).toEqual([29, 9]);\n`, 4, "kinds"],
    ["перечень из имён модуля", `${head}expect(ROLES).toEqual([REV, LEAD]);\n`, 4, "ROLES"],
  ], printed("scripts/kinds.test.ts"));
  table([
    ["сравнение, а не список", `${head}expect([kinds.length > 5, SECTIONS.length > 1]).toEqual([true, true]);\n`, "[kinds.length > 5, SECTIONS.length > 1]).toEqual([true, true])", "[kinds.length, SECTIONS.length]).toEqual([29, 9])"],
    ["ответ функции с типом", `${head}expect((await pages<Row>(get, "t")).length).toBe(999);\n`, '(await pages<Row>(get, "t")).length', "kinds.length"],
  ], cleanThenSpoiled("scripts/kinds.test.ts"));
});
