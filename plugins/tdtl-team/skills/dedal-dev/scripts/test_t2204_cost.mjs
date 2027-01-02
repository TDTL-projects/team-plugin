// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t2204_cost.mjs
// T-2204: кэш ведущей сессии в строке «сессия» и правило прибавки для треда. Спека — specs/T-2204/spec.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { main } from "./run-usage.mjs";

const skill = (f) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", f), "utf8");
const cost = skill("cost.md"), thread = skill("refs/thread-cost.md");
const at = (hm) => `2027-01-02T${hm}:00.000Z`;
const rec = (o) => JSON.stringify(o);
// запись кэша 5 минут и 1 час: usage несёт и сумму, и разбивку
const u = (inp, read, w5, w1, out = 10) => ({ input_tokens: inp, output_tokens: out, cache_read_input_tokens: read,
  cache_creation_input_tokens: w5 + w1, cache_creation: { ephemeral_5m_input_tokens: w5, ephemeral_1h_input_tokens: w1 } });
const ans = (hm, id, usage, more = {}) => rec({ type: "assistant", timestamp: at(hm), message: { id, model: "claude-opus-5-6", usage, content: [] }, ...more });
const file = (lines, role) => {
  const f = join(mkdtempSync(join(tmpdir(), "ru-2204-")), "s.jsonl");
  writeFileSync(f, lines.join("\n") + "\n");
  if (role) {
    const dir = join(f.replace(/\.jsonl$/, ""), "subagents");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "agent-r1.jsonl"), role.join("\n") + "\n");
    writeFileSync(join(dir, "agent-r1.meta.json"), JSON.stringify({ agentType: "tdtl-team:reviewer" }));
  }
  return f;
};
const run = (...argv) => {
  const out = [];
  const { log, error } = console;
  console.log = (s) => out.push(String(s));
  console.error = () => {};
  try { assert.equal(main(argv), 0); } finally { console.log = log; console.error = error; }
  return JSON.parse(out[0]);
};
const cache = (r) => [r.tokens_cache_read, r.tokens_cache_write];

test("T-2204 AC-2: чтение и запись кэша (5 минут и 1 час) — один раз на ответ, tokens_in по-прежнему вместе с кэшем", () => {
  const f = file([ans("08:00", "m1", u(1, 100, 20, 300)), ans("08:00", "m1", u(1, 100, 20, 300)), ans("08:10", "m2", u(2, 1000, 0, 4000))]);
  const r = run(f);
  assert.deepEqual(cache(r), [1100, 4320]);
  assert.equal(r.tokens_in, 3 + 1100 + 4320);
});

test("T-2204 AC-2: с --since — только с начала запуска, граница включительно", () => {
  const f = file([ans("08:00", "m1", u(1, 100, 20, 300)), ans("09:00", "m2", u(2, 1000, 50, 0)), ans("09:10", "m3", u(2, 7, 0, 3))]);
  assert.deepEqual(cache(run("--since", at("09:00"), f)), [1007, 53]);
});

test("T-2204 AC-2: кэш ролей в строку «сессия» не входит, в строках ролей полей кэша нет", () => {
  const f = file([ans("09:00", "m1", u(1, 100, 20, 0)), ans("09:05", "side", u(1, 5000, 0, 5000), { isSidechain: true })],
    [ans("09:06", "role", u(1, 90000, 90000, 0), { isSidechain: true })]);
  const r = run("--since", at("08:30"), f);
  assert.deepEqual(cache(r), [100, 20]);
  assert.equal(r.roles.length, 1);
  assert.ok(!("tokens_cache_read" in r.roles[0]) && !("tokens_cache_write" in r.roles[0]));
});

test("T-2204 AC-2: ответов ведущей нет — полей кэша нет, а не ноль; кэша в ответе не было — ноль", () => {
  const f = file([ans("08:00", "m1", u(1, 100, 20, 0))]);
  for (const argv of [["--since", at("09:00"), f], ["--since", "не дата", f], ["--since", at("09:00"), "/нет/такой.jsonl"], ["/нет/такой.jsonl"],
    [file([rec({ type: "user", timestamp: at("08:00"), message: { role: "user", content: "x" } })])]]) {
    const r = run(...argv);
    assert.ok(!("tokens_cache_read" in r) && !("tokens_cache_write" in r), JSON.stringify(argv));
  }
  assert.deepEqual(cache(run(file([ans("08:00", "m1", { input_tokens: 5, output_tokens: 1 })]))), [0, 0]);
});

const has = (t, ...marks) => { for (const m of marks) assert.ok(t.includes(m), `нет «${m}»`); };
const rule = (t) => {
  has(t, "`get_session` без аргументов", "`external_metadata.usage`", "`cost_usd`", "`cache_read_tokens`", "`cache_write_tokens`");
  const line = (m) => t.split("\n").find((x) => x.includes(m)) ?? assert.fail(`нет строки «${m}»`);
  has(line("**Первая запись за сессию**"), "`role: сессия`", "`reason` «thread»", "с `session_id`", "`tokens_cache_read`", "`tokens_cache_write`");
  has(line("**Второй раз за сессию"), "только прибавка", "новым `run_key`", "без `session_id`", "разность с прошлой записью", "конец прошлой записи", "не раньше чем за сутки до конца");
  has(line("**Прошлый итог**"), "строкой в журнале задачи");
};
test("T-2204 AC-3: тред пишет цену и кэш из get_session, вторая запись — прибавка новым ключом без session_id", () => {
  assert.match(cost, /Тред проекта[^\n]*`refs\/thread-cost\.md`/);
  rule(thread);
  for (const m of ["`reason` «thread»", "с `session_id`", "новым `run_key`", "без `session_id`", "разность с прошлой записью", "не раньше чем за сутки до конца", "строкой в журнале задачи"])
    assert.throws(() => rule(thread.replaceAll(m, "")), `проверка не видит пропажи «${m}»`);
});
