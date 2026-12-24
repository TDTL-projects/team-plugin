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
