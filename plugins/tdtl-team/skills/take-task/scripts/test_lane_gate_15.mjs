// node --test plugins/tdtl-team/skills/take-task/scripts/test_lane_gate_15.mjs
// T-1200, пакет «да» Ерлана 12.12, ревьюер круг 1: проверка слитого после отката — отдельным условием утреннего запуска
// (внутри «без записи «откат»» она не срабатывала), «полоса 1, сверки нет» её не гасит; форма скриптом не слабее ручной —
// у волны «Техпроект» с `docs/waves/…`, у текучки «нет», иначе скрипт не просит «Порядок» или «Затрагивает».
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (p) => readFileSync(join(plugin, p), "utf8");
const para = (s, start) => {
  const i = s.indexOf(start);
  assert.ok(i >= 0, `нет «${start}»`);
  const a = s.lastIndexOf("\n\n", i) + 2, b = s.indexOf("\n\n", i);
  return s.slice(a, b < 0 ? s.length : b);
};

test("T-1200 AC-28: asterion/7-questions.md — «Слитое после отката» отдельным абзацем, вне ветки «несогласие без записи «откат»»", () => {
  const s = read("skills/asterion/7-questions.md");
  const p = para(s, "**Слитое после отката.**");
  assert.ok(p.startsWith("**Слитое после отката.**"), "свой абзац, не пункт списка");
  assert.match(p, /утренн/);
  assert.match(p, /«Астерион: нужны правки в PR #N — по слову Ерлана: …»/, "условие — своя «нужны правки», а не отсутствие «откат»");
  assert.match(p, /«Астерион: после слияния PR #N — полоса 1, сверки нет» не в счёт/);
  assert.match(p, /в любой полосе/);
  assert.match(p, /«Астерион: после слияния PR #N проверил, расхождений нет»/);
  assert.match(p, /доделка/);
  const line = s.split("\n").find((l) => l.startsWith("- PR открыт и не слит"));
  assert.match(line, /«Слитое после отката»/, "пункт списка ведёт к абзацу");
});

test("T-1200 AC-29: asterion — код 1 seed-form: эту версию по смыслу не проверяешь; код 0: строка «Техпроект» — `docs/waves/…` у волны, «нет» у текучки", () => {
  const s = read("skills/asterion/1-tech-and-seeds.md");
  const p = para(s, "**Сначала форма — скриптом**");
  assert.match(p, /по смыслу эту версию не проверяешь/);
  assert.match(p, /[Кк]од 0/);
  assert.match(p, /у задачи волны строка «Техпроект» начинается с `docs\/waves\/`/);
  assert.match(p, /у текучки — «Техпроект: нет»/);
  assert.match(p, /«Порядок»/);
  assert.match(p, /«Затрагивает» и «Чем проверяется»/);
  assert.match(read("skills/munin/1-tech-and-seeds.md"), /по смыслу эту версию не проверяешь/);
});
