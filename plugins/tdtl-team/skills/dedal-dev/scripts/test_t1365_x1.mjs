// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1365_x1.mjs
// T-1365 Х1 (аудит T-1310): подпись модели — учёт. check-commits только сообщает (код 0), историю ради подписи не переписываем,
// --force не пушим, ревьюер ради подписи не повторяется; модель роли — в run-usage. Спека — specs/T-1365/spec.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { unsigned, main } from "./check-commits.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const roles = readFileSync(join(here, "..", "roles.md"), "utf8");
const rolesSection = (() => {
  const i = roles.indexOf("## Роли");
  assert.ok(i >= 0, "нет раздела «Роли»");
  const j = roles.indexOf("\n## ", i + 3);
  return roles.slice(i, j < 0 ? undefined : j);
})();
const capture = (fn) => {
  const out = [], l = console.log;
  console.log = (x) => out.push(String(x));
  try { return { code: fn(), out: out.join("\n") }; } finally { console.log = l; }
};
const LOG = (commits) => commits.map(([sha, body]) => `${sha}\0${body}\x1e`).join("\n");

test("T-1365 AC-1: check-commits без подписи — код 0 и строка учёта (хэш, история не переписывается, run-usage)", () => {
  const r = capture(() => main(LOG([["aaaaaaa1", "x\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"], ["ccccccc3deadbeef", "без подписи"]])));
  assert.equal(r.code, 0);
  assert.match(r.out, /ccccccc3/);
  assert.doesNotMatch(r.out, /aaaaaaa1/);
  assert.match(r.out, /историю не переписываем/);
  assert.match(r.out, /run-usage/);
});

test("T-1365 AC-1: все подписаны — код 0; заглушка и «Claude Code» по-прежнему не подпись", () => {
  const r = capture(() => main(LOG([["aaaaaaa1", "x\n\nCo-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"]])));
  assert.equal(r.code, 0);
  assert.match(r.out, /все коммиты с подписью модели/);
  assert.deepEqual(unsigned(LOG([["bbbbbbb2", "x\n\nCo-Authored-By: Claude <модель> <noreply@anthropic.com>"], ["ddddddd4", "x\n\nCo-Authored-By: Claude Code <noreply@anthropic.com>"]])), ["bbbbbbb2", "ddddddd4"]);
});

test("T-1365 AC-2: roles.md — без переписывания истории, force-push и повторного ревьюера ради подписи", () => {
  for (const bad of [/\brebase\b/, /--amend/, /--force/, /ревьюер на новый коммит/]) assert.doesNotMatch(rolesSection, bad);
  assert.match(rolesSection, /историю не переписываешь/);
  assert.match(rolesSection, /ревьюер[^.]{0,60}не повторя/);
  assert.match(rolesSection, /видом «ход»/);
  assert.match(rolesSection, /run-usage/);
});

test("T-1365 AC-3: roles.md — подпись в каждом коммите роли и проверка до PR остаются", () => {
  assert.match(rolesSection, /каждый коммит роли кончается строкой `Co-Authored-By: Claude <модель> <noreply@anthropic\.com>`/);
  assert.match(rolesSection, /git -C <worktree> fetch -q origin <база>/);
  assert.match(rolesSection, /log --no-merges --format=/);
  assert.match(rolesSection, /check-commits\.mjs/);
});
