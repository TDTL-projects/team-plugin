// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_*.mjs
// T-1042: проверки сторожа метки по прогонам на голове PR (label-gate.mjs) и правила метки; правило D-0132 «прогон на ветке PR до
// слияния» заменено D-0136 (T-1140, test_t1140_skill.mjs). Метка — и для PR с правками проверок после вердикта (T-0912). Остановка, которая ждёт человека, — с сообщением.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { gate, LIGHT_CI } from "./label-gate.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(here, "..", f), "utf8");
// T-1140 п.13: навык разрезан на ядро SKILL.md и файлы по случаю — правила ищем во всех *.md навыка (ядро первым).
const skill = ["SKILL.md", ...readdirSync(join(here, "..")).filter((f) => f.endsWith(".md") && f !== "SKILL.md").sort()].map((f) => readFileSync(join(here, "..", f), "utf8")).join("\n");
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

// Раздел «Экраны и база до слияния» (D-0132) заменён разделом «Полный прогон — только на чекпоинтах» (D-0136, T-1140): проверка — test_t1140_skill.mjs.

test("T-0912: метка и для правок проверок после вердикта; «Слить не дали» — секреты и чужие замки", () => {
  const s = section("Слияние — меткой");
  assert.doesNotMatch(s, /сценарий не сливает никогда: это «Слить не дали» ниже — вердикт/);
  assert.match(s, /\*\*Правки проверок\*\*[^\n]*метка после вердикта проверяющего/);
  assert.match(s, /\*\*Секреты\*\* \(раздел «Нужно «да» Ерлана»[^)]*\) и \*\*правку самих чужих замков\*\*/);
  // T-1140 п.13: абзац «Слить не дали» из «Конца запуска» — в merge.md, раздел «Слить не дали»
  assert.match(section("Слить не дали"), /\*\*Слить не дали\*\* \(сторож среды, отказ прав, сценарий автослияния не сливает раздел стоп-списка «Нужно «да» Ерлана»[^)]*или правку чужих замков; PR волны в `main` с правками проверок[^;]*; tl-pm-demo — что его сценарий не сливает, team-plugin\)/);
});

test("остановка ждёт человека или Ариадну — имя в `waiting` записи, без сообщения (T-1274); после вердикта карточку не трогать", () => {
  const end = section("Конец запуска");
  // T-1140 п.13: абзац — в tracker.md, раздел «Остановка ждёт человека или Ариадну» (T-1283: «Архонта» → «Ариадну», раздел переименован)
  // T-1274: вместо send_message — имя в `waiting` записи «остановка»; сообщение — только по «Личное сообщение»
  const stop = section("Остановка ждёт человека или Ариадну");
  assert.match(stop, /\*\*Остановка ждёт человека или Ариадну\*\*[^\n]*по «Ждёшь человека», без сообщения/);
  // кого ждёшь — в поле `waiting` записи (трекер показывает его как «жду: …»), не строкой в тексте
  assert.match(section("Запись в трекер"), /\*\*Ждёшь человека\*\*[^\n]*в `waiting` \(`add_worklog`\) — имя и что нужно/);
  assert.doesNotMatch(stop, /send_message|сообщение Ерлану/);
  assert.match(section("Запись в трекер"), /\*\*Личное сообщение\*\* \(`send_message`, push\) — только: стоит вся линия, деньги, боевая база/);
  assert.match(end, /После вердикта «готово к разработке»\*\* до «К разработке» карточку не трогаешь/);
  assert.match(read("task.md"), /\*\*Порядок до кода\*\*[^\n]*Сначала все правки карточки[^\n]*потом проверяющий/);
});

test("быстрый режим — из очереди «К разработке», пачка — все такие задачи зоны; строки T-0782 нет", () => {
  assert.match(read("fast.md"), /Пачка — \*\*все\*\* задачи «К разработке» режима «быстрый» той же зоны/);
  assert.match(section("Начало запуска"), /\*\*Быстрая задача\*\* \(T-1025\) приходит из очереди «К разработке»/);
  assert.doesNotMatch(skill, /До пробного прогона \(T-0782\)/);
});
