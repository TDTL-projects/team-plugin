// T-1800: подготовка данных в своём тесте — без остановки; с третьего круга держит только важное; новый matrix-setup читают на PR волны.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (f) => readFileSync(join(plugin, f), "utf8");
const line = (s, start) => s.split("\n").find((l) => l.startsWith(start)) ?? "";

test("подготовка данных: правится без остановки, но проверки, люди и доступ те же", () => {
  assert.match(line(read("skills/dedal-dev/refs/short-checks.md"), "- **Подготовка данных в своём тесте**"), /без остановки, когда проверки те же[^\n]*`refs\/test-setup\.md`/);
  const s = read("skills/dedal-dev/refs/test-setup.md");
  assert.match(s, /которого ещё нет в базе PR/);
  assert.match(s, /пишет новый замок `tests-N\.lock`/);
  for (const must of [
    /Утверждения, ожидаемые значения, число проверок и условия пропуска не меняются/,
    /Значения и число объектов, от которых зависит утверждение, те же/,
    /Чужой объект в тесте «кому нельзя» остаётся, и видно, что он создан/,
    /не заменены заглушкой/,
    /`matrix-setup\*\.sql` и всё, что назвал `scripts\/stop-list\.sh`, — по прежним правилам, с вердиктом/,
    /каждая задетая проверка краснеет/,
  ]) assert.match(s, must);
  assert.match(line(read("agents/reviewer.md"), "1. **Замок тестов**"), /Изменён — блокирует\. Исключение — подготовка данных[^\n]*каждое из шести условий[^\n]*хоть одно неверно или не доказано — блокирует/);
});

test("исключение названо везде, где сказано «только четыре случая», — иначе правила спорят", () => {
  for (const f of ["skills/take-task/steps.md", "skills/dedal-dev/refs/ceiling.md", "skills/dedal-dev/refs/one-session.md", "agents/dev-executor.md", "agents/reviewer.md"])
    assert.match(read(f), /test-setup\.md/, f);
  assert.match(read("agents/reviewer.md"), /подготовка данных по п\.1 не в счёт/);
  assert.match(read("skills/dedal-dev/refs/test-setup.md"), /`gate\.mjs pr` напишет «замок изменён»/);
});

test("с третьего круга зёрна и техпроект держат только доступ, деньги, данные, форма и вопрос человеку", () => {
  const a = line(read("skills/asterion/1-tech-and-seeds.md"), "**С третьего круга**");
  assert.match(a, /держит только: доступ, вход, права; деньги; потеря или порча данных/);
  assert.match(a, /Остальное — «к сведению» с готовым текстом/);
  assert.match(read("skills/dedal-dev/refs/wave-rounds.md"), /С третьего круга держат только доступ/);
  assert.match(read("skills/dedal-dev/seed.md"), /третий без «готово» — остановка/);
  assert.match(read("agents/spec-tests.md"), /главнее спорной строки зерна или техпроекта: это не `СТОП`/);
  assert.match(a, /обход сторожа или неназванная правка проверок/);
});

test("новый matrix-setup: на PR волны Астерион читает его целиком", () => {
  assert.match(line(read("skills/asterion/2-checks-in-pr.md"), "**В волне**"), /Исключение — новый `db\/<объект>\/matrix-setup\*\.sql`[^\n]*читаешь его целиком/);
});
