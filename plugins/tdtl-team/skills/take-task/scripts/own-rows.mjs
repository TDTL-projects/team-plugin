#!/usr/bin/env node
// T-1594: сторож тестов под замком. Печатает добавленные задачей проверки, которые считают всю таблицу или весь справочник, а не свой объект:
// следующая задача законно добавит строку — и такой тест покраснеет. Решают Дедал и ревьюер, порядок — dedal-dev/refs/short-checks.md.
//   node own-rows.mjs --files <пути из замков, по одному в строке> --diff <вывод git diff с базой> --root <рабочая копия>
// Коды: 0 — вход прочитан, есть находки или нет; 2 — вход не прочитан или файла из замка нет.
// Скрипт только читает названные файлы. Полного разбора SQL и TypeScript здесь нет: текст режется на токены, дальше — правила из
// specs/T-1594/spec.md («Формы»). Сомнение — печатать.
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// ───────────────────────── Токены: общее ─────────────────────────
// Токен: t — вид (id, num, str, var, op, open, close, re), v — текст, a и b — место в файле, pair — парная скобка, up — ближайшая открытая.
// Отрезок [from, to) — всегда номера токенов.

const CLOSER = { "(": ")", "[": "]", "{": "}", "${": "}", "`": "`" };

/** Связывает скобки. Незакрытая тянется до конца, лишняя закрывающая ни на что не влияет. */
function link(toks, breaksAt = () => false) {
  let stack = [];
  toks.forEach((k, i) => {
    if (breaksAt(k)) { for (const o of stack) toks[o].pair = i; stack = []; }
    if (k.t === "close") {
      const at = stack.findLastIndex((o) => CLOSER[toks[o].v] === k.v);
      if (at >= 0) {
        for (const o of stack.slice(at)) toks[o].pair = i;
        k.pair = stack[at];
        stack.length = at;
      }
    }
    k.up = stack.at(-1) ?? -1;
    if (k.t === "open") { stack.push(i); k.pair = toks.length; }
  });
  return toks;
}
/** Следующий токен того же уровня: скобка перешагивается целиком. */
const next = (toks, i) => (toks[i].t === "open" ? toks[i].pair + 1 : i + 1);
/** Номер первого токена своего уровня, для которого верно test; нет — -1. */
function findAt(toks, from, to, test) {
  for (let i = from; i < to; i = next(toks, i)) if (test(toks[i], i)) return i;
  return -1;
}
/** Разрез отрезка по разделителям своего уровня. */
function split(toks, from, to, test) {
  const out = [];
  let start = from;
  for (let i = from; i < to; i = next(toks, i)) if (test(toks[i], i)) { out.push([start, i]); start = i + 1; }
  out.push([start, to]);
  return out;
}
const isOp = (k, ...v) => k?.t === "op" && v.includes(k.v);
const isId = (k, ...v) => k?.t === "id" && v.includes(k.v);
const isOpen = (k, v = "(") => k?.t === "open" && k.v === v;
const comma = (k) => isOp(k, ",");
/** Снимает скобки вокруг всего отрезка. */
function bare(toks, from, to) {
  while (from < to && isOpen(toks[from]) && toks[from].pair === to - 1) { from++; to--; }
  return [from, to];
}

// ───────────────────────── Что считать своим: имена столбцов и полей ─────────────────────────
// Вид, статус, схема и подобное — признак, под который попадут и чужие строки.
const TRAIT = /(?:^|_)(?:kind|type|status|state|role|level|reason|outcome|result|category|schema|source|topic|direction|currency|lang|locale|env|active|enabled|deleted|archived|(?:error|http|country|hs)_code)$/;
// В системных каталогах чужое ещё и имя таблицы-владельца: «все триггеры таблицы» — тоже полный перечень.
const CATALOG_TRAIT = /^(?:nspname|schemaname|\w*namespace|relkind|prokind|typtype|contype|tgtype|polcmd|cmd|tablename|table_name|event_object_table|tgrelid|conrelid|attrelid|indrelid|polrelid|classid|grantee|datname|usename|application_name)$/;
// Номер, ключ или имя строки. Ссылка на справочник (bucket_id = 'files') — не своё: у номера в готовом значении видна цифра.
const NUMBER = /(?:^|_)(?:id|oid|uuid|pid|no|num|number|pr|bin|ref|u?key)$/;
const NAME = /^(?:id|oid|key|code|name|title|slug|path|fingerprint|token|\w*(?:email|hash|sha|login|phone))$/;
/** Равенство столбца значению — отбор по своему? Незнакомый столбец — сомнение, а сомнение печатаем.
 *  value: word — готовая строка; byId — значение само взято по номеру (:'id', p.id, выборка по своему). */
