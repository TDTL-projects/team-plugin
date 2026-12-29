// node --test plugins/tdtl-team/skills/take-task/scripts/test_t1594_own_rows.mjs
// T-1594: own-rows.mjs — тест под замком не сверяет весь справочник или всю таблицу. Договор команды и формы — specs/T-1594/spec.md.
// Каждый образец — отдельный файл. У чистых образцов есть порча: убрали отбор — строка обязана напечататься, иначе тест ничего не ловил бы.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "own-rows.mjs");
const PLUGIN = join(dirname(SCRIPT), "../../..");
const tmp = mkdtempSync(join(tmpdir(), "t1594-"));
let n = 0;
const dir = () => { const d = join(tmp, `d${n++}`); mkdirSync(d); return d; };
const file = (text) => { const p = join(tmp, `f${n++}.txt`); writeFileSync(p, text); return p; };
const put = (root, path, text) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); };

/** Команда так, как её зовут: список файлов замка, дифф, корень. */
async function own(root, files, diff) {
  const { main } = await import("./own-rows.mjs");
  return main(["--files", file(files.join("\n") + "\n"), "--diff", file(diff), "--root", root]);
}
/** Найденное в файле: номер строки → текст находки. */
const found = (out, path) => new Map(out.split("\n").filter((l) => l.startsWith(`${path}:`)).map((l) => [Number(/^:(\d+) — \S/.exec(l.slice(path.length))?.[1]), l]));
/** Дифф, в котором файл новый: добавлены все строки. */
const fresh = (path, text) => { const l = text.replace(/\n$/, "").split("\n");
  return `diff --git a/${path} b/${path}\nnew file mode 100644\n--- /dev/null\n+++ b/${path}\n@@ -0,0 +1,${l.length} @@\n${l.map((x) => `+${x}\n`).join("")}`; };
/** Один образец новым файлом: какие строки напечатаны. */
async function check(path, text) {
  const root = dir(); put(root, path, text);
  const r = await own(root, [path], fresh(path, text));
  assert.equal(r.code, 0, `находки — не ошибка входа: ${r.out}`);
  return found(r.out, path);
}
const numbers = (m) => [...m.keys()];
/** Все формы сразу: красный тест называет каждую несработавшую. */
async function table(forms, one) {
  const bad = [];
  for (const [name, ...form] of forms) { const why = await one(...form); if (why) bad.push(`${name}: ${why}`); }
  assert.deepEqual(bad, [], `не так: ${bad.length} из ${forms.length}`);
}
/** Форма печатается на своей строке; what — таблица или список, который назван в находке. */
const printed = (path) => async (text, line, what) => {
  const got = await check(path, text);
  if (!got.has(line) || got.size !== 1) return `ждали строку ${line}, напечатаны ${JSON.stringify(numbers(got))}`;
  return what && !got.get(line).includes(what) ? `не названо «${what}»: ${got.get(line)}` : "";
};
/** Чистый образец молчит, испорченный (from → to) печатается. */
const cleanThenSpoiled = (path) => async (text, from, to) => {
  const got = await check(path, text);
  if (got.size) return `чистый образец напечатан: ${[...got.values()].join(" | ")}`;
  assert.ok(text.includes(from), `в образце нет «${from}»`);
  return (await check(path, text.replace(from, to))).size ? "" : `порча «${from}» → «${to}» не напечатана`;
};

