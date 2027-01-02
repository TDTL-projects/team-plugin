// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_*.mjs
// T-0867, T-0869, T-0871: правила навыка держатся в тексте SKILL.md и агентов — их читает ведущая сессия Дедала и роли.
// T-0867/T-0869: в начале запуска — сначала задачи со свежим ответом после своей остановки, потом очередь; ответ после остановки —
// «Чего ждём» не держит, устаревшее поле Дедал обновляет сам; линия — tradelab-app и трекер tl-pm-demo, ТД+XP не берёт.
// T-0871: строки ролей — скриптом (run-usage.mjs --roles); у ревьюера model: opus; коммиты ролей — с подписью модели
// (check-commits.mjs); в «запуск начат» — версия плагина.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const plugin = join(here, "..", "..", "..");
// T-1140 п.13: навык разрезан на ядро SKILL.md и файлы по случаю — правила ищем во всех *.md навыка (ядро первым).
const skill = ["SKILL.md", ...readdirSync(join(here, "..")).filter((f) => f.endsWith(".md") && f !== "SKILL.md").sort()].map((f) => readFileSync(join(here, "..", f), "utf8")).join("\n");
const front = (md) => md.slice(0, md.indexOf("\n---", 3));
const section = (title) => {
  const i = skill.indexOf(`## ${title}`);
  assert.ok(i >= 0, `нет раздела «${title}»`);
  const j = skill.indexOf("\n## ", i + 3);
  return skill.slice(i, j < 0 ? undefined : j);
};

test("T-0869: описание навыка — линия TradeLab и трекер tl-pm-demo; ТД+XP — нет", () => {
  const d = front(skill);
  assert.match(d, /tl-pm-demo/);
  assert.match(d, /Не для линии ТД\+XP \(Хугин, Паровоз, Мунин, DocsSystem, SP-32\)/);
  const line = section("Линия");
  assert.match(line, /tradelab-app/);
  assert.match(line, /P-04/);
  assert.match(line, /«Репозиторий: tl-pm-demo»/);
  assert.match(line, /SP-32 в P-08/);
  assert.match(line, /DocsSystem/);
  assert.match(line, /CLAUDE\.md/);
  assert.match(line, /режим «задача»/);
  assert.match(line, /«Слить не дали»/);
});

test("T-0867: в начале запуска — сначала задачи со свежим ответом после своей остановки или вопроса, потом очередь", () => {
  const s = section("Начало запуска");
  const answersAt = s.indexOf("**Ответы первыми**"), packAt = s.indexOf("**Пакет**");
  assert.ok(answersAt >= 0, "нет шага «Ответы первыми»");
  assert.ok(answersAt < packAt, "ответы — до пакета задачи из очереди");
  const a = s.slice(answersAt, packAt);
  assert.match(a, /какой бы ни был повод/);
  assert.match(a, /вида «ответ»/);
  assert.match(a, /комментарий Ерлана/);
  assert.match(a, /«К работе»/);
});

test("T-0869: ответ после своей остановки — «Чего ждём» не держит; устаревшее поле Дедал обновляет сам вместе со статусом", () => {
  const s = section("Начало запуска");
  assert.match(s, /«Чего ждём» не держит/);
  assert.match(s, /обновляешь сам вместе с переводом статуса/);
});

test("T-0867: не берёшь задачу с ответом — запись вида «остановка» с новой причиной, а не запись без вида", () => {
  const s = section("Начало запуска");
  assert.match(s, /не берёшь сейчас задачу с ответом — запись вида «остановка»/);
});

test("T-0871: строки ролей — скриптом run-usage.mjs --roles, по строке на вызов роли; не по памяти", () => {
  const r = section("Расход — в конце запуска");
  assert.match(r, /run-usage\.mjs --roles --since/);
  assert.match(r, /не по памяти/);
  assert.ok(existsSync(join(here, "run-usage.mjs")));
});

// T-1417: запись «запуск начат» с версией плагина заменена вызовом dev_run start (T-1415); версия плагина в запуске больше не пишется
test("T-1417: начало запуска — вызов dev_run start с run_key, не текст «запуск начат»", () => {
  const s = section("Начало запуска");
  assert.match(s, /`dev_run` `action: start` \(`run_key`, `task_id`, `started_at` из шага 1\)/);
  assert.doesNotMatch(s, /Запись «Дедал: запуск начат/);
});

test("T-0871: коммиты ролей — с подписью модели; Дедал сверяет check-commits.mjs до PR", () => {
  const roles = section("Роли");
  assert.match(roles, /check-commits\.mjs/);
  assert.match(roles, /Co-Authored-By/);
  assert.ok(existsSync(join(here, "check-commits.mjs")));
  for (const a of ["dev-executor.md", "spec-tests.md"]) assert.match(readFileSync(join(plugin, "agents", a), "utf8"), /Co-Authored-By: Claude <модель>/, a);
});

test("T-0871: у ревьюера model: opus во frontmatter (страховка, если ведущая забудет модель)", () => {
  assert.match(front(readFileSync(join(plugin, "agents", "reviewer.md"), "utf8")), /\nmodel: opus\n/);
  assert.match(front(readFileSync(join(plugin, "agents", "dev-checker.md"), "utf8")), /\nmodel: opus\n/);
});
