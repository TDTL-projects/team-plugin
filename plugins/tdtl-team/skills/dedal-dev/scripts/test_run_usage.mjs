// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_*.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { projectDir, latestJsonl, latestAnyJsonl, summarize, main } from "./run-usage.mjs";

const rec = (o) => JSON.stringify(o);
const usage = (i, o, cr = 0, cc = 0) => ({ input_tokens: i, output_tokens: o, cache_read_input_tokens: cr, cache_creation_input_tokens: cc });

test("папка проекта: «/» и «.» — в «-»", () => {
  assert.equal(projectDir("/home/user/tl-pm-demo", "/b"), join("/b", "projects", "-home-user-tl-pm-demo"));
  assert.equal(projectDir("/home/u/my.app", "/b"), join("/b", "projects", "-home-u-my-app"));
});

test("сумма: usage один раз на message.id, вызовы инструментов, время, модель", () => {
  const text = [
    rec({ type: "user", timestamp: "2026-11-27T10:00:00.000Z", message: { role: "user", content: "привет" } }),
    // один ответ модели — две записи с тем же id и той же usage
    rec({ type: "assistant", timestamp: "2026-11-27T10:00:05.000Z", message: { id: "m1", model: "claude-opus-5-5", usage: usage(2, 300, 1000, 500), content: [{ type: "text", text: "…" }] } }),
    rec({ type: "assistant", timestamp: "2026-11-27T10:00:06.000Z", message: { id: "m1", model: "claude-opus-5-5", usage: usage(2, 300, 1000, 500), content: [{ type: "tool_use", id: "t1", name: "Bash" }] } }),
    rec({ type: "assistant", timestamp: "2026-11-27T10:01:00.000Z", message: { id: "m2", model: "claude-opus-5-5", usage: usage(1, 100), content: [{ type: "tool_use", id: "t2" }, { type: "tool_use", id: "t3" }] } }),
    // субагент в том же файле — не считаем
    rec({ type: "assistant", isSidechain: true, timestamp: "2026-11-27T11:00:00.000Z", message: { id: "s1", model: "claude-sonnet-5-5", usage: usage(9, 9999), content: [{ type: "tool_use", id: "t9" }] } }),
    "не json",
    "",
    rec({ type: "system", timestamp: "2026-11-27T10:05:00.000Z" }),
  ].join("\n");
  assert.deepEqual(summarize(text), {
    tokens_in: 2 + 1000 + 500 + 1, tokens_out: 400, tokens_total: 1503 + 400, tool_calls: 3,
    started_at: "2026-11-27T10:00:00.000Z", ended_at: "2026-11-27T10:05:00.000Z", model: "claude-opus-5-5",
  });
});

test("пустая расшифровка — {}", () => {
  assert.deepEqual(summarize(""), {});
  assert.deepEqual(summarize("мусор\n{}\n"), {});
});

test("самый свежий .jsonl; нет папки — null", () => {
  const dir = mkdtempSync(join(tmpdir(), "run-usage-"));
  writeFileSync(join(dir, "old.jsonl"), "");
  writeFileSync(join(dir, "new.jsonl"), "");
  writeFileSync(join(dir, "notes.txt"), "");
  utimesSync(join(dir, "old.jsonl"), new Date("2026-01-01"), new Date("2026-01-01"));
  utimesSync(join(dir, "new.jsonl"), new Date("2026-11-27"), new Date("2026-11-27"));
  assert.equal(latestJsonl(dir), join(dir, "new.jsonl"));
  assert.equal(latestJsonl(join(dir, "нет")), null);
});

test("нет файла — печатает {} и код 0", () => {
  const out = [];
  const log = console.log;
  console.log = (s) => out.push(String(s));
  try { assert.equal(main([join(tmpdir(), "нет-такой-расшифровки.jsonl")]), 0); } finally { console.log = log; }
  assert.deepEqual(out, ["{}"]);
});

test("T-0814: latestAnyJsonl — самый свежий во всех папках проектов, без subagents", () => {
  const base = mkdtempSync(join(tmpdir(), "ru-any-"));
  const a = join(base, "projects", "-home-user"), b = join(base, "projects", "-home-user-app");
  mkdirSync(join(a, "s1", "subagents"), { recursive: true });
  mkdirSync(b, { recursive: true });
  writeFileSync(join(a, "s1.jsonl"), "{}\n");
  writeFileSync(join(b, "old.jsonl"), "{}\n");
  writeFileSync(join(a, "s1", "subagents", "agent-x.jsonl"), "{}\n");
  const now = Date.now() / 1000;
  utimesSync(join(b, "old.jsonl"), now - 100, now - 100);
  utimesSync(join(a, "s1.jsonl"), now - 10, now - 10);
  utimesSync(join(a, "s1", "subagents", "agent-x.jsonl"), now, now);
  assert.equal(latestAnyJsonl(base), join(a, "s1.jsonl"));
  assert.equal(latestAnyJsonl(join(base, "нет")), null);
});