const ownColumn = (col, { word, byId }) => !TRAIT.test(col) && (byId || NAME.test(col) || (NUMBER.test(col) && (word === undefined || /[\d\u0002]/.test(word) || /(?:no|num|number)$/.test(col))));
// Строка, которая сама похожа на номер объекта: T-98041, почта, uuid.
const ROW = /^(?:\p{L}{1,3}-\d{3,}|[^\s@]+@[^\s@]+|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/iu;
/** Имя значения говорит, что это номер или ключ: :'id', p.id, STAND_CODE, nid(…). */
const namesRow = (name) => { const n = snake(name.replace(/^:|['"]/g, "").split(".").at(-1)); return NUMBER.test(n) || NAME.test(n) || /id$/.test(n); };
const snake = (name) => name.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();

// Ответ «пусто»: ноль, прочерк, отказ.
const EMPTY = /^(?:|0|f|false|нет|null|—|–|-|none|\{\}|\[\]|denied|not_found|42501|пусто)$/i;
const emptyText = (text) => text.split(/[\s,;/|()]+/).every((w) => EMPTY.test(w));
// Ответы по людям: «nobody: 0 0», «a_head=0, anon=42501», «: 0» — имя подставляет сам тест.
const LABEL = /(?<![\p{L}\p{N}_.-])[\p{L}\p{N}_.-]+(?:=|: )|^\s*: /gu;
const labelled = (text) => /^\s*[\p{L}\p{N}_.-]*(?:=|: )/u.test(text);
/** Все ли ответы пусты. people — чьи ответы смотреть, когда люди названы рядом с запросом. */
function emptyAnswers(strings, people = []) {
  const all = strings.filter(labelled);
  if (!all.length) return strings.every(emptyText);
  const theirs = all.filter((s) => people.includes(s.trim().split(/=|: /)[0]));
  if (theirs.length) return theirs.every((s) => emptyText(s.replace(LABEL, " ")));
  return all.every((s) => emptyText(s.replace(LABEL, " "))) && strings.every((s) => labelled(s) || emptyText(s) || /^[a-z_]\w*$/i.test(s));
}

// ───────────────────────── SQL: токены ─────────────────────────
const HOLE = "\u0002"; // место ${…} внутри SQL из TypeScript
const WORD = `(?:[\\p{L}_${HOLE}][\\p{L}\\p{N}_$${HOLE}]*|"[^"]*")`;
const SQL = {
  space: /\s+/y,
  line: /--[^\n]*/y,
  meta: /\\[^\n]*/y, // команда psql: \gset, \set
  dollar: /\$(?:[\p{L}_][\p{L}\p{N}_]*)?\$/uy,
  cast: /::\s*(?:double precision|character varying|time(?:stamp)? with(?:out)? time zone|"?[\w.]+"?)(?:\s*\(\d[\d, ]*\))?(?:\s*\[\d*\])*/iy,
  param: /:(?:'[^'\n]*'|"[^"\n]*"|[a-z_]\w*)|\$\d+|%(?:\d+\$)?[LIs](?!\w)/iy, // и место в format('… %L')
  name: new RegExp(`${WORD}(?:\\.(?:${WORD}|\\*))*`, "uy"),
  num: /\d[\d.]*/y,
  op: /:=|(?:(?!--|\/\*)[-+*/<>=~!@#%^&|?])+/y,
};

/** Конец строки в кавычках: место сразу за закрывающей; -1 — не закрыта. */
function stringEnd(s, i, backslash) {
  for (let j = i + 1; j < s.length; j++) {
    if (backslash && s[j] === "\\") j++;
    else if (s[j] === "'") { if (s[j + 1] === "'") j++; else return j + 1; }
  }
  return -1;
}
/** Конец комментария: в PostgreSQL они вкладываются. */
function commentEnd(s, i) {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === "/" && s[j + 1] === "*") { depth++; j++; }
    else if (s[j] === "*" && s[j + 1] === "/") { j++; if (--depth === 0) return j + 1; }
  }
  return -1;
}
/** Токены SQL. base — место текста в файле: у запроса в строке номера строк те же, что в самом файле. broken — кавычка не закрыта. */
function lexSql(s, base = 0) {
  const toks = [];
  let i = 0, broken = false, m;
  const eat = (re) => { re.lastIndex = i; m = re.exec(s)?.[0]; return m !== undefined; };
  const push = (t, v, len, more) => { toks.push({ t, v, a: base + i, b: base + i + len, ...more }); i += len; };
  /** Строка: inner — текст без кавычек той же длины, что в файле; at — где он начинается. */
  const text = (open, end, close) => {
    if (end < 0) { broken = true; end = s.length; close = 0; }
    const inner = s.slice(i + open, end - close);
    push("str", s[i] === "$" ? inner : inner.replaceAll("''", " '"), end - i, { at: base + i + open }); // в $$…$$ кавычки не удваивают
  };
  while (i < s.length) {
    if (eat(SQL.space) || eat(SQL.line)) i += m.length;
    else if (s.startsWith("/*", i)) { const end = commentEnd(s, i); broken ||= end < 0; i = end < 0 ? s.length : end; }
    else if (eat(SQL.meta)) push("op", ";", m.length);
    else if (s[i] === "'") text(1, stringEnd(s, i, false), 1);
    else if (/[eE]/.test(s[i]) && s[i + 1] === "'") text(2, stringEnd(s, i + 1, true), 1);
    else if (eat(SQL.dollar)) { const end = s.indexOf(m, i + m.length); text(m.length, end < 0 ? -1 : end + m.length, m.length); }
    else if (eat(SQL.cast)) i += m.length;
    else if (eat(SQL.param)) push("var", m, m.length);
    else if (eat(SQL.name)) push(/^\u0002+$/.test(m) ? "var" : "id", m.replaceAll('"', "").toLowerCase(), m.length);
    else if (eat(SQL.num)) push("num", m, m.length);
    else if ("([".includes(s[i])) push("open", s[i], 1);
    else if (")]".includes(s[i])) push("close", s[i], 1);
    else if (",;".includes(s[i])) push("op", s[i], 1);
    else if (eat(SQL.op)) push("op", m.replace(/^([<>]?=|[<>])[-+]$/, "$1"), m.length); // «=-1»: минус — от числа
    else i++;
  }
  return { toks: link(toks, (k) => k.t === "op" && k.v === ";"), broken };
}

// ───────────────────────── SQL: какой запрос берёт таблицу целиком ─────────────────────────
const AGGREGATE = new Set(["count", "array_agg", "string_agg", "json_agg", "jsonb_agg", "json_object_agg", "jsonb_object_agg"]);
const GIVEN_CALL = new Set(["unnest", "generate_series", "string_to_table", "regexp_split_to_table"]); // перечень прямо в запросе
const JOIN = new Set(["natural", "left", "right", "full", "inner", "cross", "outer", "join", "lateral", "only"]);
const TAIL = new Set(["group", "having", "order", "limit", "offset", "window", "fetch", "for"]);
const SET = new Set(["union", "intersect", "except"]);
const FOLD = new Set(["lower", "upper", "trim", "btrim", "coalesce"]);
const NOT_COLUMN = new Set(["true", "false", "null", "array", "row", "select", "not", "current_date", "current_timestamp", "current_user", "session_user"]);
const MOMENT = new Set(["now", "current_date", "current_timestamp", "current_user", "session_user", "true", "false", "null"]);
// Схемы самих проверок: там данные, которые завёл тест (tl_matrix — матрица доступа tradelab-app).
const TEST_SCHEMA = /^(?:pg_temp|tl_matrix)\./;
// Таблицы, которые создал сам тест: снимок «до» или свои данные.
const CREATED = /\bcreate\s+(?:(?:local|global|temp|temporary|unlogged)\s+)*(?:table|view)\s+(?:if\s+not\s+exists\s+)?"?([\w.]+)/gi;
const createdIn = (src) => new Set([...src.matchAll(CREATED)].map((m) => m[1].toLowerCase()));

/** Окружение куска SQL: таблицы теста, от чьего имени идёт запрос, переменные, outer — запрос [from, to), в списке которого стоит сама проверка; given и ctes — свои у каждого запроса. */
const sqlEnv = (created, person = false) => ({ created, person, vars: new Map(), given: new Set(), ctes: new Map(), columns: new Map(), outer: null });
/** Имена одного запроса [from, to): перечни прямо в нём и общие подзапросы (with). */
function enter(toks, env, from, to) {
  env.given = new Set();
  env.ctes = new Map();
  env.columns = new Map();
  for (let i = from; i < to; i++) {
    const k = toks[i];
    if (!isOpen(k)) continue;
    const first = toks[i + 1], before = toks[i - 1];
    const plain = isId(first, "select") && findAt(toks, i + 1, k.pair, (x) => isId(x, "from")) < 0;
    if ((before?.t === "id" && GIVEN_CALL.has(before.v)) || isId(first, "values") || plain) {
      if (plain) for (let j = i + 1; j < k.pair; j = next(toks, j)) if (isId(toks[j], "as") && toks[j + 1]?.t === "id") env.given.add(toks[j + 1].v);
      for (const name of aliasAt(toks, k.pair + 1, toks.length).names) env.given.add(name);
    }
    // счёт подзапроса под своим именем: select is(x.n, 3) from (select count(*) as n from kinds) x
    if (!plain && isId(first, "select")) for (let j = i + 1; j < k.pair; j = next(toks, j)) if (isId(toks[j], "as") && toks[j + 1]?.t === "id") env.columns.set(toks[j + 1].v, [i + 1, k.pair]);
    // with имя [(столбцы)] as [not materialized] (запрос); insert … returning — строки, которые тест завёл сам
    let j = i - 1;
    while (isId(toks[j], "materialized", "not")) j--;
    if (!isId(toks[j], "as") || !isId(first, "select", "with", "values", "insert")) continue;
    j--;
    if (toks[j]?.t === "close") j = (toks[j].pair ?? 0) - 1;
    const name = toks[j];
    if (name?.t === "id" && (isId(toks[j - 1], "with", "recursive") || comma(toks[j - 1]))) { if (isId(first, "insert")) env.given.add(name.v); else env.ctes.set(name.v, [i + 1, k.pair]); }
  }
}
/** Псевдоним источника: [with ordinality] [as] имя [(столбцы)]. */
function aliasAt(toks, i, to) {
  if (isId(toks[i], "with")) i += 2;
  if (isId(toks[i], "as")) i++;
  const k = toks[i];
  if (i >= to || k?.t !== "id" || JOIN.has(k.v) || TAIL.has(k.v) || SET.has(k.v) || isId(k, "on", "using", "where", "tablesample")) return { names: [], i };
  const names = [k.v];
  i++;
  if (i < to && isOpen(toks[i])) { for (let j = i + 1; j < toks[i].pair; j++) if (toks[j].t === "id") names.push(toks[j].v); i = toks[i].pair + 1; }
  return { names, i };
}

const startsQuery = (toks, i) => isId(toks[i], "select") && !(isId(toks[i - 1], "all", "distinct") && SET.has(toks[i - 2]?.v)) && !SET.has(toks[i - 1]?.v);
/** Главный select отрезка: перед ним может стоять with. */
const mainSelect = (toks, from, to) => findAt(toks, from, to, (k) => isId(k, "select"));

/** Запрос, который начат словом select в токене i. Берёт таблицу целиком — { tables, filtered, inFrom }, иначе null.
 *  list — нужен любой список строк, а не только счёт; strict — ссылка на внешний запрос своим отбором не считается. */
function readQuery(toks, env, i, to, { list = false, strict = false, seen = [], counted = null } = {}) {
  const up = toks[i].up;
  const end = up >= 0 ? Math.min(to, toks[up].pair) : to;
  const inArray = up > 0 && isOpen(toks[up]) && isId(toks[up - 1], "array");
  const whole = { tables: [], filtered: false, inFrom: [], end };
  for (const [a, b] of split(toks, i, end, (k) => k.t === "id" && SET.has(k.v))) {
    const part = readBranch(toks, env, a, b, { list: !counted && (list || inArray), strict, seen, counted });
    if (part?.snapshot) return null; // except со снимком — чем отличается от прежнего
    if (!part) continue;
    whole.tables.push(...part.tables);
    whole.filtered ||= part.filtered;
    whole.inFrom.push(part.inFrom);
  }
  return whole.tables.length ? whole : null;
}
function readBranch(toks, env, a, b, opts) {
  const notDistinct = (i) => !(isId(toks[i - 1], "distinct") && isId(toks[i - 2], "is", "not")); // «is distinct from» — не источник
  const from = findAt(toks, a, b, (k, i) => isId(k, "from") && notDistinct(i));
  if (from < 0) return null;
  let tail = findAt(toks, from + 1, b, (k) => k.t === "id" && TAIL.has(k.v));
  if (tail < 0) tail = b;
  const where = findAt(toks, from + 1, tail, (k) => isId(k, "where"));
  const aggregates = opts.list ? [] : opts.counted ? opts.counted.filter((i) => a < i && i < from) : aggregatesIn(toks, a, from);
  if (!opts.list && !aggregates.length) return null;

  const src = sources(toks, env, from + 1, where < 0 ? tail : where, opts);
  if (src.items.some((s) => s.snapshot)) return { snapshot: true }; // соединение со снимком — сравнение до и после
  const conds = [...src.on, ...(where < 0 ? [] : [[where + 1, tail]])];
  const ctx = context(toks, env, src.items, opts);
  if (conds.some(([x, y]) => own(toks, x, y, ctx))) return null;
  // left join не сужает левую таблицу, но свой отбор в on сужает присоединённую
  const real = src.items.filter((s) => s.tables.length && !(s.on && own(toks, ...s.on, ctx)));
  if (!real.length) return null;
  const filters = aggregates.map((at) => filterOf(toks, at));
  if (filters.length && filters.every((f) => f && own(toks, ...f, ctx))) return null;
  return { tables: real.flatMap((s) => s.tables), filtered: conds.length > 0 || filters.some(Boolean) || real.some((s) => s.filtered), inFrom: [from, where < 0 ? tail : where] };
}
/** Счётчики самого запроса, без вложенных в него select. */
function aggregatesIn(toks, from, to) {
  const out = [];
  for (let i = from; i < to; i++) {
    if (isOpen(toks[i]) && isId(toks[i + 1], "select", "with")) i = toks[i].pair;
    else if (toks[i].t === "id" && AGGREGATE.has(toks[i].v) && isOpen(toks[i + 1]) && !isOp(toks[toks[i + 1].pair + 1], ">", ">=")) out.push(i); // «count(*) > 0» чужая строка не ломает
  }
  return out;
}
/** Отбор счётчика: count(*) filter (where …). */
function filterOf(toks, at) {
  const f = toks[at + 1].pair + 1;
  return isId(toks[f], "filter") && isOpen(toks[f + 1]) ? [f + 3, toks[f + 1].pair] : null;
}
/** Источники после from: таблицы, подзапросы, перечни; on — условия соединений. */
function sources(toks, env, from, to, opts) {
  const items = [], on = [];
  const isJoin = (k, i) => comma(k) || (k.t === "id" && JOIN.has(k.v) && !(isId(k, "left", "right") && isOpen(toks[i + 1])));
  let i = from;
  while (i < to) {
    let optional = false;
    while (i < to && isJoin(toks[i], i)) optional = isId(toks[i++], "left", "right", "full") || (optional && !comma(toks[i - 1]));
    if (i >= to) break;
    const at = i, k = toks[at], item = { tables: [], names: [], given: false, snapshot: false, filtered: false };
    i = next(toks, i);
    if (isOpen(k)) derived(toks, env, item, at, opts);
    else if (isOpen(toks[i]) && k.t === "id") { item.given = GIVEN_CALL.has(k.v); i = next(toks, i); }
    else if (k.t === "id" || k.t === "var") {
      const cte = env.ctes.get(k.v);
      item.names.push(k.v, k.v.split(".").at(-1));
      if (cte && !opts.seen.includes(k.v) && opts.seen.length < 10) derived(toks, env, item, cte[0] - 1, { ...opts, seen: [...opts.seen, k.v] });
      else if (env.given.has(k.v)) item.given = true;
      else if (env.created.has(k.v) || env.created.has(k.v.split(".").at(-1)) || TEST_SCHEMA.test(k.v)) item.snapshot = true;
      else if (!opts.seen.includes(k.v)) item.tables.push(k); // рекурсивный with сам себе не таблица
    }
    const alias = aliasAt(toks, i, to);
    item.names.push(...alias.names);
    i = alias.i;
    let end = findAt(toks, i, to, isJoin);
    if (end < 0) end = to;
    const cond = findAt(toks, i, end, (x) => isId(x, "on"));
    if (cond >= 0) { if (optional) item.on = [cond + 1, end]; else on.push([cond + 1, end]); }
    // from ${что} = :'id' — отбор внутри подстановки
    if (k.t === "var" && findAt(toks, i, end, (x) => isOp(x, "=")) === i) item.tables = [];
    items.push(item);
    i = end;
  }
  return { items, on };
}
/** Источник в скобках: подзапрос, перечень values или соединение. */
function derived(toks, env, item, open, opts) {
  const a = open + 1, b = toks[open].pair;
  if (isId(toks[a], "values")) { item.given = true; return; }
  if (!isId(toks[a], "select", "with")) {
    const inner = sources(toks, env, a, b, opts);
    item.tables.push(...inner.items.flatMap((s) => s.tables));
    item.names.push(...inner.items.flatMap((s) => s.names));
    item.snapshot = inner.items.some((s) => s.snapshot);
    return;
  }
  const at = mainSelect(toks, a, b);
  const q = at < 0 ? null : readQuery(toks, env, at, b, { ...opts, list: true, counted: null });
  if (q) { item.tables.push(...q.tables); item.filtered = q.filtered; } else item.given = true;
}
/** По чему судить об отборе: псевдонимы запроса и столбцы, которые в этой таблице — имя строки. */
function context(toks, env, items, { strict, seen }) {
  const aliases = new Map(items.flatMap((s) => s.names.map((n) => [n, s.given])));
  const tables = items.flatMap((s) => s.tables.map((k) => k.v));
  const catalog = tables.some((t) => /^(?:pg_catalog\.)?pg_|^information_schema\./.test(t));
  const one = tables.length === 1 ? tables[0].split(".").at(-1) : "";
  // имя таблицы своё для pg_class, но не для её столбцов, триггеров и политик
  const ofOwner = (col) => CATALOG_TRAIT.test(col) || (col === "relname" && tables.some((t) => /pg_(?:attribute|trigger|policy|constraint|index|rewrite)/.test(t)));
  /** Столбец — имя строки: kind в approval_kinds, proname в pg_proc, table_name в information_schema.tables. */
  const isKey = (col) => (catalog
    ? (/name$/.test(col) && !ofOwner(col)) || (/^(?:tables|views|pg_tables|pg_views)$/.test(one) ? /^(?:table_?name|viewname)$/.test(col) : one === "pg_namespace" && col === "nspname")
    : [`${col}s`, `${col}es`].some((many) => one === many || one.endsWith(`_${many}`)));
  const isTrait = (col) => catalog && ofOwner(col);
  return { env, aliases, isKey, isTrait, strict, seen };
}

/** Отбор [from, to) — по своему объекту: равенство или перечень по номеру, ключу, имени. */
function own(toks, from, to, ctx) {
  [from, to] = bare(toks, from, to);
  if (from >= to) return false;
  const ors = split(toks, from, to, (k) => isId(k, "or"));
  if (ors.length > 1) return ors.every(([a, b]) => own(toks, a, b, ctx));
  const ands = split(toks, from, to, (k) => isId(k, "and"));
  if (ands.length > 1) return ands.some(([a, b]) => own(toks, a, b, ctx));
  if (isId(toks[from], "not")) return false;
  if (toks.slice(from, to).some((k) => isId(k, "pg_backend_pid")) && !toks.slice(from, to).some((k) => isOp(k, "<>", "!="))) return true; // свой сеанс базы
  if (isId(toks[from], "exists")) return !wholeInside(toks, from + 1, to, ctx);

  const at = findAt(toks, from, to, (k) => k.t === "op" || isId(k, "in", "is", "like", "ilike", "similar", "between", "not"));
  if (at < 0) return false;
  let right = at + 1;
  if (isId(toks[at], "is")) { // a is not distinct from b
    if (!(isId(toks[at + 1], "not") && isId(toks[at + 2], "distinct"))) return false;
    right = at + 4;
  } else if (isOp(toks[at], ">")) { // id > отметка: строки, которые появились после неё, — это «до и после»
    const mark = /^id$/.test(column(toks, from, at, ctx) ?? "") ? readyValue(toks, right, to, ctx) : null;
    return mark !== null && mark.word === undefined && findAt(toks, right, to, (k) => k.t === "num") < 0;
  } else if (!isOp(toks[at], "=") && !isId(toks[at], "in")) {
    // data->>'order_id' = '…': стрелка — часть столбца
    if (!isOp(toks[at], "->", "->>")) return false;
    const eq = findAt(toks, at, to, (k) => isOp(k, "=") || isId(k, "in"));
    return eq > 0 && ownPair(toks, [from, eq], [eq + 1, to], ctx);
  }
  if (right >= to) { const col = column(toks, from, at, ctx); return col !== null && !ctx.isTrait(col) && ownColumn(col, {}); } // 'where id = ' || …: значение за концом строки
  if (isId(toks[right], "any", "some") && isOpen(toks[right + 1])) right++;
  return ownPair(toks, [from, at], [right, to], ctx);
}
/** Одна сторона — столбцы строки, другая — готовые значения. */
function ownPair(toks, left, right, ctx) {
  const [a, b] = [bare(toks, ...left), bare(toks, ...right)];
  return [[a, b], [b, a]].some(([cols, vals]) => {
    const names = split(toks, ...cols, comma).map(([x, y]) => column(toks, x, y, ctx));
    if (names.some((n) => n === null)) return false;
    const value = readyValue(toks, ...vals, ctx);
    return value !== null && names.some((n) => ctx.isKey(n) || (!ctx.isTrait(n) && ownColumn(n, names.length > 1 ? { byId: value.byId } : value)));
  });
}
/** Имя столбца, если отрезок — столбец строки (в том числе lower(x) и data->>'ключ'). */
function column(toks, from, to, ctx) {
  [from, to] = bare(toks, from, to);
  const k = toks[from];
  if (from >= to || k.t !== "id" || NOT_COLUMN.has(k.v)) return null;
  if (to - from === 1) return isGiven(k.v, ctx) ? null : k.v.split(".").at(-1);
  if (FOLD.has(k.v) && isOpen(toks[from + 1]) && toks[from + 1].pair === to - 1) return column(toks, ...split(toks, from + 2, to - 1, comma)[0], ctx);
  if (isOp(toks[from + 1], "->", "->>") && toks[to - 1].t === "str") return toks[to - 1].v.trim();
  return null;
}
/** Имя принадлежит тесту: переменная, столбец перечня в запросе или строка внешнего запроса. */
function isGiven(name, ctx) {
  const [head, ...rest] = name.split(".");
  if (rest.length && ctx.aliases.has(head)) return ctx.aliases.get(head);
  return ctx.env.given.has(head) || ctx.env.vars.has(head) || (rest.length > 0 && !ctx.strict);
}
/** Готовое значение, данное тестом: { word, byId } — см. ownColumn; иначе null. */
function readyValue(toks, from, to, ctx) {
  let value = null;
  const given = (name) => { value = { ...value, byId: value?.byId || namesRow(name), word: undefined }; };
  for (let i = from; i < to; i++) {
    const k = toks[i];
    if (isId(k, "select")) {
      if (readQuery(toks, ctx.env, i, to, { list: true, strict: true, seen: ctx.seen })) return null;
      given("id");
      i = toks[k.up]?.pair ?? to;
    } else if (k.t === "id") {
      if (MOMENT.has(k.v)) return null;
      if (isId(k, "array", "row") || toks[i + 1]?.t === "str") continue;
      if (isOpen(toks[i + 1]) || isOpen(toks[i + 1], "[")) { given(k.v); continue; }
      if (!isGiven(k.v, ctx)) return null;
      given(k.v);
    } else if (k.t === "var") given(k.v);
    else if (k.t === "str") value = { byId: value?.byId || ROW.test(k.v), word: value && value.word === undefined ? undefined : `${value?.word ?? ""} ${k.v}` };
    else if (k.t === "num") value ??= {};
  }
  return value;
}
/** В exists (…) отбор свой, только когда подзапрос сам отобран по своему, а не соединён со строкой снаружи. */
function wholeInside(toks, from, to, ctx) {
  const at = isOpen(toks[from]) ? mainSelect(toks, from + 1, toks[from].pair) : -1;
  return at < 0 || readQuery(toks, ctx.env, at, to, { list: true, strict: true, seen: ctx.seen }) !== null;
}

// ───────────────────────── SQL: сверки ─────────────────────────
const ROWS_CHECK = /^(?:results_eq|set_eq|bag_eq|is_empty)$/; // сами исполняют запрос, данный строкой, от имени того, кто вошёл
const EITHER_ORDER = /^(?:is|eq|same|equals?|assert_equals?|results_eq|set_eq|bag_eq)$/;
// Не сверка с готовым числом: чужая строка её не ломает или это обычная функция базы.
const NOT_CHECK = /^(?:isnt|isnt_empty|throws_\w+|lives_ok|performs_\w+|matches|imatches|doesnt_\w+|alike|ialike|unalike|set_config|set_has|bag_has|set_hasnt|bag_hasnt|coalesce|nullif|greatest|least|concat|concat_ws|format|round|lpad|rpad|left|right|setval|to_char|jsonb?_build_\w+|string_agg|array_agg|jsonb?_agg)$/;
const ALL_SEEING = /^(?:postgres|none|service_role|supabase_\w+)$/i;
const last = (name) => name.split(".").at(-1);
const looksSql = (text) => /\bselect\b/i.test(text);

/** Запросы целиком в отрезке: прямо, за именем (with, переменная) и в строке, которую исполнит помощник. */
function hitsIn(toks, env, from, to, { rows = false } = {}) {
  const out = [], skip = [];
  // счёт прямо в проверке, таблица снаружи: select is(count(*), 3) from …
  const counted = env.outer ? aggregatesIn(toks, from, to) : [];
  const outer = counted.length ? readQuery(toks, env, ...env.outer, { counted }) : null;
  if (outer) out.push({ a: toks[env.outer[0]].a, b: toks[outer.end - 1].b, tables: outer.tables, filtered: outer.filtered, person: env.person, people: [] });
  for (let i = from; i < to; i++) {
    const k = toks[i];
    if (k.t === "str" && looksSql(k.v)) out.push(...hitsInString(toks, env, i, from, rows));
    if (k.t !== "id") continue;
    if (startsQuery(toks, i)) {
      const q = skip.some(([a, b]) => a < i && i < b) ? null : readQuery(toks, env, i, to);
      if (!q) continue;
      skip.push(...q.inFrom);
      out.push({ a: k.a, b: toks[q.end - 1].b, tables: q.tables, filtered: q.filtered, person: env.person, people: [] });
    } else if (!isOpen(toks[i + 1])) {
      const head = k.v.split(".")[0], cte = env.ctes.get(head) ?? env.columns.get(last(k.v));
      if (cte && !(cte[0] <= i && i < cte[1])) out.push(...hitsIn(toks, { ...env, ctes: new Map(), columns: new Map(), outer: null }, ...cte));
      out.push(...(env.vars.get(head)?.hits ?? []));
    }
  }
  return out;
}
/** SQL строкой: asks(array['nobody'], 'select …') исполняется от имени названных людей, results_eq('select …') — от имени вошедшего. */
function hitsInString(toks, env, i, from, rows) {
  const { toks: inner } = lexSql(toks[i].v, toks[i].at);
  const nested = sqlEnv(env.created, true);
  enter(inner, nested, 0, inner.length);
  const call = toks[i].up;
  const people = [];
  if (rows) nested.person = env.person;
  else for (let j = Math.max(call, from); j < toks[call]?.pair; j++) if (toks[j].t === "str" && /^[\w.-]+$/.test(toks[j].v)) people.push(toks[j].v);
  if (people.some((p) => ALL_SEEING.test(p))) nested.person = false;
  const top = rows ? mainSelect(inner, 0, inner.length) : -1;
  const q = top < 0 ? null : readQuery(inner, nested, top, inner.length, { list: true });
  if (q) return [{ a: inner[top].a, b: inner[q.end - 1].b, tables: q.tables, filtered: q.filtered, person: nested.person, people }];
  return hitsIn(inner, nested, 0, inner.length).map((h) => ({ ...h, people }));
}

/** Ожидание сохранено раньше или взято второй выборкой: временная таблица, переменная, другой запрос. */
function isSaved(toks, env, from, to, columnsSaved = false) {
  for (let i = from; i < to; i++) {
    const k = toks[i];
    if (k.t === "var" && !k.v.startsWith(HOLE)) return true;
    if (k.t === "str" && /^\s*\(?\s*(?:select|with)\b/i.test(k.v)) {
      const { toks: inner } = lexSql(k.v);
      if (isSaved(inner, sqlEnv(env.created), 0, inner.length)) return true;
    }
    if (k.t !== "id") continue;
    if (isId(k, "from", "join") && !isId(toks[i - 1], "distinct") && toks[i + 1]?.t === "id" && !isOpen(toks[i + 2])) return true;
    if (isOpen(toks[i + 1])) { if (last(k.v) === "current_setting") return true; continue; }
    if (env.vars.get(k.v.split(".")[0])?.measured) return true;
    if (columnsSaved && !NOT_COLUMN.has(k.v) && !isId(toks[i - 1], "as")) return true;
  }
  return false;
}
/** Ожидание — «пусто» у названных людей. */
function isEmpty(toks, from, to, people) {
  const strings = [];
  let labels = false;
  for (let i = from; i < to; i++) if (toks[i].t === "str") { strings.push(toks[i].v); labels ||= labelled(toks[i].v); }
  if (labels) return emptyAnswers(strings, people);
  for (let i = from; i < to; i++) {
    const k = toks[i];
    if ((k.t === "num" && Number(k.v) !== 0) || k.t === "var" || (k.t === "id" && !isId(k, "array", "row", "null", "false"))) return false;
  }
  return strings.every(emptyText);
}

/** Сверка «получили — ждали»: want === null — ждут пусто (is_empty). */
function check(toks, env, got, want, report, { rows = false, columnsSaved = false } = {}) {
  const hits = hitsIn(toks, env, ...got, { rows });
  if (!hits.length || (want && isSaved(toks, env, ...want, columnsSaved))) return;
  for (const h of hits) {
    if (h.person && (!want || isEmpty(toks, ...want, h.people))) continue; // ноль постороннего
    report({ ...h, spans: [[h.a, h.b], ...(want && want[1] > want[0] ? [[toks[want[0]].a, toks[want[1] - 1].b]] : [])] });
  }
}
/** Сравнения внутри условия: (select count(*) …) = 3 and …; failing — условие отказа (if … then raise). */
function comparisons(toks, env, from, to, report, failing = false) {
  [from, to] = bare(toks, from, to);
  if (isId(toks[from], "select")) { // (select count(*) = 3 from …): сравнение внутри списка, запрос — весь отрезок
    const eq = findAt(toks, from, to, (k) => isOp(k, "=", "<>", "!=") || isId(k, "from"));
    if (isOp(toks[eq], "=", "<>", "!=")) check(toks, env, [from, to], [eq + 1, findAt(toks, eq, to, (k) => comma(k) || isId(k, "from"))], report);
    return;
  }
  for (const sep of ["or", "and"]) {
    const parts = split(toks, from, to, (k) => isId(k, sep));
    if (parts.length > 1) { for (const [a, b] of parts) comparisons(toks, env, a, b, report, failing); return; }
  }
  if (isId(toks[from], "not")) { comparisons(toks, env, from + 1, to, report, !failing); return; }
  const at = findAt(toks, from, to, (k, i) => isOp(k, "=", "<>", "!=") || (isId(k, "is") && isId(toks[i + 1], "distinct", "not") && !isId(toks[i + 2], "null")));
  if (at < 0) return;
  const right = isId(toks[at], "is") ? findAt(toks, at, to, (k) => isId(k, "from")) + 1 : at + 1;
  if (right <= at) return;
  const same = isOp(toks[at], "=") || isId(toks[at + 1], "not");
  for (const [got, want] of [[[from, at], [right, to]], [[right, to], [from, at]]]) {
    if (failing && same && isEmpty(toks, ...want, [])) continue; // if n = 0 then raise — «хоть одна есть», чужая строка не мешает
    if (!hitsIn(toks, env, ...want).length) check(toks, env, got, want, report);
  }
}
/** Вызов проверки: is(получили, ждали, что), ok(a = b, что), свой помощник. */
function callCheck(toks, env, at, report, columnsSaved) {
  const name = last(toks[at].v), args = split(toks, at + 2, toks[at + 1].pair, comma);
  if (NOT_CHECK.test(name)) return;
  if (name === "ok") { comparisons(toks, env, ...args[0], report); return; }
  const rows = ROWS_CHECK.test(name);
  if (name === "is_empty") { check(toks, env, args[0], null, report, { rows }); return; }
  if (name === "cmp_ok") {
    if (args.length > 2 && toks[args[1][0]]?.v.trim() === "=") check(toks, env, args[0], args[2], report);
    return;
  }
  if (args.length < 2) return;
  const [got, want] = args;
  if (want[1] - want[0] === 1 && isId(toks[want[0]], "true")) comparisons(toks, env, ...got, report); // is(a = b, true)
  else if (!EITHER_ORDER.test(name) || !hitsIn(toks, env, ...want, { rows }).length) check(toks, env, got, want, report, { rows, columnsSaved });
  else if (!hitsIn(toks, env, ...got, { rows }).length) check(toks, env, want, got, report, { rows });
}

/** Кто исполняет следующие запросы: login_as('…'), set role, set_config('role', …). */
function personAfter(toks, from, to, env) {
  const role = (k) => k?.t === "str" ? k.v.trim() : k?.t === "id" ? k.v : "none"; // имя не названо — считаем, что видно всё
  for (let i = from; i < to; i++) {
    const k = toks[i];
    if (k.t !== "id") continue;
    if (last(k.v) === "login_as" && isOpen(toks[i + 1])) env.person = !ALL_SEEING.test(toks[i + 2]?.t === "str" ? role(toks[i + 2]) : "none");
    else if (k.v === "set_config" && toks[i + 2]?.v === "role") env.person = !ALL_SEEING.test(role(toks[i + 4]));
    else if (i === from || isId(toks[i - 1], "begin", "then", "loop")) {
      const r = isId(toks[i + 1], "local", "session") ? i + 2 : i + 1;
      if (k.v === "set" && isId(toks[r], "role")) env.person = !ALL_SEEING.test(role(toks[r + 1]));
      else if (k.v === "savepoint") env.savepoints = { ...env.savepoints, [toks[i + 1]?.v]: env.person };
      else if (k.v === "rollback" && isId(toks[i + 1], "to")) env.person = env.savepoints?.[toks[to - 1].v] ?? false;
      else if (["reset", "rollback", "commit"].includes(k.v) || (k.v === "end" && to - from === 1)) env.person = false;
    }
  }
}

/** Файл SQL: все проверки по порядку. */
function sqlChecks(toks, env, report) {
  for (const [from, to] of split(toks, 0, toks.length, (k) => isOp(k, ";"))) {
    if (from >= to) continue;
    enter(toks, env, from, to);
    if (isId(toks[from], "do")) {
      const body = toks.slice(from, to).find((k) => k.t === "str");
      if (body) blockChecks(body, env, report);
      continue;
    }
    if (isId(toks[from], "select", "with", "values")) selectChecks(toks, env, mainSelect(toks, from, to), to, report);
    personAfter(toks, from, to, env);
  }
}
/** select is(…), ok(…) from …; select * from is(…); select (…) = 3. */
function selectChecks(toks, env, start, end, report) {
  if (start >= 0) for (const [a, b] of split(toks, start, end, (k) => k.t === "id" && SET.has(k.v))) branchChecks(toks, env, isId(toks[a], "all", "distinct") ? a + 1 : a, b, report);
}
function branchChecks(toks, env, from, to, report) {
  env.outer = [from, to];
  const src = findAt(toks, from, to, (k) => isId(k, "from"));
  const columnsSaved = src > 0 && sources(toks, env, src + 1, to, { seen: [] }).items.some((s) => s.snapshot || s.tables.length);
  for (let i = from; i < to; i = next(toks, i)) {
    const starts = i === from || comma(toks[i]) || isId(toks[i], "from");
    if (!starts) continue;
    const at = i + 1;
    if (toks[at]?.t === "id" && isOpen(toks[at + 1])) callCheck(toks, env, at, report, columnsSaved);
    else if (isOpen(toks[at]) && (src < 0 || i < src)) comparisons(toks, env, at, nextComma(toks, at, src < 0 ? to : src), report);
  }
  env.outer = null;
}
const nextComma = (toks, from, to) => { const i = findAt(toks, from, to, comma); return i < 0 ? to : i; };

/** Тело do: assert, if … then, perform is(…), счёт в переменную со сверкой ниже. */
function blockChecks(body, outer, report) {
  const { toks, broken } = lexSql(body.v, body.at);
  outer.broken ||= broken;
  const env = sqlEnv(outer.created, outer.person);
  let declaring = false;
  for (const [start, to] of split(toks, 0, toks.length, (k) => isOp(k, ";"))) {
    enter(toks, env, start, to);
    for (let i = start; i < to; i = next(toks, i)) {
      const k = toks[i];
      if (isId(k, "declare")) declaring = true;
      if (isId(k, "begin")) declaring = false;
      if (isId(k, "for") && toks[i + 1]?.t === "id") {
        env.vars.set(toks[i + 1].v, { hits: [], measured: false });
        const loop = findAt(toks, i, to, (x) => isId(x, "loop"));
        if (loop > 0) { i = loop; continue; }
      }
      if (isId(k, "if", "elsif", "elseif")) {
        const then = findAt(toks, i, to, (x) => isId(x, "then"));
        if (then > 0) { comparisons(toks, env, i + 1, then, report, true); i = then; }
      } else if (isId(k, "assert")) { comparisons(toks, env, i + 1, nextComma(toks, i + 1, to), report); break; }
      else if (isId(k, "perform") && isOpen(toks[i + 2])) { selectChecks(toks, env, i, to, report); break; }
      else if (isId(k, "select")) { into(toks, env, i, to); break; }
      else if (isOp(k, ":=") || (declaring && (isOp(k, "=") || isId(k, "default")))) {
        const name = declaring ? toks[findAt(toks, start, i, (x) => x.t === "id" && x.v !== "declare")] : toks[i - 1];
        if (name?.t === "id") assign(toks, env, name.v, i + 1, to);
        break;
      }
    }
    const declared = declaring ? toks[findAt(toks, start, to, (x) => x.t === "id" && x.v !== "declare")] : null;
    if (declared && !env.vars.has(declared.v)) env.vars.set(declared.v, { hits: [], measured: false });
    personAfter(toks, start, to, env);
  }
}
/** Значение переменной: что в нём посчитано; measured — взято из базы, а не написано готовым. */
function assign(toks, env, name, from, to) {
  const measured = findAt(toks, from, to, (k) => k.t === "id") >= 0 || toks.slice(from, to).some((k) => isId(k, "select"));
  env.outer = [from - 1, to]; // n := count(*) from …
  env.vars.set(name.split(".")[0], { hits: hitsIn(toks, env, from, to), measured: measured && !isId(toks[from], "array") });
  env.outer = null;
}
/** select … into a, b from …. */
function into(toks, env, from, to) {
  let i = findAt(toks, from, to, (k) => isId(k, "into"));
  if (i < 0) return;
  if (isId(toks[i + 1], "strict")) i++;
  const names = [];
  do { if (toks[i + 1]?.t === "id") names.push(toks[i + 1].v.split(".")[0]); i += 2; } while (i < to && comma(toks[i]));
  for (const name of names) env.vars.delete(name); // прежнее значение больше ни при чём
  const hits = hitsIn(toks, env, from, to);
  for (const name of names) env.vars.set(name, { hits, measured: true });
}

// ───────────────────────── TypeScript: токены ─────────────────────────
const TS = {
  space: /\s+/y,
  line: /\/\/[^\n]*/y,
  name: /[\p{L}_$#][\p{L}\p{N}_$]*/uy,
  num: /\d[\w.]*/y,
  quote: /"(?:[^"\\\n]|\\[\s\S])*"|'(?:[^'\\\n]|\\[\s\S])*'/y,
  regex: /\/(?![*/])(?:[^\\/[\n]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[a-z]*/y,
  op: /\.\.\.|===|!==|=>|\?\?=?|\?\.(?!\d)|&&=?|\|\|=?|[=!<>]=|\+\+|--|[-+*/%&|^]=|[^\s\w]/y,
};
const BEFORE_REGEX = new Set(["return", "typeof", "case", "in", "of", "do", "else", "void", "delete", "await", "yield"]);
const escapes = (text) => text.replace(/\\[\s\S]/g, (x) => (x[1] === "n" ? " \n" : x[1] === "'" || x[1] === '"' || x[1] === "`" ? ` ${x[1]}` : "  "));

/** Токены без типа вызова: pages<Row>(…) — то же, что pages(…). */
function untyped(toks) {
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    if (toks[i].v === "<" && toks[i - 1]?.t === "id") {
      let j = i + 1, depth = 1;
      while (depth && toks[j] && j < i + 40 && !isOp(toks[j], ";", "&&", "||")) { if (toks[j].v === "<") depth++; else if (toks[j].v === ">") depth--; j++; }
      if (!depth && isOpen(toks[j])) i = j;
    }
    out.push(toks[i]);
  }
  return out;
}
/** Токены TypeScript. Шаблон `…${x}…` — скобка «`» с вложенными «${»: код в подстановках виден так же, как снаружи. */
function lexTs(s) {
  const toks = [], open = [];
  let i = 0, m, line = false;
  const eat = (re) => { re.lastIndex = i; m = re.exec(s)?.[0]; return m !== undefined; };
  const push = (t, v, len, more) => { toks.push({ t, v, a: i, b: i + len, line, ...more }); i += len; line = false; };
  while (i < s.length) {
    if (open.at(-1) === "`") { // текст шаблона до «${» или конца
      if (s[i] === "\\") i += 2;
      else if (s.startsWith("${", i)) { open.push("${"); push("open", "${", 2); }
      else if (s[i] === "`") { open.pop(); push("close", "`", 1); }
      else i++;
      continue;
    }
    if (eat(TS.space)) { line ||= m.includes("\n"); i += m.length; }
    else if (eat(TS.line)) i += m.length;
    else if (s.startsWith("/*", i)) { const end = s.indexOf("*/", i + 2); i = end < 0 ? s.length : end + 2; }
    else if (s[i] === "`") { open.push("`"); push("open", "`", 1); }
    else if ("([{".includes(s[i])) { open.push(s[i]); push("open", s[i], 1); }
    else if (")]}".includes(s[i])) { open.pop(); push("close", s[i], 1); }
    else if (eat(TS.quote)) push("str", escapes(m.slice(1, -1)), m.length);
    else if (eat(TS.name)) push("id", m, m.length);
    else if (eat(TS.num)) push("num", m, m.length);
    else if (s[i] === "/" && regexMayStart(toks.at(-1)) && eat(TS.regex)) push("re", m, m.length);
    else if (eat(TS.op)) push("op", m, m.length);
    else i++;
  }
  return { toks: link(untyped(toks)), broken: open.includes("`") };
}
const regexMayStart = (k) => !k || k.t === "op" || k.t === "open" || (k.t === "close" && k.v === "}") || (k.t === "id" && BEFORE_REGEX.has(k.v));

/** Где кончается выражение: «;», «,», чужая скобка или новая строка, если она его закрывает. */
function exprEnd(toks, from, to = toks.length) {
  for (let i = from; i < to; i = next(toks, i)) {
    const k = toks[i], p = toks[i - 1];
    if (k.t === "close" || isOp(k, ";", ",")) return i;
    const ended = p && i > from && (p.t !== "op" || p.v === "!") && p.t !== "open" && !(p.t === "id" && BEFORE_REGEX.has(p.v));
    if (k.line && ended && k.t !== "op" && !(k.t === "open" && k.v !== "{") && !isId(k, "as", "in", "instanceof", "satisfies")) return i;
  }
  return to;
}

/** Где кончается тип после «:»: Record<string, string>[] = … — запятая внутри <…> не разделяет. */
function typeEnd(toks, from) {
  let depth = 0;
  for (let i = from; i < toks.length; i = next(toks, i)) {
    const k = toks[i];
    if (isOp(k, "<")) depth++;
    else if (isOp(k, ">")) depth--;
    else if (k.t === "close" || isOp(k, "=", ";") || (depth <= 0 && comma(k)) || (k.line && i > from && depth <= 0 && k.t !== "op" && !isOp(toks[i - 1], "|", "&", "=>"))) return i;
  }
  return toks.length;
}

// ───────────────────────── TypeScript: имена и откуда их значения ─────────────────────────
/** Имена файла: где объявлено, где видно, из чего получено. */
function tsNames(toks) {
  const decls = [], byName = new Map();
  const add = (names, kind, scope, init) => {
    const d = { kind, scope, inits: init ? [init] : [] };
    decls.push(d);
    for (const n of names) if (!byName.get(n)?.push(d)) byName.set(n, [d]);
  };
  const resolve = (name, at) => (byName.get(name) ?? []).filter((d) => d.scope[0] <= at && at < d.scope[1]).reduce((best, d) => (!best || d.scope[0] >= best.scope[0] ? d : best), null);
  const block = (i) => { let u = toks[i].up; while (u >= 0 && toks[u].v !== "{") u = toks[u].up; return u < 0 ? [0, toks.length] : [u, toks[u].pair]; };
  const file = [0, toks.length];

  toks.forEach((k, i) => {
    if (k.t === "op" && k.v === "=>") arrow(i);
    if (k.t !== "id" || isOp(toks[i - 1], ".", "?.")) return;
    if (k.v === "import" && !isOpen(toks[i + 1]) && !isOp(toks[i + 1], ".") && !isId(toks[i + 1], "type")) {
      const end = findAt(toks, i, toks.length, (x) => x.t === "str");
      const names = [];
      for (let j = i + 1; j < end; j++) if (toks[j].t === "id" && !isId(toks[j], "from", "as", "type") && !isId(toks[j - 1], "type") && !isId(toks[j + 1], "as")) names.push(toks[j].v);
      add(names, "module", file);
    } else if (isId(k, "const", "let", "var")) variables(i);
    else if (k.v === "function") {
      const named = toks[i + 1]?.t === "id", open = findAt(toks, i, toks.length, (x) => isOpen(x));
      if (open < 0) return;
      let b = toks[open].pair + 1;
      if (isOp(toks[b], ":")) b = isOpen(toks[b + 1], "{") ? toks[b + 1].pair + 1 : b + 1; // тип ответа
      const body = findAt(toks, b, toks.length, (x) => isOpen(x, "{") || isOp(x, ";"));
      if (body < 0 || !isOpen(toks[body], "{")) return;
      params(open + 1, toks[open].pair, [open, toks[body].pair]);
      if (named) add([toks[i + 1].v], "function", block(i), [body, toks[body].pair + 1]);
    }
  });
  // присваивания, push и add — ещё один источник значения того же имени
  toks.forEach((k, i) => {
    if (k.t !== "id" || isOp(toks[i - 1], ".", "?.")) return;
    const push = isOp(toks[i + 1], ".") && isId(toks[i + 2], "push", "add") && isOpen(toks[i + 3]);
    if (!push && !(isOp(toks[i + 1], "=", "+=") && !isId(toks[i - 1], "const", "let", "var"))) return;
    const d = resolve(k.v, i), from = push ? i + 4 : i + 2;
    if (d && d.kind !== "module") d.inits.push([from, push ? toks[i + 3].pair : exprEnd(toks, from)]);
  });

  function variables(i) {
    for (let at = i + 1; at < toks.length;) {
      const pattern = [at, next(toks, at)];
      const names = [];
      for (let j = pattern[0]; j < pattern[1]; j++) if (toks[j].t === "id") names.push(toks[j].v);
      let eq = pattern[1];
      if (isId(toks[eq], "of", "in")) { // for (const x of список) — одна строка списка, а не список
        const up = toks[i].up, body = up >= 0 ? toks[up].pair + 1 : toks.length;
        add(names, "each", [up, isOpen(toks[body], "{") ? toks[body].pair : exprEnd(toks, body)], [eq + 1, toks[up]?.pair ?? toks.length]);
        return;
      }
      if (isOp(toks[eq], ":")) eq = typeEnd(toks, eq + 1);
      const end = isOp(toks[eq], "=") ? exprEnd(toks, eq + 1) : eq;
      add(names, "value", block(i), isOp(toks[eq], "=") ? [eq + 1, end] : null);
      if (!comma(toks[end])) return;
      at = end + 1;
    }
  }
  function params(from, to, scope) {
    for (const [a, b] of split(toks, from, to, comma)) {
      const names = [], end = findAt(toks, a, b, (x) => isOp(x, ":", "="));
      for (let j = a; j < (end < 0 ? b : end); j++) if (toks[j].t === "id") names.push(toks[j].v);
      if (names.length) add(names, "param", scope);
    }
  }
  function arrow(i) {
    let p = i - 1;
    const body = i + 1, end = isOpen(toks[body], "{") ? toks[body].pair : exprEnd(toks, body);
    if (toks[p]?.t === "id" && !isOp(toks[p - 1], ":", ".", "|", "<")) { add([toks[p].v], "param", [p, end]); return; }
    // (a, b): Тип => … — назад до закрывающей скобки параметров
    for (let n = 0; n < 40 && p >= 0 && !(toks[p].t === "close" && toks[p].v === ")"); n++) p--;
    const open = toks[p]?.pair;
    if (open >= 0) params(open + 1, p, [open, end]);
  }

  /** Все имена, из которых получен отрезок. */
  const direct = new Map();
  const mentions = (from, to) => {
    const out = new Set();
    for (let i = from; i < to; i++) {
      const k = toks[i];
      if (k.t !== "id" || isOp(toks[i - 1], ".", "?.")) continue;
      if (isOp(toks[i + 1], ":") && (isOpen(toks[i - 1], "{") || comma(toks[i - 1]))) continue; // ключ объекта
      const d = resolve(k.v, i);
      if (d) out.add(d);
    }
    return out;
  };
  const reach = (from, to) => {
    const seen = mentions(from, to), queue = [...seen];
    while (queue.length) {
      const d = queue.pop();
      if (!direct.has(d)) direct.set(d, d.inits.flatMap(([a, b]) => [...mentions(a, b)]));
      for (const x of direct.get(d)) if (!seen.has(x)) { seen.add(x); queue.push(x); }
    }
    return seen;
  };
  return { decls, resolve, reach };
}

// ───────────────────────── TypeScript: сверки ─────────────────────────
const EQUAL = new Set(["toBe", "toEqual", "toStrictEqual", "toHaveLength", "toMatchObject"]);
const NOTHING = new Set(["toBeNull", "toBeUndefined", "toBeFalsy"]);
// Чужая строка такую сверку не ломает.
const LOOSE = new Set(["toBeGreaterThan", "toBeGreaterThanOrEqual", "toContain", "toContainEqual", "toBeTruthy", "toBeDefined"]);
const ASSERT_EQUAL = new Set(["equal", "strictEqual", "deepEqual", "deepStrictEqual"]);
const HELPER = new Set(["eq", "same", "equal", "equals", "assertEquals", "assertStrictEquals"]);
// Итог самой программы, а не того, что она посчитала.
const PROCESS = new Set(["stderr", "status", "code", "exitCode", "signal"]);

/** Сверки файла: { call, got, want, kind, sized }; sized — сверяют длину; kind: equal — с ожиданием, nothing — ждут пусто, loose — чужая строка не мешает, other — непонятно. */
function tsChecks(toks, names) {
  const out = [];
  const add = (call, got, want, kind, sized = false) => {
    const ofProcess = got[1] - got[0] > 1 && isOp(toks[got[1] - 2], ".") && PROCESS.has(toks[got[1] - 1].v);
    if (!ofProcess) out.push({ call, got, want, kind, sized });
  };
  /** expect(…)[.not|.resolves…].toBe(…) */
  const expected = (i, open) => {
    const got = split(toks, open + 1, toks[open].pair, comma)[0];
    let j = toks[open].pair + 1, not = false;
    while (isOp(toks[j], ".") && isId(toks[j + 1], "not", "resolves", "rejects")) { not ||= toks[j + 1].v === "not"; j += 2; }
    if (!isOp(toks[j], ".") || !isOpen(toks[j + 2])) return;
    const name = toks[j + 1].v, want = split(toks, j + 3, toks[j + 2].pair, comma)[0];
    const bool = want[1] - want[0] === 1 && isId(toks[want[0]], "true");
    if (not || LOOSE.has(name) || (isId(toks[want[0]], "expect") && isId(toks[want[0] + 2], "arrayContaining", "objectContaining"))) add(i, got, null, "loose");
    else if (EQUAL.has(name) && bool) condition(i, got);
    else if (EQUAL.has(name)) add(i, got, want, "equal", name === "toHaveLength");
    else add(i, got, null, NOTHING.has(name) ? "nothing" : "other");
  };
  /** assert(a === 3 && …) */
  const condition = (i, [from, to]) => {
    for (const [a, b] of split(toks, from, to, (k) => isOp(k, "&&"))) {
      const at = findAt(toks, a, b, (k) => isOp(k, "===", "=="));
      if (at < 0) { add(i, [a, b], null, "loose"); continue; }
      const sides = [[a, at], [at + 1, b]];
      if (["num", "str"].includes(toks[a]?.t)) sides.reverse();
      add(i, ...sides, "equal");
    }
  };
  /** Свой помощник: функция файла, которая сравнивает два значения и бросает ошибку. */
  const compares = (k, i) => {
    const d = names.resolve(k.v, i);
    return d && d.kind !== "module" && d.inits.some(([a, b]) => {
      const body = b - a < 120 ? toks.slice(a, b) : []; // помощник короткий, длинная функция — уже не он
      return body.some((x) => isId(x, "throw")) && body.some((x) => isOp(x, "!==", "!="));
    });
  };
  toks.forEach((k, i) => {
    if (k.t !== "id" || isOp(toks[i - 1], ".", "?.") || isId(toks[i - 1], "function")) return;
    const method = isOp(toks[i + 1], ".") ? toks[i + 2]?.v : "", open = method ? i + 3 : i + 1;
    if (!isOpen(toks[open])) return;
    if (k.v === "expect" && (!method || method === "soft" || method === "poll")) { expected(i, open); return; }
    const args = split(toks, open + 1, toks[open].pair, comma);
    if (args.length >= 2 && (k.v === "assert" ? ASSERT_EQUAL.has(method) : !method && (HELPER.has(k.v) || compares(k, i)))) add(i, args[0], args[1], "equal");
    else if (k.v === "assert" && method.startsWith("not")) add(i, args[0], null, "loose");
    else if ((k.v === "assert" && (!method || method === "ok")) || (!method && k.v === "ok")) condition(i, args[0]);
  });
  return out;
}
/** Ожидание в TypeScript — «пусто». */
function tsEmpty(toks, check, people) {
  if (check.kind === "nothing") return true;
  const part = toks.slice(...check.want);
  if (part.some((k) => (k.t === "num" && Number(k.v) !== 0) || (k.t === "id" && !isId(k, "null", "undefined", "false")) || isOpen(k, "`"))) return false;
  return emptyAnswers(part.filter((k) => k.t === "str").map((k) => k.v), people);
}

// ───────────────────────── TypeScript: SQL в строках ─────────────────────────
// Поле ответа, которое держит весь список.
const WHOLE = new Set(["rows", "data", "length", "rowCount", "stdout"]);
const isText = (k) => k?.t === "str" || isOpen(k, "`");
/** Куски SQL: строка, шаблон или их сложение «"…" + id + "…"» — одним текстом той же длины, что в файле. */
function sqlTexts(toks, src) {
  const out = [];
  for (let from = 0; from < toks.length; from++) {
    if (!isText(toks[from])) continue;
    const at = toks[from].a;
    let end = next(toks, from), text = textOf(toks, src, from);
    while (isOp(toks[end], "+")) {
      let part = end + 1; // следующая строка: сразу после «+» или после «+ выражение +»
      while (part < toks.length && !isText(toks[part]) && (["id", "num"].includes(toks[part].t) || isOp(toks[part], ".", "?.") || isOpen(toks[part]))) part = next(toks, part);
      const value = part > end + 1;
      if (value && isOp(toks[part], "+")) part++;
      if (!isText(toks[part])) break;
      text += (value ? HOLE : " ").repeat(toks[part].a - at - text.length) + textOf(toks, src, part);
      end = next(toks, part);
    }
    if (looksSql(text) && /\bfrom\b/i.test(text)) out.push({ from, at, text });
    if (toks[from].t === "str") from = end - 1; // в шаблон заходим: внутри ${…} бывают свои запросы
  }
  return out;
}
/** Текст строки вместе с местом кавычек; ${…} — заглушка той же длины. */
function textOf(toks, src, i) {
  if (toks[i].t === "str") return ` ${toks[i].v} `;
  const end = Math.min(toks[i].pair, toks.length);
  let text = " ", at = toks[i].b;
  for (let j = i + 1; j < end; j = next(toks, j)) {
    if (!isOpen(toks[j], "${")) continue;
    const close = toks[toks[j].pair]?.b ?? src.length;
    text += escapes(src.slice(at, toks[j].a)) + HOLE.repeat(close - toks[j].a);
    at = close;
  }
  const stop = toks[end]?.a ?? src.length;
  return `${text}${escapes(src.slice(at, stop))} `;
}
// Счётчик или свёртка без group by — одна строка ответа, а не список.
const ONE_ROW = /^(?:max|min|sum|avg|every|bool_\w+)$/;
/** Выборка строк без счётчика: select code from kinds — список, если сверяют с перечнем или длиной. */
function rowList(toks, env, from, to) {
  const at = mainSelect(toks, from, to), end = at < 0 ? -1 : findAt(toks, at, to, (k) => isId(k, "from"));
  if (end < 0 || (at > from && toks[at - 1].t === "id")) return []; // «revoke select … from» — не запрос
  const folded = toks.slice(at, end).some((k, i) => k.t === "id" && (AGGREGATE.has(k.v) || ONE_ROW.test(k.v)) && isOpen(toks[at + i + 1]));
  if ((folded && findAt(toks, end, to, (k) => isId(k, "group")) < 0) || findAt(toks, end, to, (k, i) => isId(k, "limit") && toks[i + 1]?.v === "1") >= 0) return [];
  const q = readQuery(toks, env, at, to, { list: true });
  return q ? [{ a: toks[at].a, b: toks[q.end - 1].b, tables: q.tables, filtered: q.filtered, person: env.person, people: [], rows: true }] : [];
}
/** Запросы из одного куска: в отличие от файла SQL, сверка может стоять в коде вокруг. */
function looseHits(sql, created, report) {
  const { toks } = lexSql(sql.text, sql.at), env = sqlEnv(created), out = [];
  for (const [from, to] of split(toks, 0, toks.length, (k) => isOp(k, ";"))) {
    if (from >= to) continue;
    enter(toks, env, from, to);
    if (isId(toks[from], "do")) {
      const body = toks.slice(from, to).find((k) => k.t === "str");
      if (body) blockChecks(body, env, report);
      continue;
    }
    if (!isId(toks[from], "insert", "update", "delete", "create", "drop", "alter", "grant", "revoke", "set", "reset", "truncate", "copy")) out.push(...hitsIn(toks, env, from, to), ...rowList(toks, env, from, to));
    personAfter(toks, from, to, env);
  }
  return out;
}

// ───────────────────────── TypeScript: списки из файла и модуля ─────────────────────────
const READ = new Set(["readFile", "readFileSync", "readTextFile", "readTextFileSync", "readdir", "readdirSync", "readDir", "readDirSync"]);
const TEMP = new Set(["mkdtemp", "mkdtempSync", "makeTempDir", "makeTempDirSync", "makeTempFile", "makeTempFileSync", "tmpdir", "outputPath"]);
const WRAP = new Set(["parse", "from", "keys", "values", "entries", "fromEntries", "String", "Number", "structuredClone", "Set", "Map", "all"]);
const LIST = new Set(["map", "filter", "flatMap", "flat", "sort", "toSorted", "reverse", "toReversed", "slice", "split", "concat", "keys", "values", "entries", "length", "size", "matchAll", "join"]);
const ONE = new Set(["find", "findLast", "findIndex", "at", "pop", "shift", "get", "some", "every", "includes", "has", "indexOf", "startsWith", "endsWith", "test"]);
const NONE = { source: "", list: false, own: false };
const unite = (parts) => parts.find((p) => p.source && !p.own) ?? parts.find((p) => p.source || p.param) ?? NONE;

/** Откуда значение выражения: source — file или module, list — взят список или его длина, own — отобрано по своему, param — из параметра. */
function tsLists(toks, names) {
  const known = new Map();
  const temps = new Map();
  const isTemp = (from, to) => {
    for (let i = from; i < to; i++) if (toks[i].t === "id" && (TEMP.has(toks[i].v) || (toks[i].v === "path" && isOp(toks[i - 1], ".") && isOpen(toks[i + 1])))) return true; // download.path()
    return false;
  };
  const madeTemp = (d) => { if (!temps.has(d)) temps.set(d, d.inits.some(([a, b]) => isTemp(a, b))); return temps.get(d); };
  /** Файл, который тест сам записал во временную папку. */
  const ownPath = (from, to) => isTemp(from, to) || [...names.reach(from, to)].some(madeTemp);

  function ofName(d) {
    if (d.kind === "param") return { ...NONE, param: true };
    if (d.kind === "module") return { ...NONE, source: "module" };
    if (d.kind === "each") return NONE;
    if (!known.has(d)) { known.set(d, NONE); known.set(d, unite(d.inits.map(([a, b]) => (d.kind === "function" ? ofBody(a, b) : look(a, b))))); }
    return known.get(d);
  }
  const ofBody = (from, to) => {
    const parts = [];
    for (let i = from; i < to; i++) if (isId(toks[i], "return")) parts.push(look(i + 1, exprEnd(toks, i + 1, to)));
    return unite(parts);
  };
  const isFunction = ([a, b]) => isOpen(toks[a], "{") || findAt(toks, a, b, (k) => isOp(k, "=>")) >= 0;
  function look(from, to) {
    while (from < to && (isId(toks[from], "await", "async", "new", "void") || isOp(toks[from], "...", "+", "!"))) { if (isOp(toks[from], "!")) return NONE; from++; }
    const arrow = findAt(toks, from, to, (k) => isOp(k, "=>"));
    if (arrow >= 0) return isOpen(toks[arrow + 1], "{") ? ofBody(arrow + 1, toks[arrow + 1].pair) : look(arrow + 1, to);
    const as = findAt(toks, from, to, (k) => isId(k, "as", "satisfies"));
    if (as >= 0) to = as;
    if (findAt(toks, from, to, (k, i) => isOp(k, ">=", "<=", "===", "!==", "==", "!=") || (isOp(k, ">", "<") && toks[i + 1]?.t === "num")) >= 0) return NONE; // да или нет, а не список
    const parts = split(toks, from, to, (k) => isOp(k, "||", "??", "&&", "+", "?", ":", "-"));
    if (parts.length > 1) return unite(parts.map(([a, b]) => look(a, b)));
    if (from >= to) return NONE;

    const k = toks[from];
    let i = next(toks, from), now = NONE;
    if (isOpen(k)) now = look(from + 1, k.pair);
    else if (isOpen(k, "[")) {
      const spread = split(toks, from + 1, k.pair, comma).filter(([a]) => isOp(toks[a], "..."));
      now = { ...unite(spread.map(([a, b]) => look(a + 1, b))), list: true };
    } else if (isOpen(k, "`")) {
      const holes = [];
      for (let j = from + 1; j < k.pair; j = next(toks, j)) if (isOpen(toks[j], "${")) holes.push(look(j + 1, toks[j].pair));
      now = unite(holes);
    } else if (k.t === "id") {
      const d = names.resolve(k.v, from), call = isOpen(toks[i]) ? toks[i] : null;
      if (call && (READ.has(k.v) || (WRAP.has(k.v) && !d) || k.v === "import" || k.v === "require")) { now = called(k.v, i, NONE); i = call.pair + 1; }
      else if (d) {
        now = ofName(d);
        if (call) {
          const args = split(toks, i + 1, call.pair, comma);
          const fromModule = d.kind === "module" || (now.source === "module" && !d.inits.some(isFunction));
          if (fromModule) now = NONE; // ответ функции модуля — не список из него
          else if (now.source === "file" && ownPath(i + 1, call.pair)) now = NONE;
          else if (now.param) { const given = unite(args.map(([a, b]) => look(a, b))); now = given.source ? { ...given, list: given.list || now.list, own: given.own || now.own } : NONE; }
          i = call.pair + 1;
        }
      }
    }
    return chain(i, to, now);
  }
  /** Вызов встроенного: чтение файла, модуль, JSON.parse, Object.keys. */
  function called(name, open, before) {
    const [a, b] = split(toks, open + 1, toks[open].pair, comma)[0];
    if (READ.has(name)) return ownPath(open + 1, toks[open].pair) ? NONE : { ...NONE, source: "file", list: name.toLowerCase().startsWith("readdir") };
    if (name === "import" || name === "require") return { ...NONE, source: "module" };
    if (!WRAP.has(name) || before.source) return before;
    const inner = look(a, b);
    return { ...inner, list: inner.list || ["keys", "values", "entries"].includes(name) };
  }
  /** Что дальше: .filter(…), .map(…), .length, [0]. */
  function chain(i, to, now) {
    while (i < to) {
      if (isOp(toks[i], "!")) { i++; continue; }
      if (isOpen(toks[i], "[")) { if (toks[i + 1]?.t !== "str") return NONE; i = toks[i].pair + 1; continue; } // одна строка списка
      if (isOpen(toks[i])) { i = toks[i].pair + 1; continue; }
      if (!isOp(toks[i], ".", "?.")) return now;
      const name = toks[i + 1]?.v, open = i + 2, call = isOpen(toks[open]);
      if (ONE.has(name) && call) return NONE;
      if (name === "filter" && call && ownFilter(open + 1, toks[open].pair)) now = { ...now, own: true };
      if (LIST.has(name) && (call || name === "length" || name === "size")) { const wrap = ["keys", "values", "entries"].includes(name) && !now.source && call; now = wrap ? called(name, open, now) : { ...now, list: true }; }
      else if (call && !now.source) now = called(name, open, now);
      else if (call && now.source === "module") return NONE;
      else if (!call) now = { ...now, list: false }; // поле, а не список
      i = call ? toks[open].pair + 1 : open;
    }
    return now;
  }
  /** Отбор k => k.code === "Ф8" или список.includes(k.code) — по имени своей строки. */
  function ownFilter(from, to) {
    const arrow = findAt(toks, from, to, (k) => isOp(k, "=>"));
    if (arrow < 0) return false;
    const mine = new Set(toks.slice(from, arrow).filter((k) => k.t === "id").map((k) => k.v));
    let [a, b] = [arrow + 1, to];
    if (isOpen(toks[a], "{")) { const ret = findAt(toks, a + 1, toks[a].pair, (k) => isId(k, "return")); if (ret < 0) return false; a = ret + 1; b = exprEnd(toks, a); }
    /** Поле строки списка: k.code. */
    const field = (x, y) => {
      const part = toks.slice(x, y);
      if (!part.length || !mine.has(part[0].v) || !part.every((k, n) => (n % 2 ? isOp(k, ".", "?.") : k.t === "id"))) return null;
      return part.length === 1 ? "name" : snake(part.at(-1).v); // сам элемент списка — имя
    };
    const fits = (name, value) => name !== null && ownColumn(name, { word: value?.t === "str" ? value.v : undefined, byId: value?.t === "id" ? namesRow(value.v) : ROW.test(value?.v) });
    const test = (x, y) => {
      [x, y] = bare(toks, x, y);
      const ors = split(toks, x, y, (k) => isOp(k, "||"));
      if (ors.length > 1) return ors.every((p) => test(...p));
      const ands = split(toks, x, y, (k) => isOp(k, "&&"));
      if (ands.length > 1) return ands.some((p) => test(...p));
      if (isOp(toks[x], "!")) return false;
      const eq = findAt(toks, x, y, (k) => isOp(k, "===", "=="));
      if (eq >= 0) return [[[x, eq], [eq + 1, y]], [[eq + 1, y], [x, eq]]].some(([f, v]) => fits(field(...f), toks[v[0]])
        && !isId(toks[v[0]], "true", "false", "null", "undefined") && !mine.has(toks[v[0]]?.v));
      const end = y - 1, open = toks[end]?.t === "close" ? toks[end].pair : -1; // список.includes(k.code)
      if (!(open >= x + 2) || !isId(toks[open - 1], "includes", "has") || mine.has(toks[x].v)) return false;
      return fits(field(open + 1, end)) && !look(x, open - 2).source;
    };
    return test(a, b);
  }
  return look;
}

// ───────────────────────── TypeScript: файл ─────────────────────────
function tsFile(src, report) {
  const { toks, broken: cut } = lexTs(src);
  const names = tsNames(toks), checks = tsChecks(toks, names), look = tsLists(toks, names), created = createdIn(src);
  const texts = sqlTexts(toks, src);
  const measures = (d) => d.inits.some(([a, b]) => texts.some((t) => a <= t.from && t.from < b));
  const reachOf = new Map();
  const reach = ([a, b]) => { if (!reachOf.has(a)) reachOf.set(a, names.reach(a, b)); return reachOf.get(a); };
  /** Ожидание взято второй выборкой: в нём самом или в его именах есть запрос. */
  const savedSql = (want) => texts.some((t) => want[0] <= t.from && t.from < want[1]) || [...reach(want)].some(measures);

  /** Сверки, куда попал запрос: ближайшие к нему по областям видимости. */
  const checksOf = (at) => {
    const direct = checks.filter((c) => (c.got[0] <= at && at < c.got[1]));
    if (direct.length) return direct;
    const holders = names.decls.filter((d) => d.inits.some(([a, b]) => a <= at && at < b)).sort((x, y) => y.scope[0] - x.scope[0]);
    for (const d of holders) {
      const near = checks.filter((c) => d.scope[0] <= c.call && c.call < d.scope[1] && reach(c.got).has(d));
      if (near.some((c) => c.kind !== "other")) return near;
    }
    return checks.some((c) => c.want && holders.some((d) => reach(c.want).has(d))) ? null : []; // null — это и есть сохранённое «до»
  };
  /** Из ответа взята одна строка или поле: (await one("…")).id, rows("…")[0]. */
  const oneRow = (at) => {
    for (let up = toks[at].up; up >= 0 && isOpen(toks[up]); up = toks[up].up) {
      if (toks[up - 1]?.t === "id" && /^one|one$|first|single|scalar/i.test(toks[up - 1].v)) return true;
      const after = toks[up].pair + 1;
      if (isOpen(toks[after], "[") || (isOp(toks[after], ".", "?.") && !isOpen(toks[after + 2]) && !WHOLE.has(toks[after + 1]?.v))) return true;
    }
    return false;
  };
  /** Сверка с перечнем или длиной, а не с одной строкой ответа. */
  const ofList = (c) => {
    if (c.sized || !c.want) return c.sized;
    const got = toks.slice(...c.got), want = src.slice(toks[c.want[0]]?.a, toks[c.want[1] - 1]?.b);
    if (got.some((k, i) => isOpen(k, "[") && got[i + 1]?.t === "num")) return false; // rows[0]
    return /^\[|^(["'`])\1$|\\n|\n/.test(want) || isId(got.at(-1), "length", "rowCount");
  };
  /** Сверки, которые сломает чужая строка; null — таких нет, [] — сверка не найдена. */
  const broken = (hit, near) => {
    const equal = near.filter((c) => c.kind === "equal" || c.kind === "nothing");
    if (!equal.length) return near.some((c) => c.kind === "loose") || hit.rows ? null : [];
    const ready = equal.filter((c) => (c.kind === "nothing" || !savedSql(c.want)) && (!hit.rows || ofList(c)));
    return !ready.length || (hit.person && ready.every((c) => tsEmpty(toks, c, hit.people))) ? null : ready;
  };
  /** Строки сверки: она сама и имена, из которых взято ожидание. */
  const spansOf = (c) => {
    const end = (c.want?.[1] > c.want?.[0] ? c.want : c.got)[1];
    const named = c.want ? [...reach(c.want)].filter((d) => d.kind === "value").flatMap((d) => d.inits) : [];
    return [[c.call, end], ...named].filter(([a, b]) => b > a).map(([a, b]) => [toks[a].a, toks[b - 1].b]);
  };
  for (const text of texts) {
    if (checks.some((c) => c.want && c.want[0] <= text.from && text.from < c.want[1])) continue; // запрос — ожидание: сверяют с базой, а не с числом
    const hits = looseHits(text, created, report).filter((h) => !h.rows || !oneRow(text.from));
    if (!hits.length) continue;
    const near = checksOf(text.from);
    if (!near) continue;
    for (const h of hits) {
      const bad = broken(h, near);
      if (bad) report({ ...h, spans: [[h.a, h.b], ...bad.flatMap(spansOf)] });
    }
  }

  // чистый TypeScript: список из файла или модуля
  const fromSource = (d) => d.kind === "module" || d.inits.some(([a, b]) => look(a, b).source);
  for (const c of checks) {
    if (c.kind !== "equal" && c.kind !== "nothing") continue;
    // [KINDS.length, SECTIONS.length] сверяют с [29, 9]: списком может быть и часть ответа
    const tuple = isOpen(toks[c.got[0]], "[") && toks[c.got[0]].pair === c.got[1] - 1 ? split(toks, c.got[0] + 1, c.got[1] - 1, comma).filter(([a]) => !isOp(toks[a], "...")) : [];
    const named = c.want && isOpen(toks[c.want[0]], "[");
    const whole = look(...c.got), got = [{ ...whole, list: whole.list || c.sized || named }, ...tuple.map((p) => look(...p))].find((x) => x.source && !x.own && x.list);
    if (!got) continue;
    // до и после, список против списка; перечень из готовых имён [REV, LEAD] — всё равно перечень
    const ready = named && !toks.slice(...c.want).some((k) => isOp(k, "..."));
    if (c.want && (look(...c.want).source || [...reach(c.want)].some((d) => (d.kind === "module" ? !ready : fromSource(d))))) continue;
    const root = toks.slice(...c.got).find((k, n) => k.t === "id" && names.resolve(k.v, c.got[0] + n) && !READ.has(k.v));
    report({ a: toks[c.call].a, spans: spansOf(c), lists: [root?.v ?? "список из файла"] });
  }
  return cut;
}
function sqlFile(src, report) {
  const { toks, broken } = lexSql(src), env = sqlEnv(createdIn(src));
  sqlChecks(toks, env, report);
  return broken || env.broken;
}

// ───────────────────────── Команда ─────────────────────────
const readers = [[/\.sql$/i, sqlFile], [/\.(?:[cm]?[jt]s|[jt]sx)$/i, tsFile]];

/** Имя файла из строки «+++ …»: приставка git снята, русские буквы в кавычках расшифрованы. */
function diffPath(line) {
  let path = line.slice(4).replace(/\t.*$/, "").replace(/\r$/, "");
  if (path.startsWith('"')) {
    const bytes = path.slice(1, -1).replace(/\\([0-7]{3}|.)/g, (_, x) => (x.length === 3 ? String.fromCharCode(parseInt(x, 8)) : { t: "\t", n: "\n" }[x] ?? x));
    path = Buffer.from(bytes, "latin1").toString("utf8");
  }
  return path === "/dev/null" ? "" : path.replace(/^[bciow]\//, "");
}
/** Добавленные строки по файлам: путь → (номер строки → текст). Внутри куска строки считаются: «+++ …» там — тоже текст. */
export function parseDiff(text) {
  const files = new Map();
  let added, n = 0, before = 0, after = 0;
  for (const line of text.split("\n")) {
    if (before > 0 || after > 0) {
      if (line[0] === "+") { added?.set(n++, line.slice(1)); after--; }
      else if (line[0] === "-") before--;
      else if (line[0] !== "\\") { n++; before--; after--; }
      continue;
    }
    const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk) { before = Number(hunk[1] ?? 1); n = Number(hunk[2]); after = Number(hunk[3] ?? 1); }
    else if (line.startsWith("diff --git ")) added = undefined;
    else if (line.startsWith("+++ ")) { const path = diffPath(line); added = path ? new Map() : undefined; if (added) files.set(path, added); }
  }
  return files;
}

/** Находки одного файла: строки «путь:номер — что взято целиком». */
function findings(path, src, read, added) {
  const starts = [0];
  for (let i = src.indexOf("\n"); i >= 0; i = src.indexOf("\n", i + 1)) starts.push(i + 1);
  const lineOf = (at) => { let a = 0, b = starts.length; while (b - a > 1) { const m = (a + b) >> 1; if (starts[m] <= at) a = m; else b = m; } return a + 1; };
  const isNew = ([a, b]) => { for (let n = lineOf(a), end = lineOf(Math.max(a, b - 1)); n <= end; n++) if (added.has(n)) return true; return false; };
  const byLine = new Map();
  const broken = read(src, (h) => {
    if (!h.spans.some(isNew)) return;
    const at = lineOf(h.a), row = byLine.get(at) ?? { whole: new Set(), other: new Set(), lists: new Set() };
    byLine.set(at, row);
    for (const k of h.tables ?? []) (h.filtered ? row.other : row.whole).add(src.slice(k.a, k.b).replace(/^public\./i, "").replace(/\s+/g, " ").slice(0, 60));
    for (const l of h.lists ?? []) row.lists.add(l);
  });
  const said = ({ whole, other, lists }) => [
    whole.size && `считает всю таблицу ${[...whole].join(", ")}`,
    other.size && `отбор не по своему объекту: ${[...other].filter((t) => !whole.has(t)).join(", ")}`,
    lists.size && `сверяет список целиком: ${[...lists].join(", ")}`,
  ].filter((x) => x && !x.endsWith(": ")).join("; ");
  return { broken, rows: [...byLine].sort(([a], [b]) => a - b).map(([n, row]) => `${path}:${n} — ${said(row)}`) };
}

export function main(argv) {
  const arg = (name) => { const i = argv.indexOf(name); return i < 0 ? undefined : argv[i + 1]; };
  const [files, diff, root] = ["--files", "--diff", "--root"].map(arg);
  const stop = (why) => ({ code: 2, out: `вход не прочитан: ${why}` });
  if (!files || !diff || !root) return stop("нужны --files, --diff и --root");
  let list, added;
  try {
    list = [...new Set(readFileSync(files, "utf8").replace(/^\uFEFF/, "").split("\n").map((l) => l.trim()).filter(Boolean))];
    added = parseDiff(readFileSync(diff, "utf8"));
  } catch (e) { return stop(e.message); }
  if (!list.length) return stop("список файлов пуст");
  if (!added.size) return stop("дифф пуст или это не вывод git diff");

  const out = [], missing = [], skipped = [];
  let seen = 0;
  for (const path of list) {
    let src;
    try { src = readFileSync(join(root, path), "utf8"); } catch { missing.push(path); continue; }
    const read = readers.find(([re]) => re.test(path))?.[1], lines = added.get(path);
    if (!read) { skipped.push(`${path} (другой язык)`); continue; }
    if (!lines) { skipped.push(`${path} (нет в диффе)`); continue; }
    const text = src.split("\n"), trim = (l) => l?.replace(/\r$/, "");
    if ([...lines].some(([n, l]) => trim(text[n - 1]) !== trim(l))) { skipped.push(`${path} (дифф снят с другого состояния файла)`); continue; }
    let broken, rows;
    try { ({ broken, rows } = findings(path, src, read, lines)); } catch (e) {
      if (!(e instanceof RangeError)) throw e;
      skipped.push(`${path} (слишком глубокая вложенность)`);
      continue;
    }
    out.push(...rows);
    if (broken) skipped.push(`${path} (не закрыта кавычка — разобран не до конца)`);
    else seen++;
  }
  if (missing.length) out.push(`нет файла из замка: ${missing.join(", ")}`);
  out.push(`просмотрено файлов: ${seen}; не разобрано: ${skipped.join(", ") || "нет"}; находок: ${out.length - (missing.length ? 1 : 0)}`);
  return { code: missing.length ? 2 : 0, out: out.join("\n") };
}

// Папка плагина бывает ссылкой: сверяем настоящие пути, иначе запуск молча ничего не сделает.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const r = main(process.argv.slice(2));
  console.log(r.out);
  process.exitCode = r.code;
}
