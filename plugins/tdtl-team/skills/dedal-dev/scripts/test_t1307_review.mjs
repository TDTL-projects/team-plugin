// T-1307, ревьюер: пуш до PR сохраняет работу (CI на ветку без PR не идёт); подпись модели — пуш без upstream;
// общий файл в take-task — остановка «слияние PR #N: общий файл», а не «К разработке» руками; version.yml — от последней смены версии.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const skills = join(here, "..", "..");
const root = join(skills, "..", "..", "..");
const read = (p) => readFileSync(p, "utf8");
const steps = read(join(skills, "take-task", "steps.md"));
const stop = read(join(skills, "take-task", "stop.md"));
const line = (text, start) => text.split("\n").find((l) => l.includes(start)) ?? "";

test("T-1307 ревьюер Б-1: до PR ветку пушишь перед остановкой и концом запуска; CI на ветку без PR не идёт", () => {
  const l = line(steps, "**Один пуш** (T-1307)");
  assert.match(l, /CI идёт на PR, а не на пуш ветки без PR/);
  assert.match(l, /обязательно перед остановкой и концом запуска/);
});

test("T-1307 ревьюер Б-2: подпись модели — ветки в GitHub ещё нет — пуш с upstream", () => {
  assert.match(read(join(skills, "dedal-dev", "roles.md")), /`git push --force-with-lease` \(ветки в GitHub ещё нет — `git push -u origin HEAD`\)/);
});

test("T-1307 ревьюер: общий файл в take-task — остановка с причиной «слияние PR #N: общий файл», снимаешь сам; список PR — постранично", () => {
  const l = line(steps, "**Общие файлы с открытыми PR** (T-1307)");
  assert.match(l, /«Остановка» \(`stop\.md`\) с причиной «слияние PR #N: общий файл»/);
  assert.doesNotMatch(l, /статус «К разработке»/, "«К разработке» конвейер не ставит (schedule.md п.4)");
  assert.match(l, /gh api --paginate "repos\/<владелец>\/<репо>\/pulls\?state=open/);
  assert.doesNotMatch(l, /«Остановка», не угадываешь/, "сбой gh — не вопрос Q-…");
  assert.equal((stop.match(/«слияние PR #N: общий файл»/g) ?? []).length >= 3, true, "обе линии и возврат в п.4");
  assert.match(stop, /«слияние PR #N: общий файл» \(`steps\.md` п\.1, T-1307\): PR #N слит или закрыт — снимаешь сам/);
});

test("T-1307 ревьюер: version.yml считает от последней смены версии, есть кнопка", () => {
  const w = read(join(root, ".github", "workflows", "version.yml"));
  assert.doesNotMatch(w, /github\.event\.before/);
  assert.match(w, /git log --format=%H -- "\$F"/);
  assert.match(w, /workflow_dispatch:/);
});