test("T-0814: обычный файл в папке projects не роняет поиск", () => {
  const base = mkdtempSync(join(tmpdir(), "ru-ds-"));
  mkdirSync(join(base, "projects", "-p"), { recursive: true });
  writeFileSync(join(base, "projects", ".DS_Store"), "x");
  writeFileSync(join(base, "projects", "-p", "a.jsonl"), "{}\n");
  assert.equal(latestAnyJsonl(base), join(base, "projects", "-p", "a.jsonl"));
});

// T-0814 доделка: цена из расшифровки — ведущая сессия и субагенты, по PRICES.
import { priceOf, sessionCost, PRICES } from "./run-usage.mjs";

test("цена ответа: ввод, вывод, чтение кэша, запись 5 минут и час", () => {
  // Opus 5.5: 1 млн чтения кэша = 0,2; 1 млн вывода = 20; запись 5 мин 1 млн = 5; запись час 1 млн = 8
  assert.equal(priceOf("claude-opus-5-5", { input_tokens: 0, output_tokens: 1e6, cache_read_input_tokens: 1e6, cache_creation_input_tokens: 2e6,
    cache_creation: { ephemeral_5m_input_tokens: 1e6, ephemeral_1h_input_tokens: 1e6 } }), 0.2 + 20 + 5 + 8);
  // без разбивки по сроку — запись считается как 5 минут
  assert.equal(priceOf("claude-sonnet-5-5", usage(1e6, 0, 0, 1e6)), 2 + 2.5);
  assert.equal(priceOf("claude-opus-5-5[1m]", usage(1e6, 0)), 4);
  assert.equal(priceOf("claude-neizvestnaya", usage(1, 1)), null);
  assert.deepEqual(Object.keys(PRICES).sort(), ["claude-fable-5-2", "claude-haiku-5-5", "claude-opus-5-5", "claude-opus-5-6", "claude-sonnet-5-5", "claude-sonnet-5-6"]);
});

test("Haiku 5.5: запрос длиннее 100 тыс. токенов — по высокой цене", () => {
  assert.equal(priceOf("claude-haiku-5-5", usage(100_000, 0)), 0.01);
  assert.equal(priceOf("claude-haiku-5-5", usage(200_000, 0)), 0.1);
});

test("цена сессии: субагенты считаются, ответ один раз на message.id, служебные пропускаются", () => {
  const lead = [
    rec({ type: "assistant", message: { id: "m1", model: "claude-opus-5-5", usage: usage(0, 1e6) } }),
    rec({ type: "assistant", message: { id: "m1", model: "claude-opus-5-5", usage: usage(0, 1e6) } }),
    rec({ type: "assistant", message: { id: "x", model: "<synthetic>", usage: usage(0, 0) } }),
  ].join("\n");
  const sub = rec({ type: "assistant", isSidechain: true, message: { id: "s1", model: "claude-sonnet-5-5", usage: usage(0, 1e6) } });
  assert.equal(sessionCost([lead, sub]), 30);
  assert.equal(sessionCost([""]), null);
  assert.equal(sessionCost([lead, rec({ type: "assistant", message: { id: "z", model: "claude-novaya", usage: usage(1, 1) } })]), null);
});

test("main: cost_usd вместе с субагентами из <сессия>/subagents/", () => {
  const dir = mkdtempSync(join(tmpdir(), "ru-cost-"));
  const f = join(dir, "s1.jsonl");
  writeFileSync(f, rec({ type: "assistant", timestamp: "2026-11-28T10:00:00.000Z", message: { id: "m1", model: "claude-sonnet-5-5", usage: usage(0, 1e6) } }) + "\n");
  mkdirSync(join(dir, "s1", "subagents"), { recursive: true });
  writeFileSync(join(dir, "s1", "subagents", "agent-a.jsonl"), rec({ type: "assistant", isSidechain: true, message: { id: "a1", model: "claude-opus-5-5", usage: usage(0, 1e6) } }) + "\n");
  const out = [];
  const log = console.log;
  console.log = (s) => out.push(String(s));
  try { main([f]); } finally { console.log = log; }
  const r = JSON.parse(out[0]);
  assert.equal(r.cost_usd, 30);
  assert.equal(r.tokens_out, 1e6); // токены — только ведущая сессия, как раньше
});

