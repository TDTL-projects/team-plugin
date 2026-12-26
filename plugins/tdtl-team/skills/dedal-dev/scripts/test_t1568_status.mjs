// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1568_status.mjs
// T-1568: «На приёмке» наступает после выкатки (T-1551), а не при открытии PR. Правило — tracker.md, «Статус, пока PR открыт»;
// порядок «op_step wait, потом статус» и что делает Studio после слияния — studio-call.md п.4 и п.6; для людей — how-we-work; «Слитая задача» — take-task/steps.md п.10.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const skills = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (f) => readFileSync(join(skills, f), "utf8");
const line = (f, start) => {
  const l = read(f).split("\n").find((x) => x.startsWith(start));
  assert.ok(l, `${f}: нет строки «${start}»`);
  return l;
};
const status = () => line("dedal-dev/tracker.md", "- **Статус, пока PR открыт** (T-1337):");
const p4 = () => line("dedal-dev/studio-call.md", "4. ");
const p6 = () => line("dedal-dev/studio-call.md", "6. ");
const walk = (d) => readdirSync(d).flatMap((n) => {
  const p = join(d, n);
  return statSync(p).isDirectory() ? walk(p) : p.endsWith(".md") ? [p] : [];
});

test("T-1568 AC-1: «На приёмке» ставит трекер: tl-pm-demo — после выкатки, другие и ветка волны — при слиянии (T-1741), задача без операции — при открытии", () => {
  const l = status();
  assert.match(l, /«На приёмке» ставит трекер, не ты: tl-pm-demo — после выкатки, другие и ветка волны — при слиянии; задача без операции — при открытии в `main`\./);
});

test("T-1568 AC-2: PR открыт — работаешь «В работе», ждёшь «Ожидание» остановкой с waiting; «На приёмке» не откатываешь и по ответу", () => {
  const l = status();
  assert.match(l, /работаешь — «В работе», ждёшь \([^)]*CI[^)]*«да»[^)]*вердикт[^)]*\) — «Ожидание»/);
  assert.match(l, /вида «остановка» с `waiting`/);
  assert.match(l, /«чего ждём» — как в «Конец запуска»/);
  // «Слить не дали» и «Конец запуска» — без своего, другого статуса
  assert.doesNotMatch(read("dedal-dev/merge.md"), /задаче \*\*не\*\* «Ожидание»/);
  assert.match(read("dedal-dev/SKILL.md"), /задаче — «Ожидание» \([^)]*\), PR слит целиком — не трогаешь;/);
  assert.match(l, /«На приёмке» — статус не трогаешь и при остановке, и по ответу\.$/);
});

test("T-1568 AC-3: PR слит целиком — статус не трогаешь; слитая часть под запрет не попадает", () => {
  assert.match(status(), /PR слит \(не часть\) или «На приёмке» — статус не трогаешь и при остановке, и по ответу/);
  assert.match(p6(), /[Сс]татус задачи не трогаешь ни до выкатки, ни после, и когда PR слит в этом же запуске/);
  assert.match(p6(), /«Часть N из M»[^.]*статус прежний/);
});

test("T-1568 AC-4: сначала op_step wait, потом «Ожидание»; «В работе» после wait не ставишь; wait у слитого PR — не ошибка", () => {
  const l = p4();
  const order = l.indexOf("сначала `wait`, потом задаче «Ожидание»");
  assert.ok(order > l.indexOf("`op_step` `action: wait`"), "порядок назван после самого шага");
  assert.ok(order < l.indexOf("затем «остановка» и конец запуска"), "порядок назван до остановки: статус ставят раньше последней записи");
  assert.match(l, /«В работе» после `wait` не ставишь/);
  assert.match(l, /без сессии/);
  assert.match(l, /`claim_op` прошёл — снова «В работе»/);
  assert.match(l, /Отказ по другой причине — разбери её, статус пока не меняешь/);
  assert.match(l, /PR слит, пока ты работал, — `wait` отвечает без изменений или отказом \(PR уже закрыт, операция закрыта\): это не ошибка/);
  assert.match(l, /PR в ветку волны ждёт так же \(T-1741\); задача уже «На приёмке» — `wait` не зовёшь, статус не трогаешь/);
});

test("T-1568 AC-5: после слияния в приёмку переводит Studio — те же случаи, без принимающего-человека сразу «Готово»", () => {
  const l = p6();
  assert.match(l, /tl-pm-demo — после удачной выкатки слитого коммита, другие репозитории — при слиянии, в `main` или в ветку волны/);
  assert.match(l, /Задача без операции — «На приёмке» уже при открытии PR в `main`/);
  assert.match(l, /нет принимающего-человека — сразу «Готово»/);
  assert.match(l, /`op_step` `end` не зовёшь/);
});

test("T-1568 AC-6: how-we-work и «Слитая задача» не спорят с новым порядком; вторая линия и волна — как раньше", () => {
  const dev = line("how-we-work/SKILL.md", "Разработка (D-0088):");
  assert.match(dev, /«На приёмке»: в трекере — после выкатки, в других репозиториях TradeLab — при слиянии/);
  assert.match(dev, /[Вв]о второй линии «На приёмке» — при открытии PR, у PR в ветку волны TradeLab \(`wave\/<N>`\) — при слиянии в неё/);
  assert.match(line("how-we-work/SKILL.md", "- Без принимающего задачу не перевести"), /«На приёмке» \(T-1026\), в трекере — после выкатки/);
  const merged = line("take-task/steps.md", "- Статус после слияния ставит трекер");
  assert.match(merged, /\*\*Слитая задача\*\*[^\n]*PR слит, а ход в `get_task` — «ждёт выкатки»/);
  assert.match(merged, /принимает человек — «На проверке» до его приёмки \(T-1026\), иначе «Готово»/);
});

test("T-1568 AC-1, AC-6: прежнего порядка нет ни в одном навыке", () => {
  for (const f of walk(skills)) {
    const s = readFileSync(f, "utf8");
    for (const old of ["от трекера (открыт или слит PR)", "PR открыт — «На приёмке» → PR слит"]) assert.ok(!s.includes(old), `${f}: «${old}»`);
  }
});

test("T-1568 AC-7: сверка после слияния — прежними словами (её меняет T-1529)", () => {
  assert.match(p6(), / Сверка после слияния — как раньше \(`task\.md` п\.15\)\.$/);
  assert.match(line("dedal-dev/start.md", "4в. "), /повод `merged` или задача, где твоя последняя запись — вида «остановка», после неё PR слил человек/);
  assert.match(line("dedal-dev/task.md", "**15. "), /конец запуска остановкой; статус ставит трекер\./);
});
