// T-2081: расход одного запуска Дедала ограничен — модель, куски, ожидание, круги, потолок цены.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const dd = (f) => readFileSync(join(plugin, "skills", "dedal-dev", f), "utf8");
const agent = (f) => readFileSync(join(plugin, "agents", f), "utf8");
const line = (text, start) => text.split("\n").find((l) => l.startsWith(start)) ?? assert.fail(`нет строки «${start}»`);

test("AC-1: база сама по себе — не повод для opus у тестов и исполнителя; доступ, деньги, данные клиентов — opus", () => {
  const roles = dd("roles.md");
  const model = (r) => line(roles, r).split("|")[3];
  assert.equal(model("| тесты до кода |"), " sonnet; opus — доступ, деньги, данные клиентов ");
  assert.equal(model("| исполнитель |"), " sonnet; opus — там же и два возврата ревьюера ");
  assert.match(line(roles, "| ревьюер |"), /\| opus \|/);
  const m = line(dd("refs/ceiling.md"), "**Модель**");
  assert.match(m, /база сама по себе — ещё не opus/);
  assert.match(m, /Opus — когда задача решает, кто что видит или делает: новая или изменённая политика, права на функцию/);
  assert.match(m, /Сомневаешься — opus/);
  assert.doesNotMatch(agent("dev-executor.md"), /база, доступ, деньги/);
});

test("AC-2: тесты и исполнитель — куском до трёх пунктов, следующий кусок новым вызовом", () => {
  const p = line(dd("refs/ceiling.md"), "**Куски**");
  assert.match(p, /не больше трёх пунктов «Готово, когда»/);
  assert.match(p, /новый вызов[^.]*не продолжение/);
  assert.match(p, /Сначала все куски тестов, каждый под своим замком, потом код/);
  assert.match(dd("refs/one-session.md"), /пунктов «Готово, когда» не больше трёх/);
  for (const a of ["dev-executor.md", "spec-tests.md"]) assert.match(agent(a), /Назван кусок — делаешь только его/, a);
});

test("AC-3: роль не ждёт прогон дольше пяти минут", () => {
  assert.match(line(dd("refs/ceiling.md"), "**Куски**"), /Прогон дольше пяти минут роль не ждёт/);
  for (const a of ["dev-executor.md", "spec-tests.md"]) assert.match(agent(a), /прогон дольше пяти минут не ждёшь/i, a);
});

test("AC-4: полная проверка базы Орды в сессии не гоняется, пока CI Орды включён", () => {
  assert.match(dd("tradelab-orda.md"), /Полную проверку базы у себя не гоняешь, пока CI Орды включён/);
});

test("AC-5: третий круг — последний без вопроса; доступ, деньги и данные в остаток не уходят", () => {
  const c = dd("refs/ceiling.md");
  assert.match(c, /Круг 3 идёт сам/);
  assert.doesNotMatch(c, /Круги 3, 4 и 5|пятого круга/);
  assert.match(c, /Блокер в круге 3 — остановка и Q-… с советом: чинить дальше или слить с записанным остатком/);
  assert.match(c, /доступ, деньги, потеря данных, замок и правки проверок — никогда/);
});

test("AC-6: потолок цены запуска — до каждого вызова роли", () => {
  const p = line(dd("refs/ceiling.md"), "**Потолок запуска**");
  assert.match(p, /до каждого вызова роли/);
  assert.match(p, /run-usage\.mjs --since/);
  assert.match(p, /40 \$/);
  assert.match(p, /четыре часа/);
  assert.match(p, /`op_step` `wait`: `code` «срок»[^.]*`due_at` через 10 минут/);
  assert.match(p, /Второй потолок подряд без нового коммита — вопрос человеку/);
  assert.match(dd("studio-call.md"), /Потолок запуска — `wait`, `code` «срок»/);
  assert.match(line(dd("task.md"), "**7. Код**"), /кусками, `refs\/ceiling\.md`/);
});