test("--since: два запуска в одной сессии — цена только своего запуска", () => {
  const a = rec({ type: "assistant", timestamp: "2026-11-28T09:00:00.000Z", message: { id: "m1", model: "claude-sonnet-5-5", usage: usage(0, 1e6) } });
  const b = rec({ type: "assistant", timestamp: "2026-11-28T12:00:00.000Z", message: { id: "m2", model: "claude-sonnet-5-5", usage: usage(0, 2e6) } });
  const sub = rec({ type: "assistant", isSidechain: true, timestamp: "2026-11-28T08:00:00.000Z", message: { id: "s1", model: "claude-sonnet-5-5", usage: usage(0, 1e6) } });
  assert.equal(sessionCost([a + "\n" + b, sub]), 40);
  assert.equal(sessionCost([a + "\n" + b, sub], "2026-11-28T11:00:00Z"), 20);
  assert.equal(sessionCost([a], "2026-11-28T11:00:00Z"), null);
  const dir = mkdtempSync(join(tmpdir(), "ru-since-"));
  const f = join(dir, "s.jsonl");
  writeFileSync(f, a + "\n" + b + "\n");
  const out = [];
  const log = console.log;
  console.log = (s) => out.push(String(s));
  try { main(["--since", "2026-11-28T11:00:00Z", f]); } finally { console.log = log; }
  assert.equal(JSON.parse(out[0]).cost_usd, 20);
});

test("fast, многошаговый ответ, разбивка записи в кэш с нулями", () => {
  assert.equal(priceOf("claude-opus-5-5", { ...usage(1, 1), speed: "fast" }), null);
  assert.equal(priceOf("claude-opus-5-5", { ...usage(1e6, 0), speed: "standard" }), 4);
  assert.equal(priceOf("claude-opus-5-5", { ...usage(1, 1), iterations: [{}, {}] }), null);
  assert.equal(priceOf("claude-sonnet-5-5", { ...usage(0, 0, 0, 1e6), cache_creation: { ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 0 } }), 2.5);
});

test("кривой или пустой --since — без цены, а не цена всей сессии", () => {
  const a = rec({ type: "assistant", timestamp: "2026-11-28T09:00:00.000Z", message: { id: "m1", model: "claude-sonnet-5-5", usage: usage(0, 1e6) } });
  assert.equal(sessionCost([a], "вчера"), null);
  assert.equal(sessionCost([a], ""), null);
});

// T-1593: с 22.12.2026 Дедал работает на 5.6, а таблица их не знала — 53 сессии подряд остались без цены
import { unpriced } from "./run-usage.mjs";

test("T-1593 AC-1: Opus 5.6 и Sonnet 5.6 с ценой — ввод, вывод, чтение и запись кэша", () => {
  const all = { ...usage(1e6, 1e6, 1e6, 2e6), cache_creation: { ephemeral_5m_input_tokens: 1e6, ephemeral_1h_input_tokens: 1e6 } };
  assert.equal(priceOf("claude-opus-5-6", all), 4 + 20 + 0.2 + 5 + 8);
  assert.equal(priceOf("claude-sonnet-5-6", all), 2 + 10 + 0.1 + 2.5 + 4);
});

test("T-1593 AC-2: модели нет в таблице — цены нет, а её имя видно в stderr, не в JSON", () => {
  const dir = mkdtempSync(join(tmpdir(), "ru-unpriced-"));
  const f = join(dir, "s.jsonl");
  const at = "2026-12-24T10:00:00.000Z";
  writeFileSync(f, [rec({ type: "assistant", timestamp: at, message: { id: "m1", model: "claude-opus-5-6", usage: usage(1, 1) } }),
    rec({ type: "assistant", timestamp: at, message: { id: "m2", model: "claude-novaya-9[1m]", usage: usage(1, 1) } })].join("\n"));
  const out = [], err = [];
  const { log, error } = console;
  console.log = (s) => out.push(String(s));
  console.error = (s) => err.push(String(s));
  try { main(["--since", "2026-12-24T09:00:00Z", f]); } finally { console.log = log; console.error = error; }
  const r = JSON.parse(out[0]);
  assert.equal("cost_usd" in r, false);
  assert.equal(out.length, 1);
  assert.equal(err.length, 1);
  assert.match(err[0], /claude-novaya-9$/);
  assert.deepEqual(unpriced([rec({ type: "assistant", message: { id: "m", model: "claude-opus-5-6", usage: usage(1, 1) } })]), []);
});

