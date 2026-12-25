// T-1199 п.3 (D-0147): вердикты Дедалу — отдельный запуск Астериона (seed_check, просьба «Астерион, …» в задаче),
// не субагент dev-checker под ключом «Астерион» в сессии Дедала.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dir, f), "utf8");
const md = readdirSync(dir).filter((f) => f.endsWith(".md"));
const agent = readFileSync(join(dir, "..", "..", "agents", "dev-checker.md"), "utf8");

test("в dedal-dev и dev-checker нет записи ключом «Астерион» и вызова dev-checker за вердиктом", () => {
  for (const [f, s] of [...md.map((f) => [f, read(f)]), ["dev-checker.md", agent]]) {
    assert.doesNotMatch(s, /подключени\S* (трекера участника )?«Астерион»/, f);
    assert.doesNotMatch(s, /зови `dev-checker`/, f);
    assert.doesNotMatch(s, /Пиши подключением/, f);
  }
  assert.match(read("SKILL.md"), /Коннектор «Астерион» в запуске Дедала не нужен и не используется/);
});

test("dev-checker — только вопрос без вердикта, в трекер не пишет", () => {
  assert.match(read("roles.md"), /\| проверяющий \| `dev-checker` \| opus \| только вопрос без вердикта/);
  assert.match(agent, /В трекер не пишешь ничего/);
  assert.doesNotMatch(agent, /add_worklog|add_comment/);
});

test("просьбы начинаются ровно с «Астерион, », зерно — seed_check и конец запуска записью вида «ход»", () => {
  const asks = [...read("task.md").matchAll(/«Астерион, [^»]/g), ...read("seed.md").matchAll(/«Астерион, [^»]/g), ...read("wave.md").matchAll(/«Астерион, [^»]/g)];
  assert.ok(asks.length >= 7, `просьб в task.md и wave.md: ${asks.length}`);   // T-1629 (D-0209): техпроект и зёрна волны - одна просьба, цепочки - одна на волну
  const p3 = read("seed.md").split("\n").find((l) => l.startsWith("**3. Проверка до кода"));   // T-1417: пп.1–3 — seed.md
  assert.match(p3, /`seed_check`/);
  assert.match(p3, /записью вида «ход» «Дедал: запуск закончен — /);
  assert.match(p3, /не «остановка»/);
});
