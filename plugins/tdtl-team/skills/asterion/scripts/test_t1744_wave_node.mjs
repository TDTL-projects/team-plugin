// node --test plugins/tdtl-team/skills/asterion/scripts/test_t1744_wave_node.mjs
// T-1744: вердикт по техпроекту волны — в журнале узла волны, дословной меткой; по нему трекер запускает волну (T-1735).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const read = (f) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", f), "utf8");
const lines = (f, start) => read(f).split("\n").filter((l) => l.startsWith(start));

test("итог по техпроекту волны — запись вида «вердикт» в журнале узла, а не комментарий и не корень релиза", () => {
  const [l] = lines("1-tech.md", "Итог — ");
  assert.match(l, /в журнал её узла\*\*[^\n]*`add_worklog`, вид «вердикт», с начала записи — метка дословно/);
  assert.match(l, /комментарий в узле, запись в задаче плана или в корне релиза её не заменяют/);
});

test("обе метки техпроекта в таблице — журнал узла волны", () => {
  const t = lines("SKILL.md", "| «Астерион: техпроект ");
  assert.equal(t.length, 2);
  for (const l of t) assert.match(l, /журнал узла волны \(узла нет — задачи плана\) и PR/);
});

test("порядок: техпроект проверен, PR слит, потом вердикты по зёрнам", () => {
  const [l] = lines("1-tech-and-seeds.md", "3. итог сразу по всему");
  assert.match(l, /«техпроект проверен» в журнал узла волны[^\n]*слей его PR, потом вердикты по зёрнам[^\n]*нельзя слить сейчас — вердиктов нет/);
  assert.match(lines("1-tech.md", "Итог — ")[0], /только когда PR техпроекта можно слить прямо сейчас[^\n]*ни «проверен», ни «готово» по зёрнам не пишешь[^\n]*вида «остановка»/);
});

test("отказ «коммит не виден» и «коммиты после самопроверки» — тоже в узел; начатую проверку сверяют с узлом", () => {
  const [l] = lines("1-tech.md", "Когда: ");
  assert.doesNotMatch(l, /в журнал задачи плана «Астерион: техпроект не готов/);
  assert.match(read("1-tech-and-seeds.md"), /ни вердикта по техпроекту в журнале узла волны, ни сводки по пачке в журнале задачи плана/);
});
