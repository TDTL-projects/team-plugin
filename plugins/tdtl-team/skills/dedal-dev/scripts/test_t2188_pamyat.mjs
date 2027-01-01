// T-2188: память ролей — ожидание без агента, один пакет на задачу, предел 250 тысяч, уроки из спеки, часть — новым запуском.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (...p) => readFileSync(join(plugin, ...p), "utf8");
const dd = (f) => read("skills", "dedal-dev", f);
const agent = (a) => read("agents", `${a}.md`);
const line = (t, s) => t.split("\n").find((l) => l.startsWith(s)) ?? assert.fail(`нет строки «${s}»`);
const packet = () => dd("refs/packet.md");

test("T-2188 AC-2: долгий прогон роль отдаёт с файлом состояния, дальше — новый вызов", () => {
  const s = packet().split("## Прогон дольше пяти минут")[1] ?? assert.fail("нет раздела");
  assert.match(s, /state-<номер>\.md/);
  for (const w of ["сделано", "осталось", "команда прогона"]) assert.ok(s.includes(w), w);
  assert.match(s, /run_in_background/);
  assert.match(s, /новый вызов роли/);
  for (const a of ["spec-tests", "dev-executor"]) assert.match(agent(a), /`ПРОГОН: <файл состояния>`/, a);
  assert.match(line(dd("refs/ceiling.md"), "**Ожидание"), /refs\/packet\.md/);
});
test("T-2188 AC-2: полную матрицу и перепись tradelab-app гоняет CI, роль — папку своего объекта", () => {
  for (const t of [packet(), agent("dev-executor"), agent("spec-tests")]) assert.match(t, /db-build\.mjs --folder/);
  assert.match(packet(), /Полную матрицу и перепись[^.]*CI/);
});
test("T-2188 AC-3: пакет собирает разведчик, дополняют роли, начинают с него все трое", () => {
  assert.match(packet(), /specs\/T-xxxx\/packet\.md/);
  assert.match(packet(), /`scout`/);
  assert.match(packet(), /места, а не куски кода/);
  for (const a of ["spec-tests", "dev-executor", "reviewer"]) assert.match(agent(a), /specs\/T-xxxx\/packet\.md/, a);
  for (const a of ["spec-tests", "dev-executor"]) assert.match(agent(a), /допиши в пакет/, a);
  assert.match(agent("scout"), /«пакет»[^.]*до сорока строк/);
  for (const f of ["task.md", "wave.md"]) assert.ok(dd(f).includes("refs/packet.md"), f);
});
test("T-2188 AC-3: пакет — подсказка: искать самому можно, ревьюер судит по диффу, данных клиентов нет", () => {
  assert.match(packet(), /Пакет — подсказка/);
  assert.match(agent("reviewer"), /Пакет[^.]*не доказательство/);
  assert.match(packet(), /Данных клиентов/);
});
test("T-2188 AC-4: предел тестов и исполнителя — 250 тысяч; с базой — не больше двух пунктов за вызов", () => {
  for (const a of ["spec-tests", "dev-executor"]) assert.match(agent(a), /^autoCompactWindow: 250000$/m, a);
  assert.match(agent("reviewer"), /^autoCompactWindow: 200000$/m);
  assert.match(line(dd("refs/ceiling.md"), "**Куски**"), /меняет базу — не больше двух/);
});
test("T-2188 AC-5: исполнитель берёт уроки из «Проверок» спеки, общий файл — только без неё", () => {
  const l = line(agent("dev-executor"), "- Уроки");
  assert.match(l, /«Проверках» спеки/);
  assert.match(l, /нет[^.]*`specs\/LESSONS\.md`/);
});
test("T-2188 AC-6: часть готова — запуск закончен; круг ревьюера — новый вызов", () => {
  const l = line(dd("refs/ceiling.md"), "**Часть — новый запуск");
  assert.match(l, /слит или стоит с меткой/);
  assert.match(l, /новый запуск или тред/);
  assert.match(l, /packet\.md/);
  assert.match(line(dd("return.md"), "- **Круг 2 и дальше**"), /новым вызовом, не продолжением/);
});
