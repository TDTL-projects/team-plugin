// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1472_skill.mjs
// T-1472: просьба к Астериону — комментарием в задаче (add_comment), а не записью журнала: Астериона будит комментарий (T-1199 п.3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dir, f), "utf8");
const md = readdirSync(dir).filter((f) => f.endsWith(".md"));
// строки навыка с готовым текстом просьбы
const asks = md.flatMap((f) => read(f).split("\n").filter((l) => /«Астерион, /.test(l)).map((l) => ({ f, l })));
const roleAsk = read("roles.md").split("\n").find((l) => /^\*\*Вердикт\*\*/.test(l)) ?? "";

test("T-1472 п.1: просьба — комментарий add_comment, начатый «Астерион, »", () => {
  assert.match(roleAsk, /\*\*просьба\*\*: комментарий \(`add_comment`\) в задаче, начатый ровно «Астерион, »/);
  assert.doesNotMatch(roleAsk, /add_worklog|записью журнал/);
});

test("T-1472 п.1, п.3: каждое место с текстом «Астерион, …» — просьба, без журнала", () => {
  assert.ok(asks.length >= 9, `мест просьбы: ${asks.length}`);   // T-1629 (D-0209): техпроект и зёрна волны - одна просьба, цепочки - одна на волну
  for (const { f, l } of asks) {
    assert.match(l, /просьб/, `${f}: нет слова «просьба» — ${l.slice(0, 120)}`);
    assert.doesNotMatch(l, /(запис\S* (в )?журнал|журнал\S* задачи|add_worklog)[^.;]*«Астерион, /, `${f}: ${l.slice(0, 120)}`);
  }
});

test("T-1472 п.2: повтор просьбы — «просьба снова», не запись", () => {
  const text = read("task.md") + read("wave.md");
  const again = (text.match(/просьба снова|снова просьба/g) ?? []).length;
  assert.ok(again >= 5, `повторов просьбы: ${again}`);   // T-1629 (D-0209): техпроект и зёрна волны - одна просьба, цепочки - одна на волну
  assert.doesNotMatch(text, /(запис\S*|add_worklog)[^.;«]{0,40}снова|снова (запис|add_worklog)/);
});
