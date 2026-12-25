// node --test plugins/tdtl-team/skills/take-task/scripts/test_lane_gate_13.mjs
// T-1200, пакет «да» Ерлана 12.12 09:03, пункты 2–4: asterion — форму раздела «Для разработки» проверяет gate.mjs seed-form,
// Астерион смотрит смысл, 1-tech-and-seeds.md делится на два (техпроект — 1-tech.md); asterion/7-questions.md — без опоры
// на сверку после слияния (в полосе 1 её нет); munin — seed-form перед проверкой по смыслу.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (p) => readFileSync(join(plugin, p), "utf8");
const SEED_FORM = /`node \$\{CLAUDE_PLUGIN_ROOT\}\/skills\/take-task\/scripts\/gate\.mjs seed-form <файл>`/;

const formFirst = (sk, who) => {
  const s = read(`skills/${sk}/1-tech-and-seeds.md`);
  const seeds = s.slice(s.indexOf("### Зёрна перед «К работе»"));
  assert.match(seeds, SEED_FORM, "зов скрипта");
  const at = seeds.search(SEED_FORM);
  assert.ok(at >= 0 && at < seeds.indexOf("Шесть видов ошибок"), "скрипт — до видов ошибок (до смысла)");
  const p = seeds.slice(seeds.lastIndexOf("\n\n", at), seeds.indexOf("\n\n", at));
  assert.match(p, /[Кк]од 1[^\n]*«держит»/, "код 1 — держит");
  assert.match(p, /[Кк]од 2/, "код 2 названо");
  assert.match(p, /смысл/, "смысл — проверяющий");
  assert.doesNotMatch(s, new RegExp(`раздел «Для разработки \\(${who}\\)» заполнен целиком`), "форма руками — в «И форма»");
  assert.doesNotMatch(s, new RegExp(`раздел «Для разработки \\(${who}\\)» пуст или неполон`), "форма руками — в «держит»");
  assert.match(s, /форма, без которой задачу нельзя вести: `seed-form` — код 1/);
};
test("T-1200 AC-23: asterion — форма раздела «Для разработки (Дедал)» скриптом seed-form до проверки по смыслу", () => formFirst("asterion", "Дедал"));
test("T-1200 AC-26: munin — форма раздела «Для разработки (Хугин)» скриптом seed-form до проверки по смыслу", () => formFirst("munin", "Хугин"));

test("T-1200 AC-24: asterion/1-tech-and-seeds.md делится на два — техпроект в 1-tech.md, зёрна остаются; ссылки ведут в нужный файл", () => {
  const tech = read("skills/asterion/1-tech.md");
  const seeds = read("skills/asterion/1-tech-and-seeds.md");
  assert.match(tech, /^### Техпроект волны$/m);   // T-1629 (D-0209): волна - одним заходом
  assert.doesNotMatch(seeds, /^### Техпроект (до зёрен|волны)$/m);
  assert.match(seeds, /\*\*Волна — одним заходом\*\*/);
  assert.match(seeds, /^### Зёрна перед «К работе»$/m);
  assert.match(tech, /`1-tech-and-seeds\.md`/, "техпроект называет, где начало раздела и вес замечаний");
  assert.match(seeds, /`1-tech\.md`/, "зёрна называют, где техпроект");
  for (const [f, t] of [["1-tech.md", tech], ["1-tech-and-seeds.md", seeds]]) assert.ok(Buffer.byteLength(t) < 30000, `${f}: ${Buffer.byteLength(t)} байт`);
  const sk = read("skills/asterion/SKILL.md");
  assert.match(sk, /^\| волна: техпроект и зёрна одним заходом \(D-0209\) \| `1-tech-and-seeds\.md`[^|\n]*`1-tech\.md`/m, "строка таблицы разделов — техпроект");
  assert.match(sk, /^\| зёрна перед «К работе»; правка проверок вне зерна \| `1-tech-and-seeds\.md`/m, "строка таблицы разделов — зёрна");
  assert.match(sk, /Исключение: в `1-tech\.md`, в списке «держит» у техпроекта/);
  assert.match(read("skills/dedal-dev/wave.md"), /`asterion\/1-tech-and-seeds\.md`, «Волна — одним заходом»/);
  assert.match(read("agents/dev-checker.md"), /техпроект волны — `asterion\/1-tech\.md`/);
  assert.ok(existsSync(join(plugin, "skills/asterion/1-tech.md")));
});

test("T-1200 AC-25: asterion/7-questions.md — откат по открытому PR не опирается на сверку после слияния; слитое Астерион смотрит сам в любой полосе", () => {
  const s = read("skills/asterion/7-questions.md");
  const line = s.split("\n").find((l) => l.startsWith("- PR открыт и не слит"));
  assert.ok(line, "строка «PR открыт и не слит»");
  assert.doesNotMatch(line, /итог проверит сверка после слияния/);
  assert.match(line, /в любой полосе/);
  assert.match(line, /«Астерион: после слияния PR #N проверил, расхождений нет»/, "отметка — прежняя метка");
  assert.match(line, /доделка/);
});
