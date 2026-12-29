// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1948_types.mjs
// T-1948: проверка типов на своих тестах — до коммита замка; правило изложено один раз, в agents/spec-tests.md, «Замок».
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (f) => readFileSync(join(plugin, f), "utf8");
const part = (text, head) => {
  const i = text.indexOf(`\n## ${head}`);
  assert.ok(i >= 0, `нет раздела «${head}»`);
  const j = text.indexOf("\n## ", i + 4);
  return text.slice(i, j < 0 ? undefined : j);
};
// одно предложение, в котором есть все якоря
const sentence = (text, anchors, what) => {
  const s = text.split(/\n|(?<=\.)\s+(?=[«`*А-ЯЁA-Z])/).find((x) => anchors.every((a) => a.test(x)));
  assert.ok(s, `нет предложения: ${what}`);
};
const lock = () => part(read("agents/spec-tests.md"), "Замок");

test("T-1948 AC-1: «Замок» — перед коммитом замка проверка типов репозитория, ошибки в своих тестах исправляются", () => {
  sentence(
    lock(),
    [/(перед|до) коммит[а-яё]+ (с )?зам(о)?к/i, /провер[а-яё]+ типов/i, /исправ/i, /(своих|твоих) тестов/i],
    "«перед коммитом замка — проверка типов репозитория, ошибки в файлах своих тестов исправить»",
  );
  assert.match(lock(), /команд[а-яё]+[^\n]{0,60}`CLAUDE\.md`|`CLAUDE\.md`[^\n]{0,60}команд/i, "команда — из CLAUDE.md репозитория, а не одна на всех");
  sentence(lock(), [/не повтор CI/i, /оставлен[а-яё]* CI|и тогда/i], "это не повтор CI: шаг делается и тогда, когда остальные типы оставлены CI (data.md, 1)");
  sentence(lock(), [/команд/i, /охватыв/i, /(твоих|своих) тестов/i], "команда охватывает файлы своих тестов (data.md, 2)");
  assert.match(lock(), /`deno check <файлы>`/, "для тестов на Deno — `deno check <файлы>` (data.md, 2)");
});

test("T-1948 AC-2: допустима только ошибка из-за того, что кода задачи ещё нет; такие ошибки — в ответе", () => {
  sentence(lock(), [/ошибк|допуст/i, /только/i, /кода( задачи)? (ещё )?нет/i], "«допустима только ошибка из-за того, что кода задачи ещё нет»");
  sentence(lock(), [/файл/i, /функци/i, /поля/i, /завед/i], "нет файла, функции или поля, которые заведёт задача");
  const a = part(read("agents/spec-tests.md"), "Ответ исполнителю");
  const m = a.match(/ошибк[а-яё]* типов[^\n]*?(какого кода|ждут)/i);
  assert.ok(m, "в «Ответ исполнителю» нет списка оставшихся ошибок типов и какого кода они ждут (data.md, 4)");
  assert.ok(m.index < a.indexOf("Больше ничего"), "список ошибок типов стоит после «Больше ничего»");
});

test("T-1948 AC-3: short-checks.md, «Исправление без второго круга» — ссылка на правило, без второго изложения", () => {
  const p = part(read("skills/dedal-dev/refs/short-checks.md"), "Исправление без второго круга");
  const l = p.split("\n").find((x) => /тип/i.test(x) && /spec-tests(\.md)?`?,? «Замок»/.test(x));
  assert.ok(l, "нет строки про типы со ссылкой на `agents/spec-tests.md`, «Замок»");
  for (const again of [/deno check/i, /кода( задачи)? ещё нет/i, /из-за среды/i, /не проверен/i, /CLAUDE\.md/]) {
    assert.doesNotMatch(p, again, "правило пересказано второй раз");
  }
});

test("T-1948 AC-4: действует и для следующих замков; без проверки типов шаг пропускается, из-за среды — «не проверено»", () => {
  sentence(lock(), [/tests-N\.lock/, /тип|шаг/i], "правило типов действует и для следующих замков (`tests-N.lock`)");
  sentence(lock(), [/(нет|без) проверки типов|проверки типов (в [а-яё]+ )?нет/i, /пропуска/i], "в репозитории без проверки типов шаг пропускается");
  sentence(lock(), [/не охватывает/i, /пропуска/i, /в ответе/i], "команда тестов не охватывает и другой нет — шаг пропущен, это в ответе (data.md, 2)");
  sentence(lock(), [/из-за среды/i, /в ответе/i, /не проверен/i], "не запустилась из-за среды — в ответе «типы не проверены» (data.md, 3)");
  assert.match(lock(), /зел[её]н[а-яё]+ не называ|не называ[а-яё]+ [^.\n]{0,20}зел[её]н/i, "непроверенное зелёным не называется (data.md, 3)");
});
