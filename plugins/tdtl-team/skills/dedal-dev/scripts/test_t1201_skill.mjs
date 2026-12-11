// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1201_skill.mjs
// T-1201 пп.2–4 и хвосты T-1200 PR 3: рамка круга исправления, второй круг ревьюера по диффу между кругами,
// возврат одной задачи, мелочи не исполнителю, полоса 1 без сверки после слияния.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const skills = join(here, "..", "..");
const agents = join(skills, "..", "agents");
const read = (p) => readFileSync(p, "utf8");
const dd = (f) => read(join(skills, "dedal-dev", f));
const steps = read(join(skills, "take-task", "steps.md"));
const part = (text, head) => {
  const i = text.indexOf(`\n## ${head}`);
  assert.ok(i >= 0, `нет раздела «${head}»`);
  const j = text.indexOf("\n## ", i + 4);
  return text.slice(i, j < 0 ? undefined : j);
};
const line = (text, start) => {
  const l = text.split("\n").find((x) => x.startsWith(start));
  assert.ok(l, `нет строки «${start}»`);
  return l;
};

test("T-1201 AC-1: dev-executor — круг исправления только в рамках блокеров, мелочи не чинит, шире — СТОП", () => {
  const s = part(read(join(agents, "dev-executor.md")), "Круг исправления");
  assert.match(s, /только файлы из рамок блокеров/);
  assert.match(s, /«править только <файлы>»/);
  assert.match(s, /[Мм]елоч/);
  assert.match(s, /`СТОП: шире рамки — /);
  assert.match(s, /не правишь/);
});

test("T-1201 AC-2: reviewer — круг 2 и дальше по диффу между кругами, вне рамки — блокер, п.1 и п.8 по всей ветке, круг целиком", () => {
  const r = read(join(agents, "reviewer.md"));
  assert.match(r, /git diff origin\/<база>\.\.\.HEAD/, "первый круг — весь дифф против базы, как раньше");
  const i = r.indexOf("**Круг 2 и дальше**");
  assert.ok(i >= 0, "нет «Круг 2 и дальше»");
  const p = r.slice(i, r.indexOf("\n\n", i) < 0 ? undefined : r.indexOf("\n\n", i));
  assert.match(p, /git diff <R>\.\.HEAD/);
  assert.match(p, /каждый блокер прошлого круга/);
  assert.match(p, /вне рамок[^\n]*блокер/);
  assert.match(p, /gate\.mjs frame/);
  assert.match(p, /[Пп]\.1[^\n]*п\.8[^\n]*по всей ветке/);
  assert.match(p, /[Кк]руг целиком/);
  for (const w of [/не предок/, /merge-коммит/, /код 2/, /не назвал/]) assert.match(p, w);
});

test("T-1201 AC-4: steps.md п.6 — чинить в рамке, шире — «Остановка»; круг 2 через gate.mjs frame; мелочи — «отложено»", () => {
  const p6 = steps.slice(steps.indexOf("## 6. Ревьюер"), steps.indexOf("## 7. PR и CI"));
  assert.match(p6, /в рамке блокера \(«править только <файлы>»\)/);
  assert.match(p6, /шире —[^\n]*«Остановка»/);
  assert.match(p6, /\*\*Круг 2 и дальше\*\* \(T-1201\)/);
  assert.match(p6, /gate\.mjs" frame --task T-xxxx --changed/);
  assert.match(p6, /git diff --name-status --no-renames "\$R" HEAD/);
  assert.match(p6, /git merge-base --is-ancestor "\$R" HEAD/);
  assert.match(p6, /git rev-list --merges "\$R\.\.HEAD"/);
  assert.match(p6, /[Кк]руг целиком/);
  assert.match(p6, /отложено — мелочи/);
  assert.match(p6, /[Мм]елочи в этом круге не чинишь/);
});

test("T-1201 AC-5: dedal-dev — return.md в таблице ядра; исполнителю только блокеры; одна задача; мелочи — задача хвостов", () => {
  assert.ok(existsSync(join(skills, "dedal-dev", "return.md")));
  const core = dd("SKILL.md");
  assert.ok(core.split("\n").some((l) => l.startsWith("|") && l.includes("`return.md`")), "нет строки таблицы с return.md");
  const ret = dd("return.md");
  assert.match(ret, /[Оо]дна задача/);
  assert.match(ret, /её коммиты/);
  assert.match(ret, /reviewer-<круг>-small\.md/);
  assert.match(ret, /задач[уа] хвостов/);
  assert.match(ret, /T-1130/);
  assert.match(ret, /`take-task\/steps\.md`, п\.6, «Круг 2 и дальше»/);
  assert.match(ret, /СТОП: шире рамки/);
  const roles = dd("roles.md");
  assert.match(roles, /[Ии]сполнителю — только блокеры/);
  assert.doesNotMatch(roles, /передай исполнителю как есть\./, "весь отчёт ревьюера исполнителю не идёт");
  assert.match(part(dd("fast.md"), "6. Ревьюер"), /`return\.md`/);
  assert.match(line(dd("task.md"), "**9. Ревьюер**"), /`return\.md`/);
  assert.match(dd("wave.md"), /ревьюер — на PR целиком, возврат — одной задаче \(`return\.md`\)/);
  assert.match(line(dd("wave.md"), "**14. Итог**"), /хвост/);
});

test("T-1201 AC-6: полоса 1 — без просьбы о сверке после слияния; «полоса 1, сверки нет» — нормальный исход", () => {
  const p15 = line(dd("task.md"), "**15. Сверка — Астерион.**");
  assert.match(p15, /[Пп]олоса 1[^\n]*просьбы нет/);
  assert.match(p15, /gate\.mjs pr/);
  assert.match(p15, /«Астерион: после слияния PR #N — полоса 1, сверки нет»/);
  const b = line(dd("start.md"), "4в. ");
  assert.match(b, /полоса 1 — без просьбы/);
  assert.match(b, /«полоса 1, сверки нет»/);
});
