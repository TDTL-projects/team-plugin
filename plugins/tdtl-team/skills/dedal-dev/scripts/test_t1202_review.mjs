// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1202_review.mjs
// T-1202, блокеры ревьюера круга 1: повтор находки Голема не прячется в «Уже решено»;
// тест-повтор быстрого режима защищён промптами исполнителя и ревьюера.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const skills = join(here, "..", "..");
const read = (p) => readFileSync(p, "utf8");
const point = (text, start, next) => {
  const i = text.indexOf(start);
  assert.ok(i >= 0, `нет «${start}»`);
  const j = text.indexOf(next, i + start.length);
  assert.ok(j > i, `нет «${next}» после «${start}»`);
  return text.slice(i, j);
};

test("T-1202 AC-5: повтор по просьбе снова виден — остаётся в таблице при любом решении decisions.json", () => {
  const g = read(join(skills, "golem", "SKILL.md"));
  const sc = point(g, "**Повтор находки** (T-1202)", "`scenarios.md` написан");
  assert.match(sc, /снова видна[^\n]*остаётся в таблице при любом решении из `decisions\.json`/);
  assert.match(sc, /«Повтор» — <id прогона> <id находки>/);
  const p4 = point(g, "4. Лист проблем — комментарием", "\n5. ");
  assert.match(p4, /кроме сценария «повтор <id прогона> <id находки>»/);
});

test("T-1202 AC-3: быстрый — исполнитель тест-повтор не меняет, ревьюер проверяет git diff от коммита теста", () => {
  const f = read(join(skills, "dedal-dev", "fast.md"));
  const p3 = point(f, "## 3. Код — исполнитель", "## 4. Проверки у себя");
  assert.match(p3, /[Ии]сполнителю в промпт[^\n]*«тест-повтор <путь> не меняешь»/);
  const p6 = point(f, "## 6. Ревьюер", "## 7. PR и CI");
  assert.match(p6, /`git diff <хеш> HEAD -- <путь>` пуст[^\n]*не пуст — блокер/);
});