// ───────────────────────── AC-1 ─────────────────────────
const git = (root, ...args) => {
  const r = spawnSync("git", ["-c", "user.name=t1594", "-c", "user.email=t1594@example.kz", "-c", "core.autocrlf=false", ...args], { cwd: root, encoding: "utf8", env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null" } });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout;
};
const WHOLE = (t, name = "проба") => `select is((select count(*) from public.${t}), 3::bigint, '${name}');\n`;
/** Репозиторий с прежними тестами: в них те же ошибки, но их сделала не эта задача. */
function repo() {
  const root = dir();
  put(root, "db/a/matrix.sql", `${WHOLE("companies", "прежняя")}select 1;\n`);
  put(root, "db/b/matrix.sql", "select 1;\n");
  git(root, "init", "-q"); git(root, "add", "-A"); git(root, "commit", "-qm", "база");
  return root;
}

test("T-1594 AC-1: печатается строка, добавленная в тест задачи, — файл, строка, таблица; прежняя строка файла и чужой файл молчат", async () => {
  const root = repo();
  put(root, "db/a/matrix.sql", `-- новая первая строка\n${WHOLE("companies", "прежняя")}select 1;\n${WHOLE("operations")}`);
  put(root, "db/b/matrix.sql", `select 1;\n${WHOLE("people")}`);
  const r = await own(root, ["db/a/matrix.sql"], git(root, "diff", "HEAD"));
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(numbers(found(r.out, "db/a/matrix.sql")), [4], r.out);
  assert.match(found(r.out, "db/a/matrix.sql").get(4), /operations/);
  assert.equal(found(r.out, "db/b/matrix.sql").size, 0, "db/b не из замка");
  assert.match(r.out, /просмотрено файлов: 1(?!\d)/);
});

test("T-1594 AC-1: запрос на несколько строк печатается один раз строкой, где он начат, даже когда добавлена только нижняя", async () => {
  const root = dir(), text = (tail) => `select is(\n  (select count(*)\n     from public.outbox\n${tail}  3::bigint, 'проба');\n`;
  put(root, "db/a/matrix.sql", text("    where object_id = tl_matrix.nid('Ш')),\n"));
  git(root, "init", "-q"); git(root, "add", "-A"); git(root, "commit", "-qm", "база");
  put(root, "db/a/matrix.sql", text("    where kind = 'case.stopped'),\n"));
  const r = await own(root, ["db/a/matrix.sql"], git(root, "diff", "HEAD"));
  assert.deepEqual(numbers(found(r.out, "db/a/matrix.sql")), [2], r.out);
});

test("T-1594 AC-1: новый файл теста, показанный через git add -N, печатается; без него — назван среди неразобранных", async () => {
  const root = repo(), path = "db/c/matrix.new.sql", seen = "db/a/matrix.sql";
  put(root, path, `select 1;\n${WHOLE("operations")}`);
  put(root, seen, `${WHOLE("companies", "прежняя")}select 1;\nselect 2;\n`);
  const hidden = await own(root, [path, seen], git(root, "diff", "HEAD"));
  assert.equal(found(hidden.out, path).size, 0);
  assert.match(hidden.out, /просмотрено файлов: 1(?!\d)/);
  assert.match(hidden.out, new RegExp(`не разобрано:.*${path.replaceAll(".", "\\.")}.*нет в диффе`), "новый файл не показан — это должно быть видно");
  git(root, "add", "-N", path);
  const r = await own(root, [path, seen], git(root, "diff", "HEAD"));
  assert.deepEqual(numbers(found(r.out, path)), [2], r.out);
  assert.match(r.out, /просмотрено файлов: 2(?!\d)/);
});

test("T-1594 AC-1: другой язык назван неразобранным; повтор и пустые строки списка не мешают", async () => {
  const root = dir(), path = "db/a/matrix.sql", sh = "tests/run_checks.sh", text = WHOLE("operations");
  put(root, path, text); put(root, sh, "echo 1\n");
  const r = await own(root, [path, "", sh, path], fresh(path, text) + fresh(sh, "echo 1\n"));
  assert.equal(r.code, 0, r.out);
  assert.equal(r.out.split("\n").filter((l) => l.startsWith(`${path}:1 `)).length, 1, r.out);
  assert.match(r.out, /просмотрено файлов: 1(?!\d)/);
  assert.match(r.out, /не разобрано:.*tests\/run_checks\.sh.*другой язык/);
});

test("T-1594 AC-1: файла из замка нет — ненулевой код, файл назван, находки остальных на месте", async () => {
  const root = dir(), path = "db/a/matrix.sql", text = WHOLE("operations");
  put(root, path, text);
  const r = await own(root, [path, "db/a/matrix.gone.sql"], fresh(path, text));
  assert.notEqual(r.code, 0, r.out);
  assert.match(r.out, /db\/a\/matrix\.gone\.sql/);
  assert.deepEqual(numbers(found(r.out, path)), [1]);
});

test("T-1594 AC-1: вход не прочитан — ненулевой код: нет аргумента, нет файла, пустой список, пустой дифф", async () => {
  const { main } = await import("./own-rows.mjs");
  const root = dir(), path = "db/a/matrix.sql", text = WHOLE("operations");
  put(root, path, text);
  const files = file(`${path}\n`), diff = file(fresh(path, text));
  assert.equal(main(["--files", files, "--diff", diff, "--root", root]).code, 0, "целый вход — код 0");
  for (const [why, args] of [
    ["без --files", ["--diff", diff, "--root", root]], ["без --diff", ["--files", files, "--root", root]], ["без --root", ["--files", files, "--diff", diff]],
    ["списка нет на диске", ["--files", join(tmp, "нет.txt"), "--diff", diff, "--root", root]], ["диффа нет на диске", ["--files", files, "--diff", join(tmp, "нет.diff"), "--root", root]],
    ["список пуст", ["--files", file("\n"), "--diff", diff, "--root", root]], ["дифф пуст", ["--files", files, "--diff", file(""), "--root", root]],
  ]) assert.notEqual(main(args).code, 0, why);
});

test("T-1594 AC-1: запуск из командной строки — вывод и код те же: находка — 0, нет файла из замка — не 0", () => {
  const root = dir(), path = "db/a/matrix.sql", text = WHOLE("operations");
  put(root, path, text);
  const cli = (list) => spawnSync(process.execPath, [SCRIPT, "--files", file(list), "--diff", file(fresh(path, text)), "--root", root], { encoding: "utf8" });
  const ok = cli(`${path}\n`);
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(numbers(found(ok.stdout, path)), [1], ok.stdout);
  const gone = cli(`${path}\ndb/a/matrix.gone.sql\n`);
  assert.notEqual(gone.status, 0);
  assert.match(gone.stdout + gone.stderr, /matrix\.gone\.sql/);
});

// ───────────────────────── AC-2 ─────────────────────────
test("T-1594 AC-2: SQL — число строк, полный список и его длина без отбора или с отбором не по своему объекту", async () => {
  await table([
    ["число по всей таблице", "select 1;\nselect is((select count(*) from public.operations), 3::bigint, 'проба');\n", 2, "operations"],
    ["по виду", "select is((select count(*) from public.outbox where kind = 'case.stopped'), 3::bigint, 'проба');\n", 1, "outbox"],
    ["по статусу", "select is((select count(*) from public.orders where state = 'open'), 2::bigint, 'проба');\n", 1, "orders"],
    ["по началу имени", "select is(array(select operation from public.operations where operation like 'order.%' order by 1), array['order.replace'], 'проба');\n", 1, "operations"],
    ["по схеме", "select is((select string_agg(policyname, ', ' order by 1) from pg_policies where schemaname = 'storage'), 'tl_insert, tl_select', 'проба');\n", 1, "pg_policies"],
    ["все, кроме одного", "select is((select count(*) from public.approval_kinds where kind <> 'Ф8'), 28::bigint, 'проба');\n", 1, "approval_kinds"],
    ["все, кроме названных", "select is((select count(*) from public.approval_kinds where kind not in ('Ф8', 'Ф9')), 27::bigint, 'проба');\n", 1, "approval_kinds"],
    ["пусто с таким отбором", "select is(array(select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname ~ '^(op_)?order_' order by 1), array[]::text[], 'проба');\n", 1, "pg_proc"],
    ["длина списка", "select is(cardinality(array(select code from public.document_kinds)), 6, 'проба');\n", 1, "document_kinds"],
    ["своё имя через «или» с началом имени", "select is((select count(*) from public.operations where operation ~ '^order[_.]' or operation = 'fact.confirm'), 4::bigint, 'проба');\n", 1, "operations"],
    ["соединение таблиц — не отбор", "select is((select count(*) from public.orders o join public.companies c on c.id = o.customer_id), 4::bigint, 'проба');\n", 1, "orders"],
    ["отбор и ожидание ниже по тексту", "select is(\n  (select count(*)\n     from public.outbox\n    where kind = 'case.stopped'),\n  3::bigint,\n  'проба');\n", 2, "outbox"],
    ["проверка помощником репозитория", "select pg_temp.eq((select string_agg(code, ',' order by sort) from approval_kinds where status = 'снят'), 'Ф8', 'проба');\n", 1, "approval_kinds"],
    ["assert в блоке do", "do $$\nbegin\n  assert (select count(*) from approval_kinds) = 29, 'проба';\nend $$;\n", 3, "approval_kinds"],
    ["число в переменную, сверка ниже", "do $$ declare n int;\nbegin\n  select count(*) into n from worklog where item_id like 'T-110_';\n  if n <> 3 then raise exception 'проба'; end if;\nend $$;\n", 3, "worklog"],
  ], printed("db/order/matrix.sql"));
});

test("T-1594 AC-2: SQL внутри строки TypeScript — те же формы; ожидание может стоять ниже", async () => {
  const head = 'import { expect, test } from "@playwright/test";\nimport { sql } from "../support/db";\n';
  await table([
    ["число по всей таблице", `${head}test("проба", () => {\n  expect(sql("select count(*) from public.operations;")).toBe("3");\n});\n`, 4, "operations"],
    ["по виду", `${head}test("проба", () => {\n  expect(sql(\`select count(*) from public.outbox where kind = 'case.stopped';\`)).toBe("3");\n});\n`, 4, "outbox"],
    ["по началу имени", `${head}test("проба", () => {\n  expect(sql(\`select string_agg(title, ', ' order by title) from public.document_kinds where code like 'stand-%';\`)).toBe("Акт, Счёт");\n});\n`, 4, "document_kinds"],
    ["все, кроме", `${head}test("проба", () => {\n  expect(sql(\`select count(*) from public.approval_kinds where kind <> 'Ф8';\`)).toBe("28");\n});\n`, 4, "approval_kinds"],
    ["пусто с таким отбором", `${head}test("проба", () => {\n  expect(sql(\`select count(*) from public.approval_kinds where status = 'снят';\`)).toBe("0");\n});\n`, 4, "approval_kinds"],
    ["запрос в начале файла, ожидание ниже", `${head}const kinds = \`select 'виды:';\n  select string_agg(title, ', ' order by title) from public.document_kinds\n   where state = 'on';\`;\ntest("проба", () => {\n  const out = sql(kinds).split("\\n");\n  expect(out).toEqual([\n    "виды:",\n    "Акт, Счёт",\n  ]);\n});\n`, 4, "document_kinds"],
  ], printed("e2e/orders/any-order.spec.ts"));
});

const TS = 'import { test } from "node:test";\nimport assert from "node:assert/strict";\nimport { readFileSync } from "node:fs";\nimport { SECTIONS } from "./sections";\nconst kinds = () => JSON.parse(readFileSync(new URL("../kinds.json", import.meta.url), "utf8")).kinds;\n';
test("T-1594 AC-2: TypeScript — список из модуля или файла сверен целиком, по длине или с отбором не по своему", async () => {
  await table([
    ["длина списка из файла", `${TS}test("проба", () => {\n  assert.equal(kinds().length, 29);\n});\n`, 7],
    ["длина списка из модуля", `${TS}test("проба", () => {\n  expect(SECTIONS).toHaveLength(9);\n});\n`, 7, "SECTIONS"],
    ["полный перечень", `${TS}test("проба", () => {\n  expect(SECTIONS.map((s) => s.id)).toEqual(["orders", "money"]);\n});\n`, 7, "SECTIONS"],
    ["по виду", `${TS}test("проба", () => {\n  assert.equal(kinds().filter((k) => k.kind === "право").length, 4);\n});\n`, 7],
    ["по началу имени", `${TS}test("проба", () => {\n  assert.deepEqual(kinds().filter((k) => k.code.startsWith("Ф")).map((k) => k.code), ["Ф1", "Ф2"]);\n});\n`, 7],
    ["все, кроме", `${TS}test("проба", () => {\n  assert.equal(kinds().filter((k) => k.code !== "Ф8").length, 28);\n});\n`, 7],
    ["пусто с таким отбором", `${TS}test("проба", () => {\n  assert.deepEqual(kinds().filter((k) => k.status === "снят").map((k) => k.code), []);\n});\n`, 7],
    ["список собран выше, сверка ниже", `${TS}test("проба", () => {\n  const all = kinds();\n  const codes = all.map((k) => k.code);\n  const want = ["Ф1", "Ф2"];\n  assert.deepEqual(codes, want);\n});\n`, 10],
  ], printed("scripts/kinds.test.ts"));
});

// ───────────────────────── AC-3 ─────────────────────────
test("T-1594 AC-3: SQL — ноль постороннего, свой объект и сравнение до и после молчат; порча каждого печатается", async () => {
  const admin = "select tl_matrix.login_as('postgres');\n";
  await table([
    ["свой номер", "select is((select count(*) from public.orders where order_id = tl_matrix.nid('Ш')), 2::bigint, 'проба');\n", " where order_id = tl_matrix.nid('Ш')", ""],
    ["свой номер и вид", "select is((select count(*) from public.outbox where kind = 'case.stopped' and object_id = tl_matrix.nid('Ш')), 1::bigint, 'проба');\n", " and object_id = tl_matrix.nid('Ш')", ""],
    ["свой отбор ниже по тексту", "select is(\n  (select count(*)\n     from public.outbox\n    where kind = 'case.stopped'\n      and object_id = tl_matrix.nid('Ш')),\n  1::bigint, 'проба');\n", "      and object_id = tl_matrix.nid('Ш')", ""],
    ["поимённый перечень", "select is(array(select operation from public.operations where operation in ('order.replace', 'order.report_result') order by 1), array['order.replace', 'order.report_result'], 'проба');\n", "operation in ('order.replace', 'order.report_result')", "operation like 'order.%'"],
    ["посторонний после входа", `select tl_matrix.login_as('nobody');\nselect is((select count(*) from public.orders), 0::bigint, 'проба');\n${admin}`, "login_as('nobody')", "login_as('postgres')"],
    ["посторонний ролью базы", "set local role authenticated;\nselect is((select count(*) from public.orders), 0::bigint, 'проба');\nreset role;\n", "set local role authenticated;", "reset role;"],
    ["посторонние помощником, ответы по людям", "select is(tl_matrix.asks(array['nobody', 'op'], 'select concat_ws('' '', (select count(*) from public.orders), (select count(*) from public.facts where object_kind = ''order''))'), array['nobody: 0 0', 'op: 0 0'], 'проба');\n",
      "tl_matrix.asks(array['nobody', 'op'], 'select concat_ws('' '', (select count(*) from public.orders), (select count(*) from public.facts where object_kind = ''order''))'), array['nobody: 0 0', 'op: 0 0']", "(select count(*) from public.orders), 0::bigint"],
    ["посторонние помощником, ожидание собрано по списку людей", "select is(tl_matrix.asks(array['nobody', 'op'], 'select count(*) from public.orders'), array(select w || ': 0' from unnest(array['nobody', 'op']) as w), 'проба');\n",
      "tl_matrix.asks(array['nobody', 'op'], 'select count(*) from public.orders'), array(select w || ': 0' from unnest(array['nobody', 'op']) as w)", "(select count(*) from public.orders), 0::bigint"],
    ["до и после через временную таблицу", "create temp table was as select count(*) as n from public.operations;\nselect is((select count(*) from public.operations), (select n + 1 from was), 'проба');\n", "(select n + 1 from was)", "30::bigint"],
    ["до и после: чем отличается от снимка", "create temp table kinds0 as select code, to_jsonb(k) as j from approval_kinds k;\nselect pg_temp.eq((select string_agg(k.code, ',' order by k.sort) from approval_kinds k full join kinds0 b on b.code = k.code where to_jsonb(k) is distinct from b.j), 'Ф8', 'проба');\n",
      "full join kinds0 b on b.code = k.code where to_jsonb(k) is distinct from b.j", "where k.status = 'снят'"],
    ["до и после в блоке do", "do $$ declare n0 int;\nbegin\n  select count(*) into n0 from system_log;\n  perform pg_temp.act();\n  assert (select count(*) from system_log) = n0 + 1, 'проба';\nend $$;\n", "= n0 + 1", "= 12"],
  ], cleanThenSpoiled("db/order/matrix.sql"));
});

test("T-1594 AC-3: SQL внутри строки TypeScript — то же; порча каждого печатается", async () => {
  const body = (s) => `import { expect, test } from "@playwright/test";\nimport { sql } from "../support/db";\ntest("проба", () => {\n  const id = "7";\n${s}});\n`;
  await table([
    ["свой номер параметром", body("  expect(sql(`select count(*) from public.outbox where kind = 'case.stopped' and object_id = :'id';`, { id })).toBe(\"1\");\n"), " and object_id = :'id'", ""],
    ["свой номер подстановкой", body("  expect(sql(`select count(*) from public.orders where order_id = '${id}';`)).toBe(\"1\");\n"), " where order_id = '${id}'", ""],
    ["посторонний", body("  expect(sql(`begin; set local role authenticated; select count(*) from public.orders; rollback;`)).toBe(\"0\");\n"), "set local role authenticated; ", ""],
    ["до и после", body("  const count = () => Number(sql(`select count(*) from public.operations;`));\n  const before = count();\n  sql(`select public.act('${id}');`);\n  expect(count()).toBe(before + 1);\n"), "before + 1", "30"],
  ], cleanThenSpoiled("e2e/orders/any-order.spec.ts"));
});

test("T-1594 AC-3: TypeScript — своё имя, свои данные и сравнение до и после молчат; порча каждого печатается", async () => {
  const body = (s) => `${TS}test("проба", () => {\n${s}});\n`;
  await table([
    ["своё имя", body('  assert.equal(kinds().filter((k) => k.code === "Ф8").length, 1);\n'), 'k.code === "Ф8"', 'k.status === "снят"'],
    ["поиск по имени", body('  assert.deepEqual(kinds().find((k) => k.code === "Ф8").roles, ["ведущий"]);\n'), '.find((k) => k.code === "Ф8").roles, ["ведущий"]', '.map((k) => k.code), ["Ф8"]'],
    ["поимённый перечень", body('  assert.deepEqual(["Ф3", "О4"].filter((c) => !kinds().some((k) => k.code === c)), []);\n'), '["Ф3", "О4"].filter((c) => !kinds().some((k) => k.code === c)), []', 'kinds().map((k) => k.code), ["Ф3", "О4"]'],
    ["свои данные в тесте", body('  const rows = [{ code: "x" }, { code: "y" }];\n  assert.equal(rows.length, 2);\n'), '[{ code: "x" }, { code: "y" }]', "kinds()"],
    ["до и после", body('  const before = kinds().length;\n  act();\n  assert.equal(kinds().length, before + 1);\n'), "before + 1", "30"],
  ], cleanThenSpoiled("scripts/kinds.test.ts"));
});

test("T-1594 AC-3: файл, который тест сам записал во временную папку, — свои данные; тот же счёт по файлу репозитория печатается", async () => {
  const text = 'import assert from "node:assert/strict";\nimport { mkdtempSync, readFileSync } from "node:fs";\nimport { join } from "node:path";\nimport { tmpdir } from "node:os";\nconst dir = mkdtempSync(join(tmpdir(), "x-"));\nconst out = join(dir, "events.json");\nrun(out);\nconst rows = JSON.parse(readFileSync(out, "utf8"));\nassert.equal(rows.length, 2);\n';
  await table([["свой файл", text, 'join(dir, "events.json")', '"docs/events.json"']], cleanThenSpoiled("scripts/events.test.ts"));
});

// ───────────────────────── AC-4, AC-5: тексты правил — по смыслу, не дословно ─────────────────────────
const md = (path) => readFileSync(join(PLUGIN, path), "utf8");
const AGENT = "agents/spec-tests.md", REVIEWER = "agents/reviewer.md", SHORT = "skills/dedal-dev/refs/short-checks.md";
/** Текст вокруг первого упоминания команды: правило может занять абзац или пару пунктов. */
const near = (text) => { const i = text.indexOf("own-rows.mjs"); return i < 0 ? "" : text.slice(Math.max(0, i - 600), i + 1000); };

test("T-1594 AC-4: spec-tests — в «Замок», до коммита каждого замка; порядок запуска не пересказан", () => {
  const lock = md(AGENT).split(/^## /m).find((s) => s.startsWith("Замок"));
  const said = near(lock);
  assert.ok(said, "в «Замок» нет ссылки на own-rows.mjs");
  assert.match(said, /(до|перед) коммит/i);
  assert.match(said, /tests-N\.lock|кажд\S+ замк/i, "и следующий замок, не только первый");
  assert.match(said, /«Проверк/, "куда писать ответ");
  assert.match(said, /short-checks\.md/, "порядок — ссылкой");
  assert.ok(lock.indexOf("own-rows.mjs") < lock.indexOf("**Доделка.**"), "рядом с «Типы — до замка», до «Доделка»");
  assert.doesNotMatch(md(AGENT), /own-rows\.mjs[^\n]*--files/, "аргументы — только в short-checks.md");
});

test("T-1594 AC-4: reviewer — запуск на PR, сверка с «Проверками» спеки, строка без ответа — блокер", () => {
  const said = near(md(REVIEWER));
  assert.ok(said, "нет ссылки на own-rows.mjs");
  assert.match(said, /«Проверк/);
  assert.match(said, /без ответа|ответа нет|нет ответа/i);
  assert.match(said, /блок(ер|ирует)/i);
  assert.match(said, /short-checks\.md/, "порядок — ссылкой");
  assert.doesNotMatch(md(REVIEWER), /own-rows\.mjs[^\n]*--files/, "аргументы — только в short-checks.md");
});

test("T-1594 AC-4: short-checks — как снять дифф и позвать команду, оба вида ответа, непустой код — не «чисто»", () => {
  const sec = md(SHORT).split(/^## /m).find((s) => s.includes("own-rows.mjs"));
  assert.ok(sec, "нет раздела с own-rows.mjs");
  for (const flag of ["--files", "--diff", "--root"]) assert.ok(sec.includes(flag), `нет ${flag}`);
  assert.match(sec, /git add -N/, "новый файл ещё не в git");
  assert.match(sec, /git (-\S+ \S+ )*diff/);
  assert.match(sec, /файл:строка/);
  assert.match(sec, /сужено/);
  assert.match(sec, /AC-n про вс[её]/);
  assert.match(sec, /ревьюер/i);
  assert.match(sec, /не разобран|ненулев|код [12]/i, "пустой ответ не принимают за чистый");
});

for (const [path, name] of [[AGENT, "spec-tests"], [REVIEWER, "reviewer"]]) {
  test(`T-1594 AC-5: ${name} — «остальные не изменились» доказывают сравнением до и после или по названным строкам, а не числом по всей таблице`, () => {
    const at = [...md(path).matchAll(/остальн\S+(?: \S+)? не (?:из|по)мен[яи]/gi)].map((m) => m.index);
    assert.ok(at.length, "нет слов «остальные не изменились»");
    const said = at.map((i) => md(path).slice(Math.max(0, i - 300), i + 700)).join("\n");
    assert.match(said, /до и после/i);
    assert.match(said, /одн\S+ (сделк|транзакц)/i);
    assert.match(said, /параллельн/i);
    assert.match(said, /назван\S+ строк/i);
    assert.match(said, /не числ\S+/i);
  });
}

// ───────────────────────── AC-6: случаи до исправления, строками ─────────────────────────
// Настоящие строки на коммитах «До» (specs/T-1594/data.md); длинные хвосты сокращены. Числа опыта по PR целиком — прогон у себя, specs/T-1594/spec.md.
const CASES = [
  ["T-1653", "db/process/matrix.stop.sql", [1], String.raw`select is((select array[count(*), count(*) filter (where (subject || body || link) ~* 'тайна|Матрица|matrix-|логист|L1653')] from public.outbox where kind = 'case.stopped'), array[3, 0]::bigint[], 'T-1653 AC-8: ни причины, ни названия компании, ни того, кто остановил, в письме нет');
`],
  ["T-1657", "db/order/matrix.sql", [1], String.raw`select is((select array_agg(concat_ws(' ', operation, object_kind, coalesce(agent_level::text, 'только человек')) order by operation collate "C") from public.operations where operation ~ '^order[_.]' or operation = 'fact.confirm'), array['fact.confirm fact только человек', 'order.replace order только человек', 'order.report_result order только человек', 'order_result.receive order_result только человек'], 'T-1657 AC-5 (3.2): операций у заказа ровно три и «подтвердить поле»');
`],
  ["T-1651", "db/document/matrix.sql", [1], String.raw`select is(array(select operation || ' ' || coalesce(approval_kind, '—') || ' ' || (agent_level is null)::text from public.operations where operation ~ '^(document|share_list)' or operation in ('company.add_document', 'company.request_document') order by operation collate "C"), array['company.add_document — true', 'company.request_document — true', 'document.add_version — true', 'share_list.approve Т7 true', 'share_list.revoke — true'], 'T-1651 AC-2 (2.6): вид утверждения Т7 назван у одной операции');
`],
  ["T-1659", "db/invite/matrix.claims.sql", [1], String.raw`select is(array(select operation from public.operations where without_company and handler_fn !~ '[0-9]' order by operation), array['guest.open', 'invite.accept', 'telegram_link.remove'], 'T-1659 AC-5 (П4): список «можно без компании» закрыт');
`],
  ["T-1665", "db/money/matrix.strangers.sql", [1], String.raw`select is(array(select tl_matrix.do65(w, op, o, '{}', p_keep => false, p_agent => 'key56-' || upper(left(w, 4))) from (values (1, 'a651_head', 'company.issue_invoice', null), (4, 'a651_head', 'invoice.withdraw', '65дв-1')) as x (n, w, op, o) order by n) || (select count(*)::text from public.operations where operation ~ '^(invoice|payment|payment_allocation|refund|act)\.' or operation in ('company.issue_invoice', 'company.report_payment', 'company.confirm_payment', 'company.add_act')), array_fill('human_only'::text, array[12]) || array['12'], 'T-1665 AC-5 (3.2; П8): помощнику не дана ни одна из двенадцати денежных операций, и других нет');
`],
  ["T-1802", "e2e/documents/any-documents-rebuild.spec.ts", [6, 7], String.raw`import { spawnSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { DB, RESET, base } from "../support/db";
/** Защита файлов в базе: все политики хранилища, наш триггер, включена ли защита строк. */
const guarded = (when: string) => ${"`"}select '${"$"}{when}';
  select 'политики: ' || coalesce(string_agg(tablename || ' ' || cmd || ' ' || policyname || ' ' || roles::text, ', ' order by policyname), '—') from pg_policies where schemaname = 'storage';
  select 'триггеры: ' || coalesce(string_agg(tgname || ' ' || tgenabled::text, ', ' order by tgname), '—') from pg_trigger where tgrelid = 'storage.objects'::regclass and tgname like 'tl%';
  select 'защита строк: ' || relrowsecurity from pg_class where oid = 'storage.objects'::regclass;${"`"};

test("T-1802 AC-6: стенд пересобран поверх лежащего хранилища", async ({}, info) => {
  const text = ${"`"}begin;
    ${"$"}{RESET}
    ${"$"}{guarded("сброс")}
    ${"$"}{base}
    ${"$"}{guarded("накат")}
    rollback;${"`"};
  let ran = { status: 3 as number | null, stdout: "", stderr: "" };
  await expect.poll(() => {
    ran = spawnSync("psql", [DB, "-X", "-qAt"], { input: text, encoding: "utf8" });
    return /lock timeout|deadlock detected/.test(ran.stderr);
  }, { message: "соседи не отпускают таблицы", timeout: 60_000 }).toBe(false);
  expect(ran.stderr, "сброс и накат").toBe("");
  const lines = ran.stdout.trim().split("\n"), shot = (when: string) => lines.slice(lines.indexOf(when) + 1, lines.indexOf(when) + 4);
  expect(shot("сброс")).toEqual(["политики: —", "триггеры: —", "защита строк: true"]);
  expect(shot("накат")).toEqual([
    "политики: objects INSERT tl_document_files_insert {authenticated}, objects SELECT tl_document_files_select {authenticated}",
    "триггеры: tl_document_file_fixed O", "защита строк: true",
  ]);
});
`],
  ["T-1585", "supabase/functions/mcp/t1585_kinds_2.test.ts", [9], String.raw`const eq = (a: unknown, b: unknown, what: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(what); };

Deno.test('T-1585 AC-1: в справочнике видов мока Ф8 на месте, «снят»; другие виды не сняты', async () => {
  const kinds: Record<string, unknown>[] = JSON.parse(await Deno.readTextFile(new URL('../../../public/js/mockdata.json', import.meta.url))).approval_kinds;
  eq(kinds.filter(k => k.code === 'Ф8').map(k => [k.title, k.status, k.source]),
    [['слияние при вердикте «проверка ослаблена»', 'снят', 'D-0199']], 'строка Ф8');
  const rest = kinds.filter(k => k.code !== 'Ф8');
  eq(['Ф3', 'О4', 'О7', 'А1'].filter(c => !rest.some(k => k.code === c)), [], 'пропали виды');
  eq(rest.filter(k => k.status === 'снят').map(k => k.code), [], 'сняты и другие виды');
});
`],
  ["T-1769", "scripts/t1769_gate_fields.test.ts", [14], String.raw`const ROOT = new URL('../', import.meta.url);
const G = 'docs/architecture/contracts/gate-exchange';
const eq = (a: unknown, b: unknown, why = '') => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(why); };
const read = (path: string) => Deno.readTextFileSync(new URL(path, ROOT));
const cases = () => (JSON.parse(read(${"`"}${"$"}{G}/cases.json${"`"})) as { version: number; cases: Case[] }).cases;
const WANT: Want[] = [
  ['GE-10', 'document', undefined],
  ['GE-11', 'document', undefined],
];
const OLD: Record<string, string> = { 'GE-01': '5c8f', 'GE-02': '4637' };

Deno.test('T-1769 AC-3: случаи GE-10…GE-40', () => {
  const all = cases();
  eq(all.map((c) => c.id), [...Object.keys(OLD), ...WANT.map((w) => w[0])], 'номера случаев:');
});
`],
];
const T1645 = String.raw`import { expect, test } from "@playwright/test";
import { sql } from "../support/db";
function loaded(text: string, box: string) {
  const count = ${"`"}(select count(*) from auth.users) || ' ' || (select count(*) from public.companies) || ' ' || (select count(*) from public.memberships)${"`"};
  const out = sql(
    ${"`"}begin;\n${"$"}{text}\nselect 'раз ' || ${"$"}{count};\n${"$"}{text}\nselect 'два ' || ${"$"}{count}; rollback;${"`"},
  ).split("\n");
  const [once, twice] = ["раз ", "два "].map((w) => out.find((l) => l.startsWith(w))?.slice(4));
  expect(once, "счёт строк прочитан").toMatch(/^\d+( \d+){2}$/);
  expect(twice, ${"`"}${"$"}{box}: повторная заливка ничего не добавила${"`"}).toBe(once);
  return out.filter((l) => l.startsWith("= ")).map((l) => l.slice(2)).sort();
}
test("T-1645 AC-3: учётки стенда; повтор ничего не добавляет", () => {
  expect(loaded("select 1;", "box@stand-t1645.test")).toEqual(["client: Стенд: клиент В {head}"]);
});
`;

test("T-1594 AC-6: случаи до исправления — названы все восемь, что подпадают под AC-2, и только их строки", async () => {
  await table(CASES, async (path, want, text) => {
    const got = numbers(await check(path, text));
    return JSON.stringify(got) === JSON.stringify(want) ? "" : `ждали строки ${JSON.stringify(want)}, напечатаны ${JSON.stringify(got)}`;
  });
});

test("T-1594 AC-6: T-1645 — сравнение до и после повторной заливки не печатается; то же с числом — печатается", async () => {
  await table([["T-1645", T1645, ".toBe(once)", '.toBe("5 3 4")']], cleanThenSpoiled("e2e/people/any-stand-accounts.spec.ts"));
});
