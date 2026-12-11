// node --test plugins/tdtl-team/skills/take-task/scripts/test_lane_gate_12.mjs
// T-1200, PR 6: раздел «Для разработки (Хугин)» (линия ТД+XP) — всегда полный (навык dedal): «Затрагивает» и
// «Чем проверяется» нужны и при техпроекте docs/waves/…, «Порядок» не нужен; навык dedal зовёт seed-form.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "./gate.mjs";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const tmp = mkdtempSync(join(tmpdir(), "t1200-hugin-"));
let n = 0;
const form = (text) => { const p = join(tmp, `s${n++}.md`); writeFileSync(p, text); return main(["seed-form", p]); };

const HUGIN_WAVE = `## Для разработки (Хугин)\n- Репозиторий: DocsSystem\n- Техпроект: docs/waves/T-0355-wave-0.md, раздел 3\n- Затрагивает: app/x.py\n- Меняет базу: нет\n- Правки проверок: нет\n- Спека: нужна\n- Чем проверяется: tests/test_x.py\n- Приёмка: нет\n`;

test("T-1200 AC-21: Хугин, волна — полный раздел без «Порядок» проходит", () => {
  const r = form(HUGIN_WAVE);
  assert.equal(r.code, 0, r.out);
});

test("T-1200 AC-21: Хугин, волна — без «Затрагивает» и «Чем проверяется» не проходит, «Порядок» не просит", () => {
  const r = form(HUGIN_WAVE.replace(/- Затрагивает:.*\n/, "").replace(/- Чем проверяется:.*\n/, ""));
  assert.equal(r.code, 1);
  assert.match(r.out, /Затрагивает/);
  assert.match(r.out, /Чем проверяется/);
  assert.doesNotMatch(r.out, /Порядок/);
});

test("T-1200 AC-21: Дедал, волна — короткая форма как прежде (нужен «Порядок»)", () => {
  const r = form(HUGIN_WAVE.replace("(Хугин)", "(Дедал)").replace(/- Затрагивает:.*\n/, "").replace(/- Чем проверяется:.*\n/, ""));
  assert.equal(r.code, 1);
  assert.match(r.out, /Порядок/);
  assert.doesNotMatch(r.out, /Затрагивает|Чем проверяется/);
});

test("T-1200 AC-22: навык dedal после записи раздела зовёт gate.mjs seed-form; код 1 — дописать, код 2 — остановка", () => {
  const s = readFileSync(join(plugin, "skills/dedal/SKILL.md"), "utf8");
  const i = s.indexOf("## Раздел «Для разработки (Дедал)»");
  assert.ok(i >= 0);
  const sec = s.slice(i, s.indexOf("\n## ", i + 3));
  assert.match(sec, /node \$\{CLAUDE_PLUGIN_ROOT\}\/skills\/take-task\/scripts\/gate\.mjs seed-form <файл>/);
  assert.match(sec, /код 1[^\n]*допиш[^\n]*код 2[^\n]*остановк/);
});