test("T-1593 AC-2: ответ без имени модели назван «(без имени)»", () => {
  assert.deepEqual(unpriced([rec({ type: "assistant", message: { id: "m", usage: usage(1, 1) } })]), ["(без имени)"]);
});

test("T-1593 AC-3: cost.md говорит, куда писать строку «цены нет»", () => {
  const md = readFileSync(new URL("../cost.md", import.meta.url), "utf8");
  assert.match(md, /«цены нет:[^»]*» — в `dev_run` её не передаёшь, пишешь в запись конца запуска/);
});

// T-1603: с --since строка «сессия» — только с начала задачи (в одной сессии бывает несколько задач), а без цены названа причина.
// Спека — specs/T-1603/spec.md. Расшифровки выдуманные.
const T1603_SINCE = "2026-12-29T14:00:00+05:00"; // = 09:00Z: граница сравнивается по времени, а не по строке
const T1603_SPENT = ["tokens_in", "tokens_out", "tokens_total", "tool_calls", "model", "started_at", "ended_at"];
const t1603at = (hm) => `2026-12-29T${hm}.000Z`;
const t1603a = (hm, id, model, u, ...tools) => rec({ type: "assistant", ...(hm ? { timestamp: t1603at(hm) } : {}),
  message: { id, model, usage: u, content: tools.map((t) => ({ type: "tool_use", id: t })) } });
const t1603user = (hm) => rec({ type: "user", timestamp: t1603at(hm), message: { role: "user", content: "дальше" } });
const t1603file = (lines) => {
  const f = join(mkdtempSync(join(tmpdir(), "ru-1603-")), "s.jsonl");
  writeFileSync(f, lines.join("\n") + "\n");
  return f;
};
const t1603role = (file, id, agentType, lines) => {
  const dir = join(file.replace(/\.jsonl$/, ""), "subagents");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `agent-${id}.jsonl`), lines.join("\n") + "\n");
  writeFileSync(join(dir, `agent-${id}.meta.json`), JSON.stringify({ agentType }));
};
const t1603run = (argv) => {
  const out = [];
  const { log, error } = console;
  console.log = (s) => out.push(String(s));
  console.error = () => {};
  try { assert.equal(main(argv), 0); } finally { console.log = log; console.error = error; }
  assert.equal(out.length, 1);
  return JSON.parse(out[0]);
};
const t1603pick = (r, keys) => Object.fromEntries(keys.filter((k) => k in r).map((k) => [k, r[k]]));
// две задачи подряд: первая с 08:00 (Opus), вторая с 09:00 (Sonnet); первый ответ второй задачи — ровно на границе
const t1603first = () => [
  t1603user("08:00:00"),
  t1603a("08:00:10", "m1", "claude-opus-5-5", usage(10_000, 100_000, 1_000_000, 500_000), "a"),
  t1603a("08:00:11", "m1", "claude-opus-5-5", usage(10_000, 100_000, 1_000_000, 500_000), "b"),
  t1603a("08:10:00", "m2", "claude-opus-5-5", usage(20_000, 200_000), "c"),
  t1603a("08:20:00", "m3", "claude-opus-5-5", usage(30_000, 300_000)),
];
const t1603second = () => [
  t1603a("09:00:00", "m4", "claude-sonnet-5-5", usage(1000, 40_000, 2_000_000, 300_000)),
  t1603a("09:00:06", "m4", "claude-sonnet-5-5", usage(1000, 40_000, 2_000_000, 300_000), "d"),
  t1603a("09:30:00", "m5", "claude-sonnet-5-5", usage(2000, 60_000), "e"),
  rec({ type: "system", timestamp: t1603at("09:31:00") }),
];
const T1603_SECOND = { tokens_in: 2_303_000, tokens_out: 100_000, tokens_total: 2_403_000, tool_calls: 2, model: "claude-sonnet-5-5",
  started_at: t1603at("09:00:00"), ended_at: t1603at("09:31:00") };
const T1603_WHOLE = { tokens_in: 3_863_000, tokens_out: 700_000, tokens_total: 4_563_000, tool_calls: 5, model: "claude-opus-5-5",
  started_at: t1603at("08:00:00"), ended_at: t1603at("09:31:00") };

