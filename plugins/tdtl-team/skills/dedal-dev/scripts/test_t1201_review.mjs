// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1201_review.mjs
// T-1201, ревьюер круг 1 (мелочи, взяты в работу): мелочи быстрой пачки, один файл итога круга, повтор неисправленного блокера,
// источник полосы 1 после смены сессии, задачи круга в frame.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const skills = join(here, "..", "..");
const read = (p) => readFileSync(p, "utf8");
const dd = (f) => read(join(skills, "dedal-dev", f));
const line = (text, start) => {
  const l = text.split("\n").find((x) => x.startsWith(start));
  assert.ok(l, `нет строки «${start}»`);
  return l;
};

test("T-1201 AC-5: быстрая пачка — мелочи в «отложено» списком, как steps.md п.6", () => {
  const f = dd("fast.md");
  assert.match(f, /отложено — мелочи списком/);
  assert.doesNotMatch(f, /отложено — … \(почему\)/);
});

test("T-1201 AC-5: итог круга у Дедала — один файл для steps.md п.6; frame — с задачами круга", () => {
  const r = dd("return.md");
  assert.match(r, /`\$D\/review-<круг>\.md` в блоке `take-task\/steps\.md` п\.6 — это `<папка задачи>\/reviewer-<круг>\.md`/);
  assert.match(r, /`--task` — каждая задача с блокерами круга/);
  assert.match(r, /после последнего круга/);
  assert.match(dd("roles.md"), /передай исполнителю как есть \(от ревьюера — без мелочей\)/);
});

test("T-1201 AC-2: неисправленный блокер в следующем круге — снова со своей рамкой; рамка — одной строкой", () => {
  const r = read(join(skills, "..", "agents", "reviewer.md"));
  assert.match(r, /[Нн]е исправлен[^\n]*снова блокером со своей рамкой/);
  assert.match(r, /рамка — одной строкой/);
});

test("T-1201 AC-6: полоса 1 для сверки — по журнальной строке «gate: полоса N»", () => {
  assert.match(line(dd("task.md"), "**15. Сверка — Астерион.**"), /строка «gate: полоса 1/);
});
