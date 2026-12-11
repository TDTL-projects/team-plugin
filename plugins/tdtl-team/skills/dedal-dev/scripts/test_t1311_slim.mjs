// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1311_slim.mjs
// T-1311 часть 1: тексты dedal-dev короче — потолки сумм чтения (спека specs/T-1311/spec.md, «было → стало», запас 2–3 КБ),
// «Часть N из M» в PR не на всю задачу (T-1308), устаревших веток и повторов нет.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dir, f), "utf8");
const size = (f) => Buffer.byteLength(read(f), "utf8");
const md = readdirSync(dir).filter((f) => f.endsWith(".md"));
const all = md.map(read).join("\n");

const RUN = ["SKILL.md", "start.md", "merge.md", "roles.md", "tracker.md", "cost.md", "return.md"];
const sum = (list) => list.reduce((a, f) => a + size(f), 0);

// T-1311 круг ревьюера 1 (tests-2.lock): потолков на каждый файл нет — только суммы чтения с запасом 2–3 КБ, чтобы следующая правка навыка не ломала тест.
test("T-1311 AC-1: ядро и файлы счёта рабочего запуска (без файла режима) — не больше 58 000 байт", () => {
  assert.ok(sum(RUN) <= 58000, `${sum(RUN)}`);
});

test("T-1311 AC-2: чтение рабочего запуска по режимам — быстрый ≤ 68 000, задача ≤ 77 500, волна ≤ 75 500 байт", () => {
  assert.ok(sum([...RUN, "fast.md"]) <= 68000, `быстрый: ${sum([...RUN, "fast.md"])}`);
  assert.ok(sum([...RUN, "task.md"]) <= 77500, `задача: ${sum([...RUN, "task.md"])}`);
  assert.ok(sum([...RUN, "wave.md"]) <= 75500, `волна: ${sum([...RUN, "wave.md"])}`);
});

test("T-1311 AC-3: PR не на всю задачу — «Часть N из M» в названии или первой строке описания (T-1308), в tracker.md", () => {
  const line = read("tracker.md").split("\n").find((l) => l.includes("«Часть N из M»"));
  assert.ok(line, "нет правила «Часть N из M»");
  assert.match(line, /не всю задачу/);
  assert.match(line, /N < M/);
  assert.match(line, /в названии PR или первой строкой описания/);
  assert.match(line, /T-1308/);
  assert.match(line, /«На проверке»/);
});

test("T-1311 AC-4: устаревших веток нет — условия «до выкатки T-0777», «до переключения запусков, T-0780», «до уборки (T-0781)» прошли", () => {
  for (const bad of [/До выкатки T-0777/i, /до переключения запусков/, /до уборки \(T-0781\)/, /сценарий снимает метку, T-1192/]) assert.doesNotMatch(all, bad);
});

test("T-1311 AC-5: одно правило — одно место: «Среда» — merge.md; предел кругов ревьюера — return.md; шапка файлов — короткая", () => {
  assert.deepEqual(md.filter((f) => read(f).includes("supabase-start.sh")), ["merge.md"]);
  for (const f of ["fast.md", "task.md"]) {
    assert.match(read(f), /`merge\.md`, «Среда»/, f);
    assert.doesNotMatch(read(f), /третий круг с блокерами|После третьего круга/, f);
    assert.match(read(f), /предел — `return\.md`/, f);
  }
  assert.match(read("return.md"), /\*\*Предел\*\*[^\n]*третий круг ревьюера с блокерами — остановка/);
  for (const f of md.filter((x) => x !== "SKILL.md")) assert.doesNotMatch(read(f), /раздел «ниже» или «выше», которого в этом файле нет/, f);
});

test("T-1311 AC-6: потолки бюджета test_t1140_split.mjs не подняты (80 000, 86 500, 72 500)", () => {
  const t = read("scripts/test_t1140_split.mjs");
  assert.match(t, /n <= 80000/);
  assert.match(t, /n <= 86500/);
  assert.match(t, /n <= 72500/);
});
