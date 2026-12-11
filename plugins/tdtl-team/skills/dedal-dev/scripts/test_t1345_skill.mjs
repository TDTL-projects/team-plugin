// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1345_skill.mjs
// T-1345: конец запуска и итог роли — вид «итог», не «ход» (how-we-work/record-kinds.md, одно место);
// в продолжении задачи Дедал читает журнал целиком (journal «всё» у get_task или task_pack), иначе — «главное»; проверяющий, сверяя ход, — «всё».
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(dir, "..", p), "utf8");
const kinds = read("how-we-work/record-kinds.md");
const row = (k) => kinds.split("\n").find((l) => l.startsWith(`| ${k} |`));

test("record-kinds: правило «Конец запуска и итог роли — вид «итог», не «ход»» и пример итога до 600 знаков без длинных чисел", () => {
  const line = kinds.split("\n").find((l) => l.startsWith("- **Конец запуска и итог роли — вид «итог», не «ход»**"));
  assert.ok(line, "нет правила");
  const ex = line.match(/Пример итога \(вымышленный\): «(.+)» — что сделано/);
  assert.ok(ex, "нет примера итога");
  assert.ok(ex[1].length <= 600, `пример — ${ex[1].length} знаков`);
  assert.match(ex[1], /^Дедал: запуск закончен — /);
  assert.doesNotMatch(ex[1], /\d{7,}|[0-9a-f]{7,}/);
});

test("record-kinds: «запуск закончен» и «проход закончен» — в строке «итог», не в «ход»", () => {
  assert.doesNotMatch(row("ход"), /запуск закончен|проход закончен|конец запуска/);
  assert.match(row("итог"), /конец запуска и итог роли[^|]*\|[^|]*«Дедал: запуск закончен — …»[^|]*«Голем: проход закончен»/);
});

test("start.md п.5: журнал — «главное», в продолжении — journal «всё» (get_task или task_pack)", () => {
  const p5 = read("dedal-dev/start.md").split("\n").find((l) => l.startsWith("5. **Пакет**"));
  assert.match(p5, /Журнал — «главное»; в продолжении \(своя «запуск начат» без конца или задача «В работе»\) — `journal: «всё»` \(`get_task` или `task_pack`\)/);
  assert.doesNotMatch(p5, /«ход»/);
});

test("итог роли в журнал — вида «итог» (roles.md); проверяющий сверяет ход по журналу «всё» (dev-checker)", () => {
  assert.match(read("dedal-dev/roles.md"), /В журнал — одна строка вида «итог» \(«ревьюер, круг N: блокеров K»\)/);
  assert.match(readFileSync(join(dir, "..", "..", "agents", "dev-checker.md"), "utf8"), /сверяешь ход — с `journal: «всё»`/);
});
