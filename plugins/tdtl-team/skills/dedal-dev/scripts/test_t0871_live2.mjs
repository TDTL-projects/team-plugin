// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_*.mjs
// T-0871, ревью PR #58 (замок tests-4.lock): запасные пути учёта ролей не молчат — коннектор не понял roles (старая выкатка) или roles
// пустой при вызванных ролях; нечитаемая расшифровка роли — отдельным счётом; шаг 4в — поиск задач, одно правило, волна — не здесь.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { roleScan } from "./run-usage.mjs";

const here = dirname(fileURLToPath(import.meta.url));
// T-1140 п.13: навык разрезан на ядро SKILL.md и файлы по случаю — правила ищем во всех *.md навыка (ядро первым).
const skill = ["SKILL.md", ...readdirSync(join(here, "..")).filter((f) => f.endsWith(".md") && f !== "SKILL.md").sort()].map((f) => readFileSync(join(here, "..", f), "utf8")).join("\n");
const section = (title) => {
  const i = skill.indexOf(`## ${title}`);
  assert.ok(i >= 0, `нет раздела «${title}»`);
  const j = skill.indexOf("\n## ", i + 3);
  return skill.slice(i, j < 0 ? undefined : j);
};

test("Расход: ответ dev_run без «Записано строк ролей» — роли отдельными вызовами из --roles; звал роли, а roles пустой — вручную с пометкой", () => {
  const r = section("Расход — в конце запуска");
  assert.match(r, /без «Записано строк ролей»/);
  assert.match(r, /--roles --since/);
  assert.match(r, /«строки ролей — вручную»/);
  assert.match(r, /`roles_error` \(если есть\)/);
});

test("roleScan: нечитаемая расшифровка роли — отдельный счёт unreadable, а не «без типа роли»", { skip: process.getuid?.() === 0 ? "под root права файла не мешают чтению" : false }, () => {
  const dir = mkdtempSync(join(tmpdir(), "ru-unread-"));
  const f = join(dir, "s.jsonl");
  writeFileSync(f, "{}\n");
  mkdirSync(join(dir, "s", "subagents"), { recursive: true });
  const p = join(dir, "s", "subagents", "agent-x.jsonl");
  writeFileSync(p, "{}\n");
  chmodSync(p, 0o000);
  const r = roleScan(f, "2026-12-01T00:00:00Z");
  assert.equal(r.unreadable, 1);
  assert.equal(r.missing, 0);
});

test("roleScan: счёт unreadable есть в ответе (0, когда всё читается)", () => {
  const dir = mkdtempSync(join(tmpdir(), "ru-unread0-"));
  const f = join(dir, "s.jsonl");
  writeFileSync(f, "{}\n");
  assert.equal(roleScan(f, "2026-12-01T00:00:00Z").unreadable, 0);
});

test("шаг 4в: поиск задач по журналу за три дня; любая «остановка», после которой слил человек; волна — по wave.md; вердикт пишет проверяющий сам", () => {
  const s = section("Начало запуска");
  const a = s.slice(s.indexOf("4в."), s.indexOf("5. **Пакет**"));
  assert.match(a, /find_tasks/);
  assert.match(a, /changed_since/);
  assert.match(a, /последняя запись — вида «остановка»/);
  assert.match(a, /в волне — по `wave\.md`/);
  assert.match(a, /вердикт он пишет сам/);
});

test("Конец запуска: сверка после слияния человеком — ссылкой на шаг 4в (одно правило — в одном месте)", () => {
  // T-1140 п.13: абзац «Слить не дали» из «Конца запуска» — в merge.md, раздел «Слить не дали»
  assert.match(section("Слить не дали"), /шаг 4в/);
});
