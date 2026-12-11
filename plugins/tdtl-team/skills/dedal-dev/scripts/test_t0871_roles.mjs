// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_*.mjs
// T-0871: строки ролей в dev_run — скриптом из расшифровок субагентов (<сессия>/subagents/agent-*.jsonl и agent-*.meta.json
// с agentType), а не по памяти ведущей сессии; модель — та, на которой роль на самом деле отвечала. С 30.11 строк ролей нет ни у одной задачи.
// Подпись модели в коммитах ролей — check-commits.mjs. Второй родитель merge-коммита GitHub = голова базы PR — label-gate.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { roleRows, ROLE_OF, main as usageMain } from "./run-usage.mjs";
import { unsigned, main as commitsMain } from "./check-commits.mjs";
import { gate, LIGHT_CI } from "./label-gate.mjs";

const rec = (o) => JSON.stringify(o);
const usage = (i, o, cr = 0, cc = 0) => ({ input_tokens: i, output_tokens: o, cache_read_input_tokens: cr, cache_creation_input_tokens: cc });
const sub = (id, model, t0, t1) => [
  rec({ type: "user", isSidechain: true, agentId: id, timestamp: t0, message: { role: "user", content: "задача" } }),
  rec({ type: "assistant", isSidechain: true, agentId: id, timestamp: t0, message: { id: `${id}-1`, model, usage: usage(10, 100, 1000, 0), content: [{ type: "tool_use", id: `${id}-t1` }] } }),
  rec({ type: "assistant", isSidechain: true, agentId: id, timestamp: t1, message: { id: `${id}-2`, model, usage: usage(5, 50), content: [{ type: "text", text: "итог" }] } }),
].join("\n");

function session() {
  const base = mkdtempSync(join(tmpdir(), "dedal-roles-"));
  const dir = join(base, "projects", "-home-user");
  const sid = "11111111-2222-3333-4444-555555555555";
  mkdirSync(join(dir, sid, "subagents"), { recursive: true });
  const file = join(dir, `${sid}.jsonl`);
  writeFileSync(file, rec({ type: "assistant", timestamp: "2026-12-01T09:00:00.000Z", message: { id: "lead", model: "claude-sonnet-5-5", usage: usage(1, 1), content: [] } }));
  const put = (id, agentType, model, t0, t1) => {
    writeFileSync(join(dir, sid, "subagents", `agent-${id}.jsonl`), sub(id, model, t0, t1));
    writeFileSync(join(dir, sid, "subagents", `agent-${id}.meta.json`), JSON.stringify({ agentType, model: "opus", finished: true }));
  };
  return { base, file, put };
}

test("роли: агенты линии → роли dev_run; чужие агенты — не роль", () => {
  assert.equal(ROLE_OF["tdtl-team:spec-tests"], "тесты");
  assert.equal(ROLE_OF["tdtl-team:dev-executor"], "исполнитель");
  assert.equal(ROLE_OF["tdtl-team:reviewer"], "ревьюер");
  assert.equal(ROLE_OF["tdtl-team:dev-checker"], "проверяющий");
  assert.equal(ROLE_OF["tdtl-team:dev-tester"], "тестировщик");
  assert.equal(ROLE_OF["reviewer"], "ревьюер", "имя без плагина");
  assert.equal(ROLE_OF["Explore"], undefined);
});

test("строки ролей: по одной на вызов роли с начала запуска — модель из ответов, токены, вызовы, время; до --since и чужие — нет", () => {
  const s = session();
  s.put("a1", "tdtl-team:reviewer", "claude-opus-5-5", "2026-12-01T09:10:00.000Z", "2026-12-01T09:12:00.000Z");
  s.put("a2", "tdtl-team:dev-executor", "claude-sonnet-5-5", "2026-12-01T09:05:00.000Z", "2026-12-01T09:09:00.000Z");
  s.put("a3", "Explore", "claude-haiku-5-5", "2026-12-01T09:06:00.000Z", "2026-12-01T09:07:00.000Z");
  s.put("a0", "tdtl-team:reviewer", "claude-opus-5-5", "2026-12-01T08:00:00.000Z", "2026-12-01T08:02:00.000Z");   // прошлый запуск
  const rows = roleRows(s.file, "2026-12-01T09:00:00Z");
  assert.deepEqual(rows, [
    { role: "исполнитель", agent: "tdtl-team:dev-executor", model: "claude-sonnet-5-5", tokens_in: 1015, tokens_out: 150, tokens_total: 1165, tool_calls: 1,
      started_at: "2026-12-01T09:05:00.000Z", ended_at: "2026-12-01T09:09:00.000Z" },
    { role: "ревьюер", agent: "tdtl-team:reviewer", model: "claude-opus-5-5", tokens_in: 1015, tokens_out: 150, tokens_total: 1165, tool_calls: 1,
      started_at: "2026-12-01T09:10:00.000Z", ended_at: "2026-12-01T09:12:00.000Z" },
  ]);
});