test("T-1603 AC-1: с --since токены, вызовы, модель, начало и конец — только по записям с начала задачи, граница та же, что у цены", () => {
  const f = t1603file([...t1603first(), ...t1603second(),
    // без отметки времени — в цену после --since не идёт, значит и в токены не идёт
    t1603a(null, "nt", "claude-sonnet-5-5", usage(7, 7_000_000), "z"),
    // запись субагента в том же файле: в цене есть, в токенах строки «сессия» нет
    rec({ type: "assistant", isSidechain: true, timestamp: t1603at("09:10:00"), message: { id: "s1", model: "claude-sonnet-5-5", usage: usage(0, 1_000_000), content: [{ type: "tool_use", id: "s" }] } })]);
  const r = t1603run(["--since", T1603_SINCE, f]);
  assert.deepEqual(t1603pick(r, T1603_SPENT), T1603_SECOND);
  assert.equal(r.cost_usd, 11.956);
});

test("T-1603 AC-2: две задачи в одной сессии — сумма их токенов и вызовов равна всей сессии", () => {
  // граница между ответами; у скрипта нет верхней границы, поэтому отчёт первой задачи — по расшифровке, обрезанной на границе
  const first = t1603run(["--since", t1603at("08:00:00"), t1603file(t1603first())]);
  const second = t1603run(["--since", T1603_SINCE, t1603file([...t1603first(), ...t1603second()])]);
  const sum = (k) => first[k] + second[k];
  for (const k of ["tokens_in", "tokens_out", "tokens_total", "tool_calls"]) assert.equal(sum(k), T1603_WHOLE[k], k);
});

test("T-1603 AC-3: граница посреди ответа из нескольких строк — во второй задаче он посчитан один раз, как в цене", () => {
  const split = (hm, ...tools) => t1603a(hm, "split", "claude-sonnet-5-5", usage(3000, 5000), ...tools);
  const f = t1603file([
    t1603a("08:30:00", "m0", "claude-sonnet-5-5", usage(100_000, 200_000), "p"),
    split("08:59:59", "x"), split("09:00:01", "y"), split("09:00:02"),
    t1603a("09:10:00", "m9", "claude-sonnet-5-5", usage(1000, 2000)),
  ]);
  const r = t1603run(["--since", T1603_SINCE, f]);
  assert.deepEqual(t1603pick(r, ["tokens_in", "tokens_out", "tokens_total", "tool_calls", "started_at", "ended_at"]),
    { tokens_in: 4000, tokens_out: 7000, tokens_total: 11_000, tool_calls: 1, started_at: t1603at("09:00:01"), ended_at: t1603at("09:10:00") });
  assert.equal(r.cost_usd, 0.078);
});

test("T-1603 AC-4: без --since вывод прежний; после начала записей нет или --since не читается — токенов и времени нет, причина названа", () => {
  const f = t1603file([...t1603first(), ...t1603second()]);
  const old = t1603run([f]);
  assert.deepEqual(t1603pick(old, T1603_SPENT), T1603_WHOLE);
  for (const k of ["no_price_reason", "roles", "roles_error"]) assert.equal(k in old, false, `без --since появилось ${k}`);
  const unknown = t1603run([t1603file([t1603a("08:00:00", "m", "claude-novaya-9", usage(1, 1))])]);
  assert.equal("cost_usd" in unknown, false);
  assert.equal("no_price_reason" in unknown, false);

  const empty = t1603run(["--since", t1603at("10:00:00"), f]);
  assert.deepEqual(t1603pick(empty, [...T1603_SPENT, "cost_usd"]), {});
  assert.equal(empty.no_price_reason, "расход не посчитан");
  assert.deepEqual(empty.roles, []);

  for (const argv of [["--since", "вчера", f], ["--since", "", f], [f, "--since"]]) {
    const r = t1603run(argv);
    assert.deepEqual(t1603pick(r, [...T1603_SPENT, "cost_usd", "roles"]), {}, JSON.stringify(argv));
    assert.equal(r.no_price_reason, "расход не посчитан", JSON.stringify(argv));
  }

  // после начала есть записи, но ни одного ответа модели: null в dev_run не принимается — поля с ним нет
  const silent = t1603run(["--since", T1603_SINCE, t1603file([...t1603first(), t1603user("09:05:00")])]);
  assert.equal(silent.no_price_reason, "расход не посчитан");
  assert.deepEqual(Object.keys(silent).filter((k) => silent[k] === null), []);
});

