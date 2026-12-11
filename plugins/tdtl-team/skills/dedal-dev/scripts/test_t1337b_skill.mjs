// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1337b_skill.mjs
// T-1337, оговорки: PR открыт и задача «На проверке» (поставил трекер) — при остановке и по ответу статус не трогаешь, «чего ждём» — как в «Конец запуска»,
// ждёшь записью вида «остановка» с `waiting`. Правило — tracker.md; «Конец запуска» ядра и 4б start.md ссылаются на него.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dir, f), "utf8");
const REF = "PR открыт — `tracker.md`, «Статус, пока PR открыт»";

test("tracker.md: при открытом PR и «На проверке» — остановка и ответ не трогают статус, «чего ждём» — по «Концу запуска»", () => {
  const line = read("tracker.md").split("\n").find((l) => l.startsWith("- **Статус, пока PR открыт**"));
  assert.ok(line);
  assert.match(line, /PR открыт и задача «На проверке» — при остановке и по ответу статус не трогаешь; «чего ждём» — как в «Конец запуска» \(Q-…, «полный прогон …», причина\); ждёшь записью вида «остановка» с `waiting`\./);
  assert.doesNotMatch(line, /статус и «чего ждём» не трогаешь/);
});

test("«Конец запуска» ядра: «Ожидание» при остановке — со ссылкой на правило открытого PR", () => {
  const core = read("SKILL.md");
  const end = core.slice(core.indexOf("\n## Конец запуска\n"), core.indexOf("\n## Чего не делаешь\n"));
  assert.ok(end.includes(`задаче — «Ожидание» (${REF})`));
});

test("start.md 4б: перевод статуса по ответу — со ссылкой на правило открытого PR", () => {
  const b = read("start.md").split("\n").find((l) => l.startsWith("4б. "));
  assert.ok(b.includes(`вместе с переводом статуса (${REF})`));
});
