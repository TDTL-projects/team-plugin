// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1742_short_checks.mjs
// T-1742 (решение Ерлана 26.12.2026): ревьюер вместе с CI, у себя — без повторов CI, второй круг — по слову ревьюера, проба доступа до «да» на волну.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const skills = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...p) => readFileSync(join(skills, ...p), "utf8");
const dd = (f) => read("dedal-dev", f);
const line = (text, start) => {
  const l = text.split("\n").find((x) => x.startsWith(start));
  assert.ok(l, `нет строки «${start}»`);
  return l;
};
const part = (text, head) => {
  const i = text.indexOf(`\n## ${head}`);
  assert.ok(i >= 0, `нет раздела «${head}»`);
  const j = text.indexOf("\n## ", i + 4);
  return text.slice(i, j < 0 ? undefined : j);
};

test("AC-1: PR черновиком до ревьюера, CI и ревьюер одновременно, черновик снят до вердикта и метки", () => {
  const t = dd("task.md"), p = part(dd("refs/short-checks.md"), "Ревьюер вместе с CI");
  assert.match(line(t, "**9. Ревьюер**"), /вместе с CI \(`refs\/short-checks\.md`\)/);
  assert.match(line(t, "**10. PR и CI**"), /до ревьюера черновик/);
  assert.match(p, /PR \*\*черновиком\*\*/);
  assert.match(p, /идут одновременно/);
  assert.match(p, /снимаешь черновик[^\n]*Просьба о вердикте[^\n]*метка — только потом/);
  assert.match(part(dd("fast.md"), "4. Проверки у себя"), /`refs\/short-checks\.md`/);
  assert.doesNotMatch(part(dd("fast.md"), "4. Проверки у себя"), /линт, типы/);
  assert.match(part(dd("fast.md"), "7. PR и CI"), /черновиком до ревьюера/);
});

test("AC-2: у себя — то, чего нет в CI; экраны и мутации остаются; полоса 1 трекера — исключение", () => {
  assert.match(line(dd("task.md"), "**8. Проверки у себя**"), /`refs\/short-checks\.md`/);
  const l = part(dd("refs/short-checks.md"), "У себя — без повторов CI");
  assert.doesNotMatch(l, /требует проверок у себя/, "общая отсылка к CLAUDE.md вернула бы повтор CI");
  for (const w of [/чего не повторит CI/, /тесты своего замка/, /свои экраны/, /rls-mutation\.sh/, /полосы 1 сливается без CI/]) assert.match(l, w);
});

test("AC-3: без второго круга — только по слову ревьюера и при всех четырёх условиях; трекер — исключение", () => {
  const p = part(dd("refs/short-checks.md"), "Исправление без второго круга");
  assert.match(dd("return.md"), /\*\*Без второго круга\*\* — `refs\/short-checks\.md`/);
  for (const w of [/tl-pm-demo — нет/, /строки нет — нужен/, /новым файлом под новым замком/, /существующие тесты исправление не меняет/, /на прошлой голове ревьюера — красный, на новой — зелёный/, /`gate\.mjs frame`[^\n]*код 0/, /сейчас или до исправления/, /ни одного файла с доступом, входом, деньгами, данными клиентов или миграцией/, /`scripts\/fast-mode\.mjs`/, /заново прогнано то, чего в нём нет[^\n]*свои экраны, мутации/, /Хоть одно не так или сомневаешься — второй круг/]) assert.match(p, w);
});

test("AC-4: ревьюер просит второй круг для доступа, денег, данных, замка и правок проверок", () => {
  const r = readFileSync(join(skills, "..", "agents", "reviewer.md"), "utf8");
  const l = line(r, "**Последняя строка итога с блокерами**");
  for (const w of ["доступ", "деньги", "данные клиентов", "целостность данных", "миграции", "замок тестов", "правки проверок"]) assert.ok(l.includes(w), `нет «${w}»`);
  assert.match(l, /рамка задевает файл с доступом[^\n]*о чём бы ни был сам блокер/);
  assert.match(l, /пп\.1–5, 8/);
  assert.match(l, /Сомневаешься — нужен/);
  assert.match(l, /файл этого теста в рамку/);
  assert.match(r, /\*\*Ищи весь класс ошибки\*\*/);
});

test("AC-5: тест блокера в рамке — gate.mjs frame код 0; файл мимо рамки — код 1", () => {
  const d = mkdtempSync(join(tmpdir(), "t1742-"));
  try {
    writeFileSync(join(d, "review.md"), "## Блокирует PR\n1. src/a.ts:3 — не так; править только src/a.ts, tests/a.test.ts — ждали 1, получили 2\nВторой круг: не нужен\n");
    const run = (changed) => {
      writeFileSync(join(d, "changed"), changed);
      return spawnSync(process.execPath, [join(skills, "take-task", "scripts", "gate.mjs"), "frame", "--task", "T-1742", "--changed", join(d, "changed"), "--review", join(d, "review.md")], { encoding: "utf8" }).status;
    };
    assert.equal(run("M\tsrc/a.ts\nA\ttests/a.test.ts\nA\tspecs/T-1742/tests-2.lock\n"), 0);
    assert.equal(run("M\tsrc/a.ts\nM\tsrc/b.ts\n"), 1);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("AC-6: проба доступа — до сводки Ерлану и «да» на волну", () => {
  const w = dd("wave.md");
  const i = w.indexOf("**6а. Проба доступа**"), j = w.indexOf("**7. Одно «да»**");
  assert.ok(i > 0 && i < j, "проба доступа стоит до п.7");
  assert.match(w.slice(i, j), /с самого открытия — «НЕ СЛИВАТЬ: проба доступа»/);
  assert.match(w.slice(i, j), /push, PR, CI начался[^\n]*остановка на узле/);
});
