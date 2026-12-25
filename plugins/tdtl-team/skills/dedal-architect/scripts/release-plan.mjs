#!/usr/bin/env node
// T-1610: программа навыка dedal-architect - формальные проверки плана релиза. Без зависимостей, без сети, только чтение файлов.
//   check <план> [--order <заказ>] [--decisions <папка>]   целостность; коды отказа те же, что у сервера (scenario_plan)
//   report <план> [--order <заказ>] [--hot <файл>]         критический путь, ширина по времени, простои, участки, счёт PR
//   diff <заказ1> <заказ2> [--plan <план>]                 что изменилось между версиями и какие пункты плана задеты
//   decisions <папка> [--against <папка>]                  решения SP-50: версии, замены, две правки одной версии
// --json - тот же ответ данными. Код: 0 - годен (diff: без отличий), 1 - замечания (diff: отличия), 2 - не прочитал.
import { readFileSync, readdirSync, existsSync, statSync, realpathSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const KINDS = ["задача", "готово", "в работе"];
const MODES = ["готов", "имитация"];
const COVER = ["исключение", "блокер"];
const CHANGES = ["база", "доступ", "данные", "ci", "секреты"];
const STATUSES = ["предложено", "действует", "заменено"];
// Снимок op_hot_paths (миграция 0109 tl-pm-demo). Список на чтение Studio не отдаёт (инструмент op_hot его меняет); другой список - ключ --hot.
export const HOT = [
  ...["supabase/migrations/", "supabase/tests/", "supabase/functions/_shared/", "public/js/mock-supabase.js", "tests/playwright.config.js"].map((prefix) => ({ repo: "tl-pm-demo", prefix })),
  ...["supabase/migrations/", "supabase/tests/"].map((prefix) => ({ repo: "tradelab-app", prefix })),
];

const list = (x) => (Array.isArray(x) ? x : []);
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const str = (x) => typeof x === "string" && x.trim() !== "";
const split = (c) => { const m = /^([^@\s]+)@(\d+)$/.exec(String(c)); return m && { name: m[1], version: Number(m[2]) }; };
const PROOF = /@[0-9a-f]{7,40}$|^PR #\d+$|^[\w.-]+(\/[\w.-]+)?#\d+$|^https:\/\/github\.com\/\S+\/(pull\/\d+|(blob|commit)\/[0-9a-f]{7,40})/;
const repoName = (r) => String(r ?? "").replace(/^.*\//, "").replace(/\.$/, "");   // владелец в имени не важен: так читает op_scope
const TASK = /^T-\d{4,}$/;

/** Заказ целиком ({id, version, body: {…, release}}), тело заказа с полем release или само поле release. */
export function readOrder(o) {
  const body = isObj(o?.body) ? o.body : o;
  const rel = isObj(body?.release) ? body.release : body;
  if (!Array.isArray(rel?.processes)) throw new Error("в заказе нет поля release со списком processes");
  const scenarios = rel.processes.flatMap((p) => list(p.scenarios).map((s) => ({ ...s, process: p.id })));
  return { id: o.id ?? null, version: o.version !== undefined && o !== rel ? o.version : null, body, rel, scenarios, questions: list(rel.open_questions) };
}

/** Ошибки формы: дальше считать можно только без них. */
function shape(plan) {
  const e = [];
  const bad = (where, text) => e.push({ code: "plan_shape", where, text });
  if (!isObj(plan)) return [{ code: "plan_shape", where: "план", text: "нужен объект" }];
  if (!isObj(plan.order) || !str(plan.order.id) || !Number.isInteger(plan.order.version)) bad("order", "нужны id заказа и целый номер версии");
  for (const k of ["product", "release"]) if (!str(plan[k])) bad(k, "не заполнено");
  if (plan.is_example !== undefined && typeof plan.is_example !== "boolean") bad("is_example", "true или false");
  if (list(plan.items).length === 0) bad("items", "нет ни одного пункта");
  if (list(plan.items).length > 200) bad("items", "больше 200 пунктов: раздели релиз");
  for (const k of ["items", "coverage", "integration", "prs", "impact", "decisions"]) if (plan[k] !== undefined && !Array.isArray(plan[k])) bad(k, "нужен список");
  for (const k of ["items", "coverage", "integration", "prs", "impact"]) list(plan[k]).forEach((x, n) => { if (!isObj(x)) bad(`${k}[${n}]`, "нужен объект"); });
  if (e.length) return e;
  // текст уходит в зерно: разделы и поля зерна ставит Studio
  const texts = (v, w) => {
    if (typeof v === "string") { if (/(^|[\n\r])\s*#/.test(v)) bad(w, "строка не начинается с #"); else if (/(Репозиторий|Участок|Полоса):/.test(v)) bad(w, "слов «Репозиторий:», «Участок:», «Полоса:» в тексте нет"); }
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) texts(x, Array.isArray(v) ? (w === "items" && str(x?.key) ? x.key : w) : w === "план" ? k : w);
  };
  texts(plan, "план");
  list(plan.items).forEach((i, n) => {
    const w = str(i.key) ? i.key : `items[${n}]`;
    if (!/^[^\s,;]{1,30}$/.test(i.key ?? "")) bad(w, "key: до 30 знаков, без пробелов и запятых");
    if (!KINDS.includes(i.kind)) bad(w, `kind: ${KINDS.join(" | ")}`);
    if (!str(i.title) || i.title.length > 200 || /[\n\r]/.test(i.title)) bad(w, "title: одна строка до 200 знаков");
    else if (/^\s*(Волна|Приёмка)/.test(i.title)) bad(w, "title не начинается со слов «Волна» и «Приёмка»: это имена узлов");
    // путь уходит в зерно строкой «Участок:», где пробел, запятая и скобки его обрывают (op_scope)
    for (const a of list(i.area)) if (str(a) && !/^[^\s,;()`*]+$/.test(a)) bad(w, `area «${a}»: путь без пробелов, запятых и скобок; назови папку выше`);
    for (const k of ["area", "scenarios", "decisions", "needs", "conflicts", "provides", "uses", "changes"]) if (i[k] !== undefined && !Array.isArray(i[k])) bad(w, `${k}: нужен список`);
    for (const k of ["area", "scenarios", "decisions"]) for (const x of list(i[k])) if (!str(x)) bad(w, `${k}: пустая или не строка`);
    if (i.kind === "задача") {
      if (!str(i.goal)) bad(w, "нет goal: какой результат видно");
      else if (i.goal.length > 4000) bad(w, "goal: до 4000 знаков");
      if (!/^[A-Za-z0-9._/-]{1,100}$/.test(i.repo ?? "")) bad(w, "repo: имя репозитория");
    }
    if (i.days !== undefined && i.days !== null && !(typeof i.days === "number" && i.days > 0)) bad(w, "days: число больше нуля");
    for (const k of ["needs", "conflicts"]) for (const x of list(i[k])) {
      if (!isObj(x) || !str(x.key)) bad(w, `${k}: у связи нет key`);
      else if (!str(x.why) || x.why.length > 500) bad(w, `${k} → ${x.key}: why - от 1 до 500 знаков`);
    }
    for (const c of list(i.provides)) if (!split(c)) bad(w, `provides «${c}»: нужно имя@версия`);
    for (const u of list(i.uses)) {
      if (!isObj(u) || !split(u.contract)) bad(w, `uses «${u?.contract ?? ""}»: нужно имя@версия`);
      else if (!MODES.includes(u.mode)) bad(w, `uses ${u.contract}: mode - ${MODES.join(" | ")}`);
    }
    for (const c of list(i.changes)) if (!CHANGES.includes(c)) bad(w, `changes «${c}»: ${CHANGES.join(" | ")}`);
  });
  for (const c of list(plan.coverage)) {
    if (!str(c.scenario)) bad("coverage", "нет scenario");
    if (!COVER.includes(c.by)) bad(`coverage ${c.scenario}`, `by: ${COVER.join(" | ")}`);
  }
  for (const x of list(plan.integration)) if (!split(x.contract) || !str(x.item)) bad("integration", "нужны contract (имя@версия) и item");
  for (const p of list(plan.prs)) if (!str(p.id) || !str(p.repo) || !str(p.to)) bad(`prs ${p.id ?? ""}`.trim(), "нужны id, repo и to");
  for (const x of list(plan.impact)) if (!str(x.product) || typeof x.affected !== "boolean" || !str(x.why)) bad(`impact ${x.product ?? ""}`.trim(), "нужны product, affected (да или нет) и why");
  return e;
}

/** Круг в needs: список ключей или null. */
export function findCycle(items) {
  const by = new Map(items.map((i) => [i.key, i]));
  const state = new Map();
  for (const start of by.keys()) {
    if (state.has(start)) continue;
    const path = [start], iters = [list(by.get(start).needs)[Symbol.iterator]()];
    state.set(start, 1);
    while (path.length) {
      const { value, done } = iters.at(-1).next();
      if (done) { state.set(path.pop(), 2); iters.pop(); continue; }
      const k = value.key;
      if (!by.has(k) || state.get(k) === 2) continue;
      if (state.get(k) === 1) return [...path.slice(path.indexOf(k)), k];
      state.set(k, 1); path.push(k); iters.push(list(by.get(k).needs)[Symbol.iterator]());
    }
  }
  return null;
}

/** Все предшественники пункта по needs. */
function before(by, key, seen = new Set()) {
  for (const n of list(by.get(key)?.needs)) if (!seen.has(n.key)) { seen.add(n.key); before(by, n.key, seen); }
  return seen;
}

/** Целостность плана: { errors, warnings, notes }. */
export function check(plan, { order = null, decisions = null } = {}) {
  const errors = shape(plan), warnings = [], notes = [];
  if (errors.length) return { errors, warnings, notes };
  const err = (code, where, text) => errors.push({ code, where, text });
  const warn = (where, text) => warnings.push({ where, text });
  const items = plan.items;
  const by = new Map();
  for (const i of items) { if (by.has(i.key)) err("plan_key", i.key, "ключ повторяется"); by.set(i.key, i); }
  const has = (k, where, what) => { if (!by.has(k)) err("plan_key", where, `${what}: пункта ${k} нет в плане`); return by.has(k); };
  const prs = new Map();
  for (const p of list(plan.prs)) { if (prs.has(p.id)) err("plan_key", p.id, "PR повторяется"); prs.set(p.id, p); }

  const tasks = new Map();
  for (const i of items) {
    for (const k of ["needs", "conflicts"]) for (const x of list(i[k])) has(x.key, i.key, k === "needs" ? "зависимость" : "пересечение");
    if (i.pr !== undefined && i.pr !== null) {
      if (!prs.has(i.pr)) err("plan_key", i.key, `PR ${i.pr} не описан в prs`);
      else if (i.repo && repoName(prs.get(i.pr).repo) !== repoName(i.repo)) err("plan_key", i.key, `PR ${i.pr} другого репозитория: ${prs.get(i.pr).repo}`);
    }
    if (i.task_id !== undefined && i.task_id !== null) {
      if (!TASK.test(i.task_id)) err("plan_task", i.key, `task_id «${i.task_id}»: нужен номер T-…`);
    }
    const named = str(i.task_id) ? i.task_id : i.kind === "в работе" && TASK.test(i.ref ?? "") ? i.ref : null;
    if (named && tasks.has(named)) err("plan_task", i.key, `${named} уже стоит в пункте ${tasks.get(named)}`);
    else if (named) tasks.set(named, i.key);
    if (i.kind === "готово" && !PROOF.test(i.ref ?? "")) err("plan_ref", i.key, "готово без доказательства: в ref путь@SHA или PR");
    if (i.kind === "в работе" && !(PROOF.test(i.ref ?? "") || TASK.test(i.ref ?? "") || TASK.test(i.task_id ?? ""))) err("plan_ref", i.key, "в работе: в ref нужен открытый PR или задача");
    for (const d of list(i.decisions)) if (!list(plan.decisions).includes(d)) err("plan_ref", i.key, `решения ${d} нет в списке decisions плана`);
    if (i.kind === "задача" && list(i.scenarios).length === 0) warn(i.key, "не ведёт ни к одному сценарию: зачем задача, скажи в goal");
    if (i.kind === "задача" && !list(i.area).some((a) => /[/.]/.test(a))) warn(i.key, "участок не назван путём: Studio сочтёт его всем репозиторием");
    for (const n of list(i.needs)) if (Number.isInteger(i.wave) && Number.isInteger(by.get(n.key)?.wave) && by.get(n.key).wave > i.wave) warn(i.key, `ждёт ${n.key} из более поздней волны`);
  }

  const cycle = findCycle(items);
  if (cycle) err("plan_cycle", cycle[0], `круг: ${cycle.join(" → ")}`);

  // контракты
  const who = new Map();
  for (const i of items) for (const c of list(i.provides)) {
    if (who.has(c)) warn(i.key, `${c} уже заводит ${who.get(c)[0]}: у контракта один хозяин`);
    who.set(c, [...(who.get(c) ?? []), i.key]);
  }
  const versions = (name) => [...who.keys()].filter((c) => split(c).name === name);
  const integ = new Map();
  for (const x of list(plan.integration)) integ.set(x.contract, [...(integ.get(x.contract) ?? []), x.item]);
  for (const x of list(plan.integration)) has(x.item, `integration ${x.contract}`, "проверка интеграции");
  for (const i of items) for (const u of list(i.uses)) {
    const makers = who.get(u.contract);
    if (!makers) {
      const other = versions(split(u.contract).name);
      err("plan_contract", i.key, other.length ? `нужен ${u.contract}, а в плане ${other.join(", ")}` : `${u.contract}: нет поставщика`);
      continue;
    }
    if (makers.includes(i.key)) continue;
    if (u.mode === "готов" && !list(i.needs).some((n) => makers.includes(n.key))) err("plan_contract", i.key, `${u.contract} нужен готовым, а в needs нет ${makers.join(", ")}`);
    if (u.mode === "имитация") {
      const at = integ.get(u.contract);   // проверяющих может быть несколько: хватает одного, который ждёт обе стороны
      if (!at) err("plan_contract", i.key, `${u.contract} на имитации, а проверки настоящего взаимодействия (integration) нет`);
      else if (at.every((k) => by.has(k)) && !cycle) {
        const miss = at.map((k) => {
          const pre = before(by, k).add(k);
          return [i.key, ...(makers.some((m) => pre.has(m)) ? [] : [makers[0]])].filter((x) => !pre.has(x));
        }).sort((a, b) => a.length - b.length)[0];
        if (miss.length) warn(at.join(", "), `проверяет ${u.contract}, но не ждёт ${miss.join(", ")}: настоящего взаимодействия ещё не будет`);
      }
    }
  }

  // покрытие и заказ
  const covered = new Map();
  for (const i of items) for (const s of list(i.scenarios)) covered.set(s, [...(covered.get(s) ?? []), i.key]);
  for (const c of list(plan.coverage)) {
    if (c.by === "исключение" && !/^(D|СП|ТА|A)-\d+(@\d+)?$/.test(c.ref ?? "")) err("plan_ref", c.scenario, "исключение без решения: в ref нужен номер D-…");
    if (c.by === "исключение" && covered.has(c.scenario)) warn(c.scenario, `и исключён, и покрыт пунктом ${covered.get(c.scenario).join(", ")}`);
    if (c.by === "блокер" && !str(c.ref)) err("plan_ref", c.scenario, "блокер без номера вопроса в ref");
    if (!str(c.why)) warn(c.scenario, "у строки coverage нет why");
  }
  if (order) {
    if (order.id && order.id !== plan.order.id) err("plan_order", "order", `план по ${plan.order.id}, а заказ ${order.id}`);
    if (order.version !== null && order.version !== plan.order.version) err("plan_order", "order", `план по версии ${plan.order.version}, а у заказа версия ${order.version}`);
    if (!order.id || order.version === null) notes.push("в файле заказа нет номера и версии: их сверит Studio");
    if (order.rel.product !== plan.product || order.rel.version !== plan.release) err("plan_order", "order", `план: ${plan.product} ${plan.release}, заказ: ${order.rel.product} ${order.rel.version}`);
    if (Boolean(order.rel.is_example) !== Boolean(plan.is_example)) err("plan_order", "order", "is_example у плана и заказа разный");
    const ids = new Set();
    for (const s of order.scenarios) { if (ids.has(s.id)) err("plan_order", s.id, "номер сценария в заказе повторяется"); ids.add(s.id); }
    const cov = new Set(list(plan.coverage).map((c) => c.scenario));
    for (const s of new Set([...covered.keys(), ...cov])) if (!ids.has(s)) err("plan_scenario", s, "сценария нет в заказе");
    for (const s of ids) if (!covered.has(s) && !cov.has(s)) err("plan_uncovered", s, "ни пункта плана, ни исключения, ни блокера");
    const qs = new Map(order.questions.map((q) => [q.id, q]));
    for (const c of list(plan.coverage)) if (c.by === "блокер" && str(c.ref)) {
      const q = qs.get(c.ref);
      if (!q || (q.blocks && !q.blocks.includes(c.scenario))) err("plan_ref", c.scenario, `вопроса ${c.ref}, который держит этот сценарий, в заказе нет`);
    }
    const held = blocked(plan, order);
    for (const [k, q] of held) warn(k, `стоит до ответа на ${q.join(", ")}: к исполнению не готов`);
  } else notes.push("заказ не дан (--order): версия и покрытие сценариев не сверены");

  // своё (ТА) сверяем с папкой; D-, СП-, A- знает только Studio; прочее - не ссылка (латинские буквы, пробел, строчные)
  const refs = [...list(plan.decisions).map((d) => [d, d]), ...list(plan.coverage).filter((c) => c.by === "исключение" && str(c.ref)).map((c) => [c.ref, c.scenario])];
  const foreign = [...new Set(refs.map(([d]) => d).filter((d) => /^(D|СП|A)-\d+(@\d+)?$/.test(d)))];
  if (foreign.length) notes.push(`${foreign.join(", ")}: номера есть только в Studio, программа их не сверяла`);
  for (const d of list(plan.decisions)) if (!/^ТА-\d+(@\d+)?$/.test(d) && !foreign.includes(d)) err("plan_ref", d, "не похоже на решение: нужно ТА-…@версия (буквы кириллицей, без пробелов), D-…, СП-… или A-…");
  if (decisions) {
    for (const [d, at] of refs) {
      if (!/^ТА-\d+(@\d+)?$/.test(d)) continue;
      const s = split(d);
      const twin = decisions.filter((x) => x.id === (s?.name ?? d));
      if (twin.length > 1) { err("plan_ref", at, `${d}: в папке ${twin.length} файла этого решения (${twin.map((x) => x.file).join(", ")})`); continue; }
      if (!s) { err("plan_ref", at, `${d}: решение без версии, нужно ТА-…@версия`); continue; }
      const cur = decisions.find((x) => x.id === s.name);
      if (!cur) err("plan_ref", d, "такого решения в SP-50 нет");
      else if (cur.version !== s.version) err("plan_ref", d, `действующая версия - ${cur.version}: пересчитай влияние`);
      else if (!STATUSES.includes(cur.status)) err("plan_ref", d, `статус «${cur.status ?? ""}» не из известных: ${STATUSES.join(" | ")}`);
      else if (cur.status === "заменено") err("plan_ref", d, "решение заменено");
      else if (cur.status === "предложено") warn(d, "решение ещё не утверждено");
    }
  } else if (refs.length) notes.push("папка решений не дана (--decisions): версии решений не сверены");
  return { errors, warnings, notes };
}

/** Пункты, чьи сценарии держит открытый вопрос: ключ → номера вопросов. */
export function blocked(plan, order) {
  const out = new Map();
  for (const i of plan.items) {
    if (i.kind === "готово") continue;
    const q = order.questions.filter((x) => list(x.blocks).some((s) => list(i.scenarios).includes(s))).map((x) => x.id);
    if (q.length) out.set(i.key, q);
  }
  return out;
}

// ---------- Участки: те же правила, что op_scope, op_area_norm и op_area_cross (Studio, миграции 0109, 0150) ----------
export function areaNorm(repo, area, hot = HOT) {
  const out = new Set();
  repo = repoName(repo);
  for (const raw of list(area)) {
    const a = String(raw).replace(/^[ `]+|[ `]+$/g, "").replace(/^\.\//, "");
    if (!/[/.]/.test(a)) continue;   // слово без «/» и «.» Studio путём не считает
    const h = hot.filter((x) => x.repo === repo && x.active !== false && a.startsWith(x.prefix)).sort((x, y) => x.prefix.length - y.prefix.length)[0];
    out.add(h ? h.prefix : a);
  }
  return [...out].sort();
}
/** Общий путь двух пунктов, «весь репозиторий» при неназванном участке, иначе null. */
export function cross(a, b, hot = HOT) {
  if (!a.repo || repoName(a.repo) !== repoName(b.repo)) return null;
  const x = areaNorm(a.repo, a.area, hot), y = areaNorm(b.repo, b.area, hot);
  if (!x.length || !y.length) return "весь репозиторий";
  const common = x.flatMap((p) => y.filter((q) => p.startsWith(q) || q.startsWith(p)).map((q) => (p.length <= q.length ? p : q)));
  return common.sort()[0] ?? null;
}

const round = (x) => Math.round(x * 100) / 100;

/** Сроки, ширина и простои. Числа - допущение по days, а не обещание. */
export function schedule(plan, { hot = HOT } = {}) {
  const items = plan.items, by = new Map(items.map((i) => [i.key, i]));
  const assumed = items.filter((i) => i.kind !== "готово" && !i.days).map((i) => i.key);
  const dur = (k) => (by.get(k).kind === "готово" ? 0 : by.get(k).days || 1);
  const start = new Map(), via = new Map(), tail = new Map();
  const fin = (k) => {
    if (!start.has(k)) {
      let s = 0, p = null;
      for (const n of list(by.get(k).needs)) { const f = fin(n.key); if (f > s) { s = f; p = n.key; } }
      start.set(k, s); via.set(k, p);
    }
    return start.get(k) + dur(k);
  };
  items.forEach((i) => fin(i.key));
  const next = new Map(items.map((i) => [i.key, []]));
  for (const i of items) for (const n of list(i.needs)) next.get(n.key).push(i.key);
  const left = (k) => { if (!tail.has(k)) tail.set(k, dur(k) + Math.max(0, ...next.get(k).map(left))); return tail.get(k); };
  items.forEach((i) => left(i.key));
  const total = Math.max(0, ...items.map((i) => fin(i.key)));
  const critical = [];
  for (let k = items.map((i) => i.key).find((x) => fin(x) === total); k; k = via.get(k)) critical.unshift(k);

  const pairs = new Map(); // «A|B» → причина
  const pair = (a, b) => pairs.get(`${a}|${b}`) ?? pairs.get(`${b}|${a}`);
  const anc = new Map(items.map((i) => [i.key, before(by, i.key)]));
  const overlaps = [];
  items.forEach((a, n) => items.slice(n + 1).forEach((b) => {
    if (a.kind === "готово" || b.kind === "готово" || anc.get(a.key).has(b.key) || anc.get(b.key).has(a.key)) return;
    const said = list(a.conflicts).find((x) => x.key === b.key) ?? list(b.conflicts).find((x) => x.key === a.key);
    const path = cross(a, b, hot);
    const samePr = a.pr && a.pr === b.pr ? `один PR ${a.pr}: ветка одна` : null;
    if (!said && !path && !samePr) return;
    const why = path ?? said?.why ?? samePr;
    pairs.set(`${a.key}|${b.key}`, why);
    overlaps.push({ a: a.key, b: b.key, path, why: said?.why ?? samePr });
  }));

  // выдача с учётом участков: готовый с самым длинным хвостом - первым; пересёкся с идущим - ждёт
  const run = new Map(), done = new Set(items.filter((i) => dur(i.key) === 0).map((i) => i.key)), starts = new Map([...done].map((k) => [k, 0])), waits = [];
  // то, что уже идёт, участок держит с начала
  const rank = (k) => (by.get(k).kind === "в работе" ? 1e9 : 0) + tail.get(k);
  let t = 0;
  const wait = items.map((i) => i.key).filter((k) => !done.has(k)).sort((a, b) => rank(b) - rank(a));
  while (wait.length || run.size) {
    for (const k of [...wait]) {
      if (!list(by.get(k).needs).every((n) => done.has(n.key))) continue;
      const hold = [...run.keys()].find((r) => pair(k, r) !== undefined);
      if (hold) { if (!waits.some((w) => w.key === k && w.by === hold)) waits.push({ key: k, by: hold, from: round(t), until: round(run.get(hold)), why: pair(k, hold) }); continue; }
      starts.set(k, t); run.set(k, t + dur(k)); wait.splice(wait.indexOf(k), 1);
    }
    t = Math.min(...run.values());
    for (const [k, f] of [...run]) if (f <= t + 1e-9) { run.delete(k); done.add(k); }
  }
  const width = (from) => {
    const live = items.map((i) => i.key).filter((k) => dur(k) > 0);
    const marks = [...new Set(live.flatMap((k) => [from.get(k), from.get(k) + dur(k)]).map(round))].sort((a, b) => a - b);
    return marks.slice(0, -1).map((m, n) => ({ from: m, to: marks[n + 1], keys: live.filter((k) => round(from.get(k)) <= m && round(from.get(k) + dur(k)) > m) })).filter((x) => x.keys.length);
  };
  const free = width(start), real = width(starts);
  return {
    days: round(total), critical, assumed, overlaps, waits,
    byNeeds: { max: Math.max(0, ...free.map((x) => x.keys.length)), steps: free },
    byArea: { max: Math.max(0, ...real.map((x) => x.keys.length)), steps: real, days: round(t) },
    needsWait: items.filter((i) => via.get(i.key)).map((i) => ({ key: i.key, by: via.get(i.key), until: round(start.get(i.key)), why: i.needs.find((n) => n.key === via.get(i.key)).why })),
  };
}

/** Счёт PR: внутренние и итоговые отдельно, по репозиториям; лишний PR без причины - замечание. */
export function countPrs(plan) {
  const prs = list(plan.prs).map((p) => ({ ...p, final: p.final === true || p.to === "main", items: plan.items.filter((i) => i.pr === p.id).map((i) => i.key) }));
  const repos = {}, remarks = [], first = new Set();
  for (const p of prs) {
    const r = (repos[repoName(p.repo)] ??= { inner: 0, final: 0 });
    r[p.final ? "final" : "inner"]++;
    const slot = `${repoName(p.repo)}|${p.to}`;
    if (first.has(slot) && !str(p.why_separate)) remarks.push(`${p.id}: ещё один PR в ${p.repo} → ${p.to} без why_separate`);
    first.add(slot);
    if (!p.items.length && !(p.final && prs.some((q) => !q.final && repoName(q.repo) === repoName(p.repo)))) remarks.push(`${p.id}: ни одного пункта`);
  }
  for (const [repo, r] of Object.entries(repos)) if (r.inner && !r.final) remarks.push(`${repo}: внутренние PR есть, итогового в main нет`);
  const no = plan.items.filter((i) => i.kind === "задача" && !i.pr).map((i) => i.key);
  if (no.length) remarks.push(`PR не назван: ${no.join(", ")}`);
  return { inner: prs.filter((p) => !p.final).length, final: prs.filter((p) => p.final).length, repos, remarks };
}

export function report(plan, { order = null, hot = HOT } = {}) {
  const s = schedule(plan, { hot }), prs = countPrs(plan), hold = order ? blocked(plan, order) : new Map();
  const name = new Map(plan.items.map((i) => [i.key, i.title]));
  const n = (k) => plan.items.filter((i) => i.kind === k).length;
  const steps = (w) => w.steps.map((x) => `- день ${x.from}–${x.to}: ${x.keys.length} (${x.keys.join(", ")})`);
  const marked = CHANGES.map((c) => [c, plan.items.filter((i) => list(i.changes).includes(c)).map((i) => i.key)]).filter(([, k]) => k.length);
  const lines = [
    `# План релиза ${plan.product} ${plan.release} (заказ ${plan.order.id}, версия ${plan.order.version})${plan.is_example ? " - пример" : ""}`, "",
    `Пунктов: ${plan.items.length} (задач ${n("задача")}, готово ${n("готово")}, в работе ${n("в работе")}).`, "",
    "## Критический путь", `${s.critical.join(" → ")}: ${s.days} дн. по допущениям days.`,
    ...s.critical.map((k) => `- ${k} ${name.get(k)}`),
    ...(s.assumed.length ? [`Без оценки, взят 1 день: ${s.assumed.join(", ")}.`] : []), "",
    "## Ширина", `По зависимостям - до ${s.byNeeds.max} сразу; с участками и PR - до ${s.byArea.max}, всего ${s.byArea.days} дн.`, ...steps(s.byArea), "",
    "## Кто кого ждёт",
    ...s.needsWait.map((w) => `- ${w.key} ждёт результат ${w.by} до дня ${w.until}: ${w.why}`),
    ...s.waits.map((w) => `- ${w.key} ждёт, пока кончит ${w.by}, с дня ${w.from} до ${w.until}: ${w.why}`),
    ...[...hold].map(([k, q]) => `- ${k} стоит до ответа на ${q.join(", ")} (в сроках не учтено)`), "",
    "## Не вместе: участок или PR общий (порядок даёт Studio, не depends_on)",
    ...(s.overlaps.length ? s.overlaps.map((o) => `- ${o.a} × ${o.b}: ${[o.path, o.why].filter(Boolean).join("; ")}`) : ["Нет."]), "",
    "## PR", `Внутренних ${prs.inner}, итоговых в main ${prs.final}.`,
    ...Object.entries(prs.repos).map(([r, c]) => `- ${r}: внутренних ${c.inner}, итоговых ${c.final}`), ...prs.remarks.map((r) => `- замечание: ${r}`), "",
    "## Что меняется", ...(marked.length ? marked.map(([c, k]) => `- ${c}: ${k.join(", ")}`) : ["База, доступ, данные, CI и секреты не меняются."]), "",
    "## Не покрыто задачами", ...(list(plan.coverage).length ? plan.coverage.map((c) => `- ${c.scenario}: ${c.by} ${c.ref ?? ""}${c.why ? ` - ${c.why}` : ""}`) : ["Нет."]),
  ];
  if (order) {
    const raw = order.scenarios.filter((x) => x.result !== "пройден");
    lines.push("", "## Сценарии без пройденной проверки в Театре", ...(raw.length ? raw.map((x) => `- ${x.id}: ${x.result} - ${x.expected}`) : ["Нет."]));
  }
  return { text: lines.join("\n"), data: { ...s, prs, blocked: Object.fromEntries(hold) } };
}

// ---------- Сравнение версий заказа ----------
// порядок ключей объекта не важен, порядок элементов списка важен
const canon = (v) => JSON.stringify(v, (_, x) => (isObj(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const same = (a, b) => canon(a) === canon(b);
function byId(a, b) {
  const A = new Map(a.map((x) => [x.id, x])), B = new Map(b.map((x) => [x.id, x]));
  const fields = (x, y) => [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => k !== "scenarios" && !same(x[k], y[k]));
  return {
    added: [...B.keys()].filter((k) => !A.has(k)), removed: [...A.keys()].filter((k) => !B.has(k)),
    changed: [...B].filter(([k, y]) => A.has(k) && fields(A.get(k), y).length).map(([k, y]) => ({ id: k, fields: fields(A.get(k), y) })),
  };
}
export function diffOrders(o1, o2, plan = null) {
  if (o1.id && o2.id && o1.id !== o2.id) throw new Error(`это разные заказы: ${o1.id} и ${o2.id}`);
  const scenarios = byId(o1.scenarios, o2.scenarios), processes = byId(o1.rel.processes, o2.rel.processes);
  const other = (a, b, skip) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !skip.includes(k) && !same(a[k], b[k]));
  const fields = [...(o1.body === o1.rel ? [] : other(o1.body, o2.body, ["release", "id", "version"])), ...other(o1.rel, o2.rel, ["processes", "id"]).map((k) => `release.${k}`)];
  const equal = ![scenarios, processes].some((d) => d.added.length || d.removed.length || d.changed.length) && !fields.length;
  // те же сценарии, что Studio придержит сама (release_diff, поле touched): убран, другое ожидание, вид, процесс или роли, итог стал хуже,
  // его держит новый вопрос; другие ограничения по данным задевают все прежние
  const was = new Map(o1.scenarios.map((s) => [s.id, s]));
  const role = (o, s) => o.rel.processes.find((p) => p.id === s.process)?.roles;
  const asks = (o, id) => o.questions.filter((q) => list(q.blocks).includes(id)).map((q) => q.id);
  const moved = o2.scenarios.filter((s) => {
    const a = was.get(s.id);
    return a && (["kind", "expected", "process"].some((k) => !same(a[k], s[k])) || !same(role(o1, a), role(o2, s)) || (a.result === "пройден" && s.result !== "пройден")
      || (o1.rel.data_limits ?? "") !== (o2.rel.data_limits ?? "") || asks(o2, s.id).some((q) => !asks(o1, s.id).includes(q)));
  });
  const touched = [...scenarios.removed, ...moved.map((s) => s.id)].sort();
  const out = { equal, scenarios, processes, fields, touched, notes: [] };
  if ([o1, o2].some((o) => o.body === o.rel || Object.keys(o.body).every((k) => k === "release"))) out.notes.push("в файле только release: goal, scope и другие поля заказа не сравнены");
  if (plan && (!o1.id || o1.version === null)) out.notes.push("в файле заказа нет номера или версии: по ней ли написан план, не сверено");
  if (plan && ((o1.version !== null && plan.order.version !== o1.version) || (o1.id && plan.order.id !== o1.id))) throw new Error(`план написан по ${plan.order.id} версии ${plan.order.version}, а первым дан ${o1.id} версии ${o1.version}: сравнивай с версией плана`);
  if (plan) {
    const on = (ids) => plan.items.filter((i) => list(i.scenarios).some((s) => ids.has(s))).map((i) => i.key);
    const fresh = new Set(processes.changed.map((p) => p.id));
    const direct = on(new Set(touched));
    const reread = on(new Set([...scenarios.changed.map((x) => x.id), ...o2.scenarios.filter((s) => fresh.has(s.process)).map((s) => s.id)])).filter((k) => !direct.includes(k));
    const by = new Map(plan.items.map((i) => [i.key, i]));
    const after = plan.items.filter((i) => !direct.includes(i.key) && [...before(by, i.key)].some((k) => direct.includes(k))).map((i) => i.key);
    const known = new Set([...plan.items.flatMap((i) => list(i.scenarios)), ...list(plan.coverage).map((c) => c.scenario)]);
    out.plan = { direct, after, reread, uncovered: scenarios.added.filter((s) => !known.has(s)) };
  }
  return out;
}

// ---------- Решения SP-50 ----------
export function parseDecision(text, file) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!m) return { file, id: null, body: text };
  const head = {};
  for (const l of m[1].split(/\r?\n/)) {
    const x = /^([a-z_]+):\s*(.*?)\s*$/.exec(l);
    if (!x) continue;
    const v = x[2].replace(/(^|\s+)#.*$/, "").trim();
    head[x[1]] = v === "" || v === "null" ? null : v.startsWith("[") ? v.slice(1, -1).split(",").map((s) => s.trim()).filter(Boolean) : v.replace(/^(["'])(.*)\1$/, "$2");
  }
  return { ...head, file, id: head.id ?? null, version: /^[1-9]\d*$/.test(head.version ?? "") ? Number(head.version) : null, body: text.replace(/\r\n/g, "\n").trim() };
}
/** Папка docs/architecture или сама decisions. Нет папки - ошибка чтения (код 2): молча «решений нет» не говорим. */
export function readDecisions(dir) {
  const d = existsSync(join(dir, "decisions")) ? join(dir, "decisions") : dir;
  if (d === dir && basename(dir) !== "decisions" && existsSync(join(dir, "stack.md"))) throw new Error(`в ${dir} нет папки decisions. Источник SP-50 недоступен - это не значит, что решений нет`);
  if (!existsSync(d) || !statSync(d).isDirectory()) throw new Error(`папки решений нет: ${dir}. Источник SP-50 недоступен - это не значит, что решений нет`);
  const files = readdirSync(d).filter((f) => f.endsWith(".md") && f !== "README.md").sort();
  if (!files.length) throw new Error(`в папке ${dir} нет ни одного решения: проверь путь и ветку`);
  return files.map((f) => parseDecision(readFileSync(join(d, f), "utf8"), f));
}
// статус меняет утверждение владельца, версии он не трогает
const core = (d) => d.body.replace(/^status:.*$/m, "");
export function checkDecisions(all, against = null) {
  const e = [];
  const bad = (code, where, text) => e.push({ code, where, text });
  const seen = new Map(), replaced = new Map(), byKey = new Map(all.map((d) => [d.id, d]));
  for (const d of all) {
    if (!d.id) { bad("dec_shape", d.file, "нет шапки или id"); continue; }
    if (d.version === null) bad("dec_version", d.file, "нет версии: ссылаться на решение нельзя");
    if (!STATUSES.includes(d.status)) bad("dec_shape", d.file, `status: ${STATUSES.join(" | ")}`);
    if (seen.has(d.id)) bad("dec_parallel", d.id, `${seen.get(d.id).file} и ${d.file}: ${seen.get(d.id).version === d.version ? `две правки одной версии ${d.version}` : "два файла одного решения"}`);
    else seen.set(d.id, d);
    if (d.replaces) {
      const id = String(d.replaces).split("@")[0], old = byKey.get(id);
      if (id !== d.id) {
        if (!old) bad("dec_replaced", d.id, `заменяет ${d.replaces}, а такого решения нет`);
        else if (d.status === "действует" && old.status !== "заменено") bad("dec_replaced", id, `заменено решением ${d.id}, а статус «${old.status}»`);
        if (replaced.has(id)) bad("dec_parallel", id, `его заменяют сразу ${replaced.get(id)} и ${d.id}`);
        replaced.set(id, d.id);
      }
    }
  }
  for (const d of all) if (d.id && d.status === "заменено" && !replaced.has(d.id)) bad("dec_replaced", d.id, "заменено, а чем - не сказано ни в одном решении (replaces)");
  if (against) for (const d of all) {
    const o = against.find((x) => x.id === d.id);
    if (d.id && o && o.version === d.version && core(o) !== core(d)) bad("dec_parallel", d.id, `версия ${d.version} в двух местах разная: вторую правку пересчитай от первой и подними версию`);
    else if (d.id && o && o.version > d.version) bad("dec_parallel", d.id, `здесь версия ${d.version}, там уже ${o.version}: пересчитай от неё`);
    const id = d.replaces && String(d.replaces).split("@")[0], other = id && id !== d.id && against.find((x) => x.id !== d.id && x.id !== id && x.replaces && String(x.replaces).split("@")[0] === id);
    if (other) bad("dec_parallel", id, `его заменяют и ${d.id}, и ${other.id}`);
  }
  return e;
}

// ---------- Командная строка ----------
function main(argv) {
  const opt = {}, pos = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--json") opt.json = true;
    else if (argv[i].startsWith("--")) {
      const k = argv[i].slice(2);
      if (!["order", "hot", "decisions", "plan", "against"].includes(k)) throw new Error(`не знаю ключ --${k}`);
      if (argv[i + 1] === undefined || argv[i + 1].startsWith("--")) throw new Error(`--${k}: нужен путь`);
      opt[k] = argv[++i];
    }
    else pos.push(argv[i]);
  }
  const read = (f) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch (x) { throw new Error(`${basename(String(f))}: ${x.message}`); } };
  const need = (n, how) => { if (pos.length !== n + 1) throw new Error(how); };
  const say = (data, text) => console.log(opt.json ? JSON.stringify(data, null, 2) : text);
  const rows = (r) => [...r.errors.map((x) => `${x.code} · ${x.where} · ${x.text}`), ...r.warnings.map((x) => `к сведению · ${x.where} · ${x.text}`), ...r.notes.map((x) => `не проверено · ${x}`)];
  const order = opt.order ? readOrder(read(opt.order)) : null;
  switch (pos[0]) {
    case "check": {
      need(1, "check <план> [--order <заказ>] [--decisions <папка>]");
      const r = check(read(pos[1]), { order, decisions: opt.decisions ? readDecisions(opt.decisions) : null });
      say(r, [...rows(r), r.errors.length ? `замечаний: ${r.errors.length}` : "план годен"].join("\n"));
      return r.errors.length ? 1 : 0;
    }
    case "report": {
      need(1, "report <план> [--order <заказ>] [--hot <файл>]");
      const plan = read(pos[1]), r = check(plan, { order });
      if (r.errors.length) { say(r, [...rows(r), "сначала исправь план: считать по нему нельзя"].join("\n")); return 1; }
      const out = report(plan, { order, hot: opt.hot ? read(opt.hot) : HOT });
      say(out.data, out.text + (opt.hot ? "" : "\n\nГорячие пути - снимок из программы (миграция 0109); другой список - --hot."));
      return 0;
    }
    case "diff": {
      need(2, "diff <заказ1> <заказ2> [--plan <план>]");
      const plan = opt.plan ? read(opt.plan) : null;
      if (plan && shape(plan).length) throw new Error("план не той формы: сначала check");
      const d = diffOrders(readOrder(read(pos[1])), readOrder(read(pos[2])), plan);
      const part = (n, x) => [...(x.added.length ? [`${n} добавлены: ${x.added.join(", ")}`] : []), ...x.changed.map((c) => `${n} изменён ${c.id}: ${c.fields.join(", ")}`), ...(x.removed.length ? [`${n} убраны: ${x.removed.join(", ")}`] : [])];
      const miss = d.notes.map((x) => `не проверено · ${x}`);
      say(d, d.equal ? [d.notes.length ? "в сравнённом отличий нет" : "отличий нет", ...miss].join("\n") : [...miss, ...part("процессы", d.processes), ...part("сценарии", d.scenarios), ...(d.fields.length ? [`поля заказа: ${d.fields.join(", ")}`] : []),
        ...(d.plan ? [`задеты пункты: ${d.plan.direct.join(", ") || "нет"}`, `ждут их: ${d.plan.after.join(", ") || "нет"}`, `перечитать (новая версия процесса или итог, обещание прежнее): ${d.plan.reread.join(", ") || "нет"}`, `новые сценарии без покрытия: ${d.plan.uncovered.join(", ") || "нет"}`] : [])].join("\n"));
      return d.equal && !d.notes.length ? 0 : 1;
    }
    case "decisions": {
      need(1, "decisions <папка> [--against <папка>]");
      const all = readDecisions(pos[1]), e = checkDecisions(all, opt.against ? readDecisions(opt.against) : null);
      const brief = all.map(({ body, ...d }) => d);
      say({ decisions: brief, errors: e }, [...brief.map((d) => `${d.id ?? d.file}@${d.version ?? "?"} · ${d.status ?? "?"} · ${[].concat(d.products ?? []).join(", ")} · ${d.title ?? ""}`),
        ...e.map((x) => `${x.code} · ${x.where} · ${x.text}`)].join("\n"));
      return e.length ? 1 : 0;
    }
    default: throw new Error("команды: check, report, diff, decisions");
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (x) { console.error(`не прочитал: ${x.message}`); process.exitCode = 2; }
}
