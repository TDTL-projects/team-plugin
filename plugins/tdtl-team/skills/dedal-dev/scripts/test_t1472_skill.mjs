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

test("T-1472 п.1: просьба определена как комментарий add_comment, начатый «Астерион, »", () => {
  const roles = read("roles.md");
  assert.match(roles, /\*\*просьба\*\*: комментарий \(`add_comment`\) в задаче, начатый ровно «Астерион, »/);
});

test("T-1472 п.3: ни одна просьба к Астериону не велит запись журнала", () => {
  for (const f of md) {
    for (const line of read(f).split("\n")) {
      if (!/«Астерион, /.test(line)) continue;
      assert.doesNotMatch(line, /(записью|запись) (в )?журнал\S* «Астерион, /, `${f}: ${line.slice(0, 120)}`);
      assert.doesNotMatch(line, /add_worklog[^.]*«Астерион, /, `${f}: ${line.slice(0, 120)}`);
    }
  }
});

test("T-1472 п.2: повтор просьбы — тоже просьба (новый коммит), не запись", () => {
  const task = read("task.md");
  assert.match(task, /менял проверки после — просьба снова/);
});
