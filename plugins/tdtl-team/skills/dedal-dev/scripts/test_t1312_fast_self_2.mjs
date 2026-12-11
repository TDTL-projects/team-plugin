// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1312_fast_self_2.mjs
// T-1312, блокер ревьюера круга 1: «Итог роли» в roles.md — пишущий сам в быстром режиме читает файл ревьюера,
// чтобы чинить, но только блокеры; мелочи в этом круге не чинит. Спека — specs/T-1312/spec.md, AC-6.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const roles = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "roles.md"), "utf8");

test("T-1312 AC-6: roles.md «Итог роли» — пишешь сам: файл ревьюера читаешь, чтобы чинить, только блокеры, мелочи не чинишь", () => {
  const p = roles.split("\n").find((l) => l.startsWith("**Итог роли — не в разговор.**"));
  assert.ok(p, "нет абзаца «Итог роли»");
  assert.match(p, /лишь решая остановку, а пишешь сам \(быстрый\) — и чтобы чинить: только блокеры, мелочи в этом круге не чинишь \(`take-task\/steps\.md` п\.6\)/);
  assert.match(p, /передай исполнителю как есть \(от ревьюера — без мелочей\)/);
});