test("T-1603 AC-5: нет цены — no_price_reason одним из трёх значений dev_run; есть цена — поля нет", () => {
  const since = ["--since", T1603_SINCE];
  const one = (model, u) => t1603a("09:05:00", "m", model, u);
  const noPrice = (argv, reason, what) => {
    const r = t1603run(argv);
    assert.equal("cost_usd" in r, false, what);
    assert.equal(r.no_price_reason, reason, what);
    return r;
  };

  noPrice([...since, join(tmpdir(), "нет-такой-расшифровки-1603.jsonl")], "среда не отдала расход", "файла нет");
  const prev = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = mkdtempSync(join(tmpdir(), "ru-1603-none-"));
  try { noPrice(since, "среда не отдала расход", "расшифровок нет вовсе"); }
  finally { if (prev === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = prev; }

  const lead = noPrice([...since, t1603file([one("claude-novaya-9", usage(1, 2))])], "нет цены модели", "модель ведущего");
  assert.equal(lead.tokens_total, 3); // токены есть и без цены
  const withRole = t1603file([one("claude-sonnet-5-5", usage(1, 1))]);
  t1603role(withRole, "n", "tdtl-team:reviewer", [t1603a("09:06:00", "r", "claude-novaya-9", usage(1, 1))]);
  noPrice([...since, withRole], "нет цены модели", "модель роли");

  noPrice([...since, t1603file([one("claude-sonnet-5-5", { ...usage(1, 1), speed: "fast" })])], "расход не посчитан", "fast");
  noPrice([...since, t1603file([one("claude-sonnet-5-5", { ...usage(1, 1), iterations: [{}, {}] })])], "расход не посчитан", "многошаговый ответ");

  const priced = t1603run([...since, t1603file([
    t1603a("08:00:00", "old", "claude-novaya-9", usage(1, 1)), // чужая задача без цены своей не мешает
    one("claude-sonnet-5-5", usage(0, 1_000_000))])]);
  assert.equal(priced.cost_usd, 10);
  assert.equal("no_price_reason" in priced, false);
});

test("T-1603 AC-6: строки ролей и цена прежние; у ведущего после начала записей нет — они всё равно в выводе, причины нет", () => {
  const f = t1603file([t1603a("08:00:00", "lead", "claude-sonnet-5-5", usage(0, 1_000_000))]);
  t1603role(f, "old", "tdtl-team:reviewer", [t1603a("08:00:00", "o1", "claude-opus-5-5", usage(0, 1_000_000))]);
  // роль начата до задачи: строки нет, но ответы после начала в цене — как было
  t1603role(f, "over", "tdtl-team:dev-executor", [t1603a("08:50:00", "v1", "claude-sonnet-5-5", usage(0, 1_000_000)),
    t1603a("09:20:00", "v2", "claude-sonnet-5-5", usage(0, 3_000_000))]);
  // запись роли без отметки времени в её строке считалась и считается
  t1603role(f, "new", "tdtl-team:reviewer", [t1603a("09:05:00", "n1", "claude-opus-5-5", usage(0, 1_000_000), "t"),
    t1603a("09:07:00", "n2", "claude-opus-5-5", usage(0, 2_000_000)), t1603a(null, "n3", "claude-opus-5-5", usage(5, 7))]);
  const r = t1603run(["--since", T1603_SINCE, f]);
  assert.equal(r.cost_usd, 90);
  assert.deepEqual(r.roles, [{ role: "ревьюер", agent: "tdtl-team:reviewer", model: "claude-opus-5-5", tokens_in: 5, tokens_out: 3_000_007,
    tokens_total: 3_000_012, tool_calls: 1, started_at: t1603at("09:05:00"), ended_at: t1603at("09:07:00") }]);
  assert.equal("roles_error" in r, false);
  assert.equal("no_price_reason" in r, false);
  assert.deepEqual(t1603pick(r, T1603_SPENT), {});
});

test("T-1603 AC-7: cost.md — вывод с причиной передают в dev_run как есть, время ролей не по памяти", () => {
  const md = readFileSync(new URL("../cost.md", import.meta.url), "utf8");
  assert.match(md, /`no_price_reason`|причин/);
  assert.match(md, /нет `started_at` и `ended_at`[^.\n]*`date -u`[^\n]*?остальное[^.\n]*передаёшь как есть/i);
  assert.ok(md.split("\n").some((l) => /врем[^.\n]{0,40}рол|рол[^.\n]{0,40}врем/i.test(l) && /--roles/.test(l) && /date -u/.test(l) && /по памяти/.test(l)),
    "нет строки: время ролей — из run-usage.mjs --roles или date -u, не по памяти");
});
