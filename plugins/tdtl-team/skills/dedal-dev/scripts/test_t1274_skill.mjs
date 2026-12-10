// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1274_skill.mjs
// T-1274: личное сообщение людям (send_message, push) — только в правиле «Личное сообщение» (dedal-dev/tracker.md);
// принимающий новой задачи — одно место (dedal-dev/create.md), остальные навыки ссылаются.
// asterion, munin и take-task — стоп-список плагина (D-0041), их здесь не проверяем.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";

const skills = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const agents = join(skills, "..", "agents");
const SKIP = new Set(["asterion", "munin", "take-task"]);
const md = (dir) => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  if (statSync(p).isDirectory()) return f === "scripts" || SKIP.has(f) ? [] : md(p);
  return f.endsWith(".md") ? [p] : [];
});
const files = [...md(skills), ...md(agents)];

test("send_message, PushNotification, «push Ерлану» — только в строке «Личное сообщение» tracker.md", () => {
  const hits = [];
  for (const f of files) {
    readFileSync(f, "utf8").split("\n").forEach((l, i) => {
      if (/send_message|PushNotification|push Ерлан/.test(l) && !l.startsWith("- **Личное сообщение** (`send_message`, push) — только: стоит вся линия, деньги, боевая база."))
        hits.push(`${relative(skills, f)}:${i + 1}`);
    });
  }
  assert.deepEqual(hits, []);
  assert.match(readFileSync(join(skills, "dedal-dev", "tracker.md"), "utf8"), /^- \*\*Личное сообщение\*\* \(`send_message`, push\) — только: стоит вся линия, деньги, боевая база\./m);
});

test("принимающий новой задачи — раздел в create.md; pm, wave, new-task ссылаются на него", () => {
  const c = readFileSync(join(skills, "dedal-dev", "create.md"), "utf8");
  assert.match(c, /## Принимающий новой задачи/);
  assert.match(c, /Ошибка по листу Голема или тестировщика — Даниил \(D-0140 п\.1\)/);
  assert.match(c, /Задача волны \(в «зависит от» узла\) — принимающий узла/);
  for (const f of ["pm/SKILL.md", "wave/SKILL.md", "new-task/SKILL.md"])
    assert.match(readFileSync(join(skills, f), "utf8"), /`dedal-dev\/create\.md`, «Принимающий новой задачи»/, f);
  assert.doesNotMatch(readFileSync(join(skills, "wave", "SKILL.md"), "utf8"), /принимающий — владелец линии/);
});
