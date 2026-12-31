// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1313_signals.mjs
// T-1313: effort в заголовках агентов и «сначала effort, потом модель»; запись «проблема среды»; срок запуска Дедалу.
// Спека — specs/T-1313/spec.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dd = join(dirname(fileURLToPath(import.meta.url)), "..");
const plugin = join(dd, "..", "..");
const read = (...p) => readFileSync(join(...p), "utf8");
const front = (s) => s.match(/^---\n([\s\S]*?)\n---\n/)?.[1] ?? "";
const effort = (agent) => front(read(plugin, "agents", `${agent}.md`)).match(/^effort: (\S+)$/m)?.[1];
const section = (text, head) => {
  const i = text.indexOf(`\n## ${head}`);
  assert.ok(i >= 0, `нет раздела «${head}»`);
  const j = text.indexOf("\n## ", i + 4);
  return text.slice(i, j < 0 ? undefined : j);
};
const LEVELS = ["low", "medium", "high", "xhigh", "max"];

test("T-1313 AC-1: effort в заголовке пяти агентов; ревьюер — не ниже high, тесты до кода — не ниже medium (слово Ерлана 31.12, T-2158); dev-checker — high («да» Ерлана 12.12)", () => {
  for (const a of ["dev-executor", "reviewer", "spec-tests", "dev-tester", "golem"]) {
    assert.ok(LEVELS.includes(effort(a)), `у ${a} нет допустимого effort (${effort(a)})`);
  }
  for (const [a, min] of [["reviewer", "high"], ["spec-tests", "medium"]]) assert.ok(LEVELS.indexOf(effort(a)) >= LEVELS.indexOf(min), `${a}: ${effort(a)}`);
  assert.equal(effort("dev-checker"), "high");
});

test("T-1313 AC-2: roles.md — сначала effort, потом модель; два возврата — всё равно opus", () => {
  const roles = section(read(dd, "roles.md"), "Роли");
  const line = roles.split("\n").find((l) => l.startsWith("**Effort"));
  assert.ok(line, "нет строки «Effort»");
  assert.match(line, /заголов/);
  assert.match(line, /сначала effort, потом модель/);
  assert.match(line, /`effort: high`/);
  assert.match(line, /opus/);
  assert.match(roles, /\| исполнитель \| `dev-executor` \| sonnet; opus — [^|]*два возврата ревьюера/);
});

test("T-1313 AC-3: «проблема среды» — в record-kinds.md (вид «ход», комментарием при ожидании, разбор по просьбе); Дедал и Голем ссылаются", () => {
  const kinds = read(plugin, "skills", "how-we-work", "record-kinds.md");
  const p = kinds.split("\n").find((l) => l.includes("**Проблема среды**"));
  assert.ok(p, "нет пункта «Проблема среды»");
  assert.match(p, /проблема среды: /);
  assert.match(p, /вид «ход»/);
  assert.match(p, /комментари/);
  assert.match(p, /по просьбе/);
  assert.match(p, /неделю назад/);
  assert.match(section(read(dd, "tracker.md"), "Запись в трекер"), /«Дедал: проблема среды: …»[^\n]*`record-kinds\.md`/);
  assert.match(read(plugin, "skills", "golem", "SKILL.md"), /«Голем: проблема среды: …»[^\n]*`record-kinds\.md`/);
});

test("T-1313 AC-4: start.md п.1 — срок запуска и «торопиться или нет»", () => {
  const start = section(read(dd, "start.md"), "Начало запуска");
  const p1 = start.split("\n").find((l) => l.startsWith("1. "));
  assert.ok(p1);
  assert.match(p1, /\*\*Срок\*\*/);
  assert.match(p1, /не торопишься/);
  assert.match(p1, /90 минут/);
  assert.match(p1, /«Занятость»/);
});
