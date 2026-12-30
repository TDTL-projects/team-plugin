// node --test plugins/tdtl-team/skills/growth/scripts/test_t2067_review.mjs
// T-2067, блокеры ревью круга 1. Только чтение файлов, без сети.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dir, f), "utf8");
const norm = (s) => s.toLowerCase().replaceAll("ё", "е").replace(/\s+/g, " ");
const sentences = (s) => norm(s).split(/\.(?:\*\*)?(?: |$)/);

test("T-2067 AC-1: нарушенный предел — вред и тогда, когда остановку по данным не видно", () => {
  const items = read("product.md").split("\n").filter((l) => /^- .*предел одной стороны нарушен/.test(norm(l)));
  assert.equal(items.length, 1, "нет одного пункта о нарушенном пределе одной стороны");
  const [condition] = sentences(items[0]);
  assert.match(condition, /не наступил/, "в условии пункта нет исхода «остановка не наступила»");
  assert.match(condition, /не видн/, "в условии пункта нет исхода «по данным не видно»");
});

test("T-2067 AC-7: сжатие не сняло, кто ставит время в отчете о расходе, — его берет Studio", () => {
  const skill = read("SKILL.md");
  const from = skill.indexOf("**Конец запуска**");
  assert.ok(from >= 0, "нет «Конца запуска»");
  const end = skill.slice(from).split(/^## /m)[0];
  const time = sentences(end).filter((x) => /врем/.test(x) && /start/.test(x) && /end/.test(x));
  assert.ok(time.length, "в «Конце запуска» не сказано про время из отметок start и end");
  assert.ok(time.some((x) => /studio (бер|счита|став)|(бер[еу]т|счита[а-я]+|став[а-я]+) studio/.test(x)),
    "не сказано, что время берет Studio, а не передает агент");
});