test("--roles: печатает массив строк; нет субагентов или расшифровки — []", () => {
  const s = session();
  s.put("a1", "tdtl-team:spec-tests", "claude-opus-5-5", "2026-12-01T09:10:00.000Z", "2026-12-01T09:12:00.000Z");
  const out = [];
  const log = console.log;
  console.log = (x) => out.push(x);
  try {
    assert.equal(usageMain(["--roles", "--since", "2026-12-01T09:00:00Z", s.file]), 0);
    assert.equal(usageMain(["--roles", "--since", "2026-12-01T09:00:00Z", join(s.base, "нет.jsonl")]), 0);
  } finally { console.log = log; }
  const rows = JSON.parse(out[0]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].role, "тесты");
  assert.equal(rows[0].model, "claude-opus-5-5");
  assert.deepEqual(JSON.parse(out[1]), []);
});

const LOG = (commits) => commits.map(([sha, body]) => `${sha}\0${body}\x1e`).join("\n");

test("подпись модели: каждый коммит ветки — с Co-Authored-By и моделью Claude; без подписи — список", () => {
  const ok = "Правка\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n";
  const okSonnet = "Тесты\n\nCo-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>";
  assert.deepEqual(unsigned(LOG([["aaaaaaa1", ok], ["bbbbbbb2", okSonnet]])), []);
  assert.deepEqual(unsigned(LOG([["aaaaaaa1", ok], ["ccccccc3", "Правка без подписи\n"], ["ddddddd4", "Co-Authored-By: Someone <x@example.kz>\n"]])),
    ["ccccccc3", "ddddddd4"]);
  assert.deepEqual(unsigned(""), [], "нет коммитов — нечего проверять");
});

test("check-commits: код 0 всегда; без подписи — печатает их (учёт)", () => {
  const out = [];
  const log = console.log;
  console.log = (x) => out.push(String(x));
  try {
    assert.equal(commitsMain(LOG([["aaaaaaa1", "x\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"]])), 0);
    assert.equal(commitsMain(LOG([["ccccccc3", "x"]])), 0);   // T-1365 Х1: только сообщает
  } finally { console.log = log; }
  assert.match(out.join("\n"), /ccccccc3/);
});

const HEAD = "ea6b1ac0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6", BASE = "167761d0aaaabbbbccccddddeeeeffff00001111", OTHER = "0badc0de0000111122223333444455556666aaaa";
const MERGE = "f00dbabe11112222333344445555666677778888";
const run = (id, name) => ({ id, name, status: "completed", conclusion: "success", head_sha: MERGE, app: { slug: "github-actions" } });
const checks = { check_runs: [run(1, LIGHT_CI)] };
const merge = (second) => ({ sha: MERGE, parents: [{ sha: HEAD }, { sha: second }], commit: { committer: { name: "GitHub" }, message: "Merge branch 'main' into claude/T-0853-goods" } });
const prOf = (base) => ({ state: "open", merged: false, draft: false, head: { sha: MERGE, ref: "claude/T-0853-goods" }, base: { ref: "main", sha: base } });

test("label-gate: merge-коммит GitHub — второй родитель = голова базы PR — можно; другой второй родитель (правка конфликта на сайте) — нельзя", () => {
  assert.equal(gate({ pr: prOf(BASE), checks, sha: HEAD, local: MERGE, headCommit: merge(BASE) }).ok, true);
  const r = gate({ pr: prOf(BASE), checks, sha: HEAD, local: MERGE, headCommit: merge(OTHER) });
  assert.equal(r.ok, false);
  assert.match(r.reason, /не проверенный коммит/);
});
