// node --test plugins/tdtl-team/skills/take-task/scripts/test_t1350_record_kinds_2.mjs
// T-1350, ревьюер круг 1: пропущенная запись Мунина «PR #N слил Мунин: …» (6-schedule.md) называет вид;
// повторная запись по виновнику, который уже на доделке, — не «доделка» (вид «доделка» снова делает слитую задачу неслитой: item_merged, mainDone).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const skills = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (f) => readFileSync(join(skills, f), "utf8");
const kindBetween = (s, from, to) => {
  const l = s.split("\n").filter((x) => x.includes(to));
  assert.equal(l.length, 1, `«${to}» — не одна строка`);
  const a = l[0].lastIndexOf(from, l[0].indexOf(to));
  assert.ok(a >= 0, `нет «${from}»`);
  return /вида? «([^»]+)»/.exec(l[0].slice(a, l[0].indexOf(to)))?.[1];
};

test("T-1350 AC-5: munin/6-schedule.md — «PR #N слил Мунин: …» с видом «вердикт»", () => {
  assert.equal(kindBetween(read("munin/6-schedule.md"), "слей (squash) и запиши", "«PR #N слил Мунин: Паровозу среда не дала»"), "вердикт");
});

for (const d of ["asterion", "munin"]) {
  test(`T-1350 AC-6: ${d}/3-after-merge.md — повторная запись по виновнику на доделке — «вердикт», первая — «доделка»`, () => {
    const s = read(`${d}/3-after-merge.md`);
    assert.equal(kindBetween(s, "Запись в журнал этой задачи", "«" + (d === "asterion" ? "Астерион" : "Мунин") + ": полный прогон красный — …», адрес запуска"), "доделка");
    assert.equal(kindBetween(s, "только запись", "с новой ссылкой"), "вердикт");
  });
}
