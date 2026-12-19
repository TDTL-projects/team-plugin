// node --test plugins/tdtl-team/skills/how-we-work/scripts/test_t1445_old_decisions.mjs
// T-1445 (выбор Ерлана 19.12 «Перенести нужное в реестр»): ссылки навыков на старые решения D-0014…D-0151
// заменены номерами СП-319…СП-347; остались только места, которые держат тесты прежних задач и правила
// «что сливается без Ерлана» в take-task. Новых ссылок на старые решения не добавляем: счёт только убывает.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const plugin = join(here, "..", "..", "..");
const OLD = /D-0(0[0-9]{2}|1[0-4][0-9]|15[01])(?!\d)/g;

function mdFiles(dir) {
  const out = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) { if (n !== "scripts") out.push(...mdFiles(p)); }
    else if (n.endsWith(".md")) out.push(p);
  }
  return out;
}

test("ссылок на старые решения D-0014…D-0151 в текстах навыков и агентов не больше 64", () => {
  let n = 0;
  for (const f of [...mdFiles(join(plugin, "skills")), ...mdFiles(join(plugin, "agents"))]) n += (readFileSync(f, "utf8").match(OLD) || []).length;
  assert.ok(n <= 64, `${n} ссылок`);
});

test("перенесённые решения названы номерами: СП-322 (квадраты), СП-345 (одно «да» на волну), СП-343 (кто даёт «да»)", () => {
  const read = (p) => readFileSync(join(plugin, "skills", p), "utf8");
  assert.match(read("pm/SKILL.md"), /СП-322/);
  assert.match(read("wave/SKILL.md"), /СП-345/);
  assert.match(read("how-we-work/SKILL.md"), /СП-343/);
});
