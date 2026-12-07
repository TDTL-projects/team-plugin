// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_*.mjs
// T-0871, доделка 01.12 (живая проверка): запуск по T-0856 вызвал только run-usage.mjs --since для строки «сессия», шаг --roles пропустил —
// строк ролей нет. Теперь тот же вызов --since отдаёт roles (и roles_error, если расшифровки не прочитались), а строка «сессия» уходит
// в dev_run одним вызовом со всем выводом. Повод merged (PR слит человеком) — сверка проверяющего после слияния.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "./run-usage.mjs";

const here = dirname(fileURLToPath(import.meta.url));
// T-1140 п.13: навык разрезан на ядро SKILL.md и файлы по случаю — правила ищем во всех *.md навыка (ядро первым).
const skill = ["SKILL.md", ...readdirSync(join(here, "..")).filter((f) => f.endsWith(".md") && f !== "SKILL.md").sort()].map((f) => readFileSync(join(here, "..", f), "utf8")).join("\n");
const section = (title) => {
  const i = skill.indexOf(`## ${title}`);
  assert.ok(i >= 0, `нет раздела «${title}»`);
  const j = skill.indexOf("\n## ", i + 3);
  return skill.slice(i, j < 0 ? undefined : j);
};
const rec = (o) => JSON.stringify(o);
const usage = (i, o) => ({ input_tokens: i, output_tokens: o, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 });
const capture = (argv) => {
  const out = [];
  const log = console.log;
  console.log = (s) => out.push(String(s));
  try { assert.equal(main(argv), 0); } finally { console.log = log; }
  return JSON.parse(out[0]);
};

function session() {
  const dir = mkdtempSync(join(tmpdir(), "ru-live-"));
  const f = join(dir, "s.jsonl");
  writeFileSync(f, rec({ type: "assistant", timestamp: "2026-12-01T06:00:00.000Z", message: { id: "lead", model: "claude-sonnet-5-5", usage: usage(1, 1), content: [] } }) + "\n");
  return { dir, f };
}

test("--since: в выводе строки «сессия» — roles с ролями этого запуска (вызов один, отдельного шага нет)", () => {
  const s = session();
  mkdirSync(join(s.dir, "s", "subagents"), { recursive: true });
  writeFileSync(join(s.dir, "s", "subagents", "agent-a1.jsonl"),
    rec({ type: "assistant", isSidechain: true, timestamp: "2026-12-01T06:05:00.000Z", message: { id: "a1", model: "claude-opus-5-5", usage: usage(10, 20), content: [] } }) + "\n");
  writeFileSync(join(s.dir, "s", "subagents", "agent-a1.meta.json"), JSON.stringify({ agentType: "tdtl-team:reviewer" }));
  const r = capture(["--since", "2026-12-01T05:54:00Z", s.f]);
  assert.equal(typeof r.tokens_total, "number");
  assert.equal(r.roles.length, 1);
  assert.equal(r.roles[0].role, "ревьюер");
  assert.equal(r.roles[0].model, "claude-opus-5-5");
  assert.equal(r.roles_error, undefined);
});

test("--since без ролей — roles: [] (ролей не звали); есть расшифровка роли без meta — roles_error с числом", () => {
  const s = session();
  assert.deepEqual(capture(["--since", "2026-12-01T05:54:00Z", s.f]).roles, []);
  mkdirSync(join(s.dir, "s", "subagents"), { recursive: true });
  writeFileSync(join(s.dir, "s", "subagents", "agent-b1.jsonl"),
    rec({ type: "assistant", isSidechain: true, timestamp: "2026-12-01T06:05:00.000Z", message: { id: "b1", model: "claude-opus-5-5", usage: usage(1, 1), content: [] } }) + "\n");
  const r = capture(["--since", "2026-12-01T05:54:00Z", s.f]);
  assert.deepEqual(r.roles, []);
  assert.match(r.roles_error, /без типа роли: 1/);
});

test("навык: строка «сессия» — весь вывод run-usage.mjs --since одним вызовом dev_run, roles и roles_error как есть", () => {
  const r = section("Расход — в конце запуска");
  assert.match(r, /одним вызовом/);
  assert.match(r, /`roles` и `roles_error`/);
  assert.match(r, /комментарий в задаче/);
  assert.doesNotMatch(r, /run-usage\.mjs --roles --since <начало запуска из шага 1>` печатает массив/);
});

test("навык: повод merged — сверка проверяющего после слияния (task.md п.15), и в tl-pm-demo", () => {
  const s = section("Начало запуска");
  assert.match(s, /`merged`/);
  assert.match(s, /сверка после слияния/);
  assert.match(s, /task\.md` п\.15/);
  assert.match(s, /tl-pm-demo/);
});
