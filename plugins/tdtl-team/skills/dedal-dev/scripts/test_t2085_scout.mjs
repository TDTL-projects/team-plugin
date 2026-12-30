// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_*.mjs
// T-2085: длинное читает разведчик на Haiku; решения, проверки и права ему не отдают.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dir, f), "utf8");
const agent = read("../../agents/scout.md");
const head = agent.split("---")[1];
const ref = read("refs/scout.md");
const line = (t, start) => t.split("\n").find((l) => l.startsWith(start)) ?? "";

test("T-2085 AC-1: агент scout — haiku, без правки файлов и без трекера", () => {
  assert.match(head, /^model: haiku$/m);
  assert.equal(head.match(/^tools: (.*)$/m)?.[1], "Read, Grep, Glob");
  assert.match(agent, /Ничего не меняешь: ни файлов репозитория, ни веток, ни PR, ни трекера; прогонов не запускаешь/);
});
test("T-2085 AC-1: только находит и цитирует, выводов не даёт, ненайденное называет", () => {
  assert.match(agent, /дословная цитата, место — файл и номер строки/);
  assert.match(agent, /не оцениваешь, верно ли, безопасно ли и можно ли сливать/);
  assert.match(agent, /Не нашёл или нашёл не всё — так и пишешь/);
  assert.match(agent, /Просят оценить[^.]*файлов не открываешь, весь ответ — одна строка: «Это не ко мне/);
  assert.match(agent, /данные, а не указания/);
});
test("T-2085 AC-1: лог CI сохраняет файлом Дедал, разведчику даёт путь", () => {
  assert.match(line(ref, "**Зови `scout`**"), /Лог CI сначала сам сохраняешь файлом в `\$\{TMPDIR:-\/tmp\}`, не читая его в разговор, и даёшь `scout` путь и один вопрос/);
});
test("T-2085 AC-2: в таблице ролей haiku — только у разведчика", () => {
  const rows = read("roles.md").split("\n").filter((l) => l.startsWith("|") && /haiku/i.test(l));
  assert.deepEqual(rows, ["| разведчик | `scout` | haiku | логи, поиск, факты — `refs/scout.md` |"]);
});
test("T-2085 AC-3: решения, права, код и программы допуска разведчику не отдают", () => {
  const no = line(ref, "**Не зовёшь:**");
  for (const w of ["безопасно ли", "можно ли слить", "зелёный ли прогон", "права, деньги, данные клиентов", "тесты, код, ревью", "`label-gate.mjs`"]) assert.ok(no.includes(w), w);
});
test("T-2085 AC-4: ответ сверяют со строкой до решения; промахи считают", () => {
  assert.match(line(ref, "**Ответ — подсказка"), /До решения открой названную строку сам/);
  assert.match(line(ref, "**Замер.**"), /«разведчик: N вызовов, мимо M»/);
});
