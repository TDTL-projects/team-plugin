// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_*.mjs
// T-1042 (D-0132): экраны и база задачи проверяются до слияния — полным прогоном на ветке PR; после слияния «все» по main Дедал
// не запускает. Метка — и для PR с правками проверок после вердикта (T-0912). Остановка, которая ждёт человека, — с сообщением.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { gate, LIGHT_CI } from "./label-gate.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(here, "..", f), "utf8");
const skill = read("SKILL.md");
const section = (title) => {
  const i = skill.indexOf(`## ${title}`);
  assert.ok(i >= 0, `нет раздела «${title}»`);
  const j = skill.indexOf("\n## ", i + 3);
  return skill.slice(i, j < 0 ? undefined : j);
};

// Полный прогон full.yml на ветке PR — проверки GitHub Actions на голове PR (имена задач full.yml tradelab-app)
const HEAD = "ea6b1ac0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6";
const pr = { state: "open", merged: false, draft: false, head: { sha: HEAD, ref: "claude/T-1014-x" } };
const run = (id, name, status, conclusion) => ({ id, name, status, conclusion, head_sha: HEAD, app: { slug: "github-actions" } });
const ci = () => [run(1, LIGHT_CI, "completed", "success"), run(2, "Изменения", "completed", "success")];

test("D-0132: полный прогон на голове PR идёт — метку не ставить", () => {
  const r = gate({ pr, checks: { check_runs: [...ci(), run(3, "Что гоняем", "completed", "success"), run(4, "Полный прогон: экраны, кусок 1", "in_progress", null)] }, sha: HEAD, local: HEAD });
  assert.equal(r.ok, false);
  assert.match(r.reason, /CI ещё идёт/);
});

test("D-0132: полный прогон на голове PR красный — метку не ставить", () => {
  const r = gate({ pr, checks: { check_runs: [...ci(), run(3, "Полный прогон: база", "completed", "success"), run(4, "Полный прогон: экраны, кусок 2", "completed", "failure"), run(5, "Полный прогон", "completed", "failure")] }, sha: HEAD, local: HEAD });
  assert.equal(r.ok, false);
  assert.match(r.reason, /красные проверки/);
});

test("D-0132: полный прогон на голове PR зелёный (части без базы — skipped) — можно", () => {
  const r = gate({ pr, checks: { check_runs: [...ci(), run(3, "Полный прогон: база", "completed", "skipped"), run(4, "Полный прогон: экраны, кусок 1", "completed", "success"), run(5, "Полный прогон", "completed", "success")] }, sha: HEAD, local: HEAD });
  assert.equal(r.ok, true);
});

test("D-0132: раздел «Экраны и база до слияния» вместо прогона по main после слияния", () => {
  assert.doesNotMatch(skill, /## Полный прогон по main после слияния/);
  const s = section("Экраны и база до слияния (tradelab-app, D-0132)");
  assert.match(s, /: > "\$D\/sel\.txt"/, "файл выбора обнуляется");
  assert.match(s, /N=<номер PR>; W=<worktree>; BR=<ветка PR>; D=/, "переменные — в самой команде");
  assert.match(s, /e2e-select\.mjs --base "\$\(git merge-base origin\/main HEAD\)" --head HEAD/);
  assert.match(s, /`B=<ветка PR>; E='<экраны через пробел или все>'; DB=<true\|false>; A=/);
  assert.match(s, /вечерняя проверка Астериона по задетому за день \(`asterion\/8-evening\.md`, п\.2/, "B2: не «все»");
  assert.doesNotMatch(skill, /«все» по `main` гоняет вечерняя проверка/);
  assert.doesNotMatch(read("task.md"), /«все» по `main` гоняет вечерняя проверка/);
  assert.match(s, /`full` \(«сомнение»\) — «все»/);
  assert.match(s, /«Меняет базу: да»/);
  assert.match(s, /-f "ref=\$B"/, "прогон — на ветке PR, не на main");
  assert.doesNotMatch(s, /-f ref=main/);
  assert.match(s, /update-branch от GitHub .*повторного прогона не требует/);
  assert.match(s, /«все экраны» по `main` ты не запускаешь/);
  assert.match(s, /Голема \(D-0131\) опирается на зелёный прогон на ветке PR перед слиянием/);
  assert.match(section("Слияние — меткой"), /до метки зелёный полный прогон на ветке PR/);
  for (const f of ["task.md", "fast.md", "wave.md"]) assert.doesNotMatch(read(f), /«Полный прогон по main после слияния»/, f);
});

test("T-0912: метка и для правок проверок после вердикта; «Слить не дали» — секреты и чужие замки", () => {
  const s = section("Слияние — меткой");
  assert.doesNotMatch(s, /сценарий не сливает никогда: это «Слить не дали» ниже — вердикт/);
  assert.match(s, /\*\*Правки проверок\*\*[^\n]*метка после вердикта проверяющего/);
  assert.match(s, /\*\*Секреты\*\* \(раздел «Нужно «да» Ерлана»[^)]*\) и \*\*правку самих чужих замков\*\*/);
  assert.match(section("Конец запуска"), /\*\*Слить не дали\*\* \(сторож среды, отказ прав, сценарий автослияния не сливает раздел стоп-списка «Нужно «да» Ерлана»[^)]*или правку чужих замков; PR волны в `main` с правками проверок[^;]*; tl-pm-demo — что его сценарий не сливает, team-plugin\)/);
});

test("остановка ждёт человека или Архонта — send_message; после вердикта карточку не трогать", () => {
  const end = section("Конец запуска");
  assert.match(end, /\*\*Остановка ждёт человека или Архонта\*\*[^\n]*`send_message` тому, кого ждёшь[^\n]*ждёшь Архонта — сообщение Ерлану/);
  assert.match(end, /После вердикта «готово к разработке»\*\* до «К разработке» карточку не трогаешь/);
  assert.match(read("task.md"), /\*\*Порядок до кода\*\*[^\n]*Сначала все правки карточки[^\n]*потом проверяющий/);
});

test("быстрый режим — из очереди «К разработке», пачка — все такие задачи зоны; строки T-0782 нет", () => {
  assert.match(read("fast.md"), /Пачка — \*\*все\*\* задачи «К разработке» режима «быстрый» той же зоны/);
  assert.match(section("Начало запуска"), /\*\*Быстрая задача\*\* \(T-1025\) приходит из очереди «К разработке»/);
  assert.doesNotMatch(skill, /До пробного прогона \(T-0782\)/);
});
