// T-2158: расход вдвое меньше — модель по куску, предел разговора, усилия, число и частота тестов.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (...p) => readFileSync(join(plugin, ...p), "utf8");
const front = (a, k) => read("agents", `${a}.md`).match(/^---\n([\s\S]*?)\n---\n/)[1].match(new RegExp(`^${k}: (\\S+)$`, "m"))?.[1];
const line = (t, s) => t.split("\n").find((l) => l.startsWith(s)) ?? assert.fail(`нет строки «${s}»`);
const ceiling = read("skills", "dedal-dev", "refs", "ceiling.md");

test("T-2158 AC-2: модель выбирают по куску; доступ и деньги остаются на opus", () => {
  const m = line(ceiling, "**Модель**");
  assert.match(m, /на кусок, а не на задачу: доступ и деньги — отдельным куском на opus/);
  assert.match(m, /Сомневаешься — opus/);
});

test("T-2158 AC-3: у ролей есть предел разговора, у ведущей — около 200 тысяч", () => {
  for (const [a, max] of [["spec-tests", 150000], ["dev-executor", 150000], ["reviewer", 200000]]) {
    const w = Number(front(a, "autoCompactWindow"));
    assert.ok(w >= 100000 && w <= max, `${a}: ${w}`);
  }
  assert.match(line(ceiling, "**Размер разговора"), /около 200 тысяч/);
});

test("T-2158 AC-4: тесты — medium, на opus — high; ревьюер — high", () => {
  assert.equal(front("spec-tests", "model"), "sonnet");
  assert.equal(front("spec-tests", "effort"), "medium");
  assert.equal(front("reviewer", "effort"), "high");
  assert.match(line(read("skills", "dedal-dev", "roles.md"), "**Effort**"), /тесты и исполнитель на opus — `effort: high`/);
});

test("T-2158 AC-5: редкое не тестируют, важное — всегда; экраны и мутации — один раз на законченном коде", () => {
  const t = line(read("agents", "spec-tests.md"), "- Больше тестов — не лучше");
  assert.match(t, /по одному тесту на важный отказ/);
  assert.match(t, /Доступ, вход, деньги, данные клиентов, потеря данных и «обязательный тест» — всегда с тестом/);
  for (const f of [["agents", "dev-executor.md"], ["skills", "dedal-dev", "refs", "short-checks.md"]]) {
    assert.match(read(...f), /один раз, на законченном коде/, f.join("/"));
    assert.match(read(...f), /если меняешь таблицу, политику, права или функцию с правами владельца tradelab-app/, f.join("/"));
  }
});

test("T-2158 AC-4: линия ТД+XP зовёт тесты про доступ, деньги и данные клиентов на opus", () => {
  assert.match(read("skills", "take-task", "steps.md"), /^`spec-tests`.*Доступ, деньги, данные клиентов — opus, `effort: high`/m);
});

test("T-2158 AC-6: цену треда проекта берут из get_session", () => {
  assert.match(read("skills", "dedal-dev", "cost.md"), /`get_session` без аргументов, `external_metadata\.usage\.cost_usd`/);
});
