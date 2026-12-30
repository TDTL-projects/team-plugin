// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1787_next_wave.mjs
// T-1787 (решение Ерлана 27.12.2026): следующая волна от ветки предыдущей, потолок на задачу, одно решение на два продукта. T-1757: полный прогон Орды.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(here, f), "utf8");
const line = (f, start) => read(f).split("\n").find((l) => l.startsWith(start)) ?? "";

test("AC-1: на next-wave.md ведут все шаги, где это нужно", () => {
  assert.match(line("wave.md", "**8. Ветка**"), /`refs\/next-wave\.md`/);
  assert.match(read("wave.md"), /- прежняя волна не в `main` — сначала `refs\/next-wave\.md` п\.2/);
  assert.match(line("wave.md", "**11."), /`refs\/next-wave\.md` п\.8/);
  assert.match(line("wave.md", "**13."), /после ранних волн/);
  assert.match(read("studio-call.md"), /Ранняя волна[^\n]*PR волны не открываешь[^\n]*`refs\/next-wave\.md` п\.8/);
  assert.match(line("run-checks.md", "- **перед волной**"), /`refs\/next-wave\.md` п\.5/);
});

test("AC-1: подтягивание — только PR и метка; в main — по порядку", () => {
  const s = read("refs/next-wave.md");
  assert.match(s, /Push в `wave\/\*` мимо PR не делаешь/);
  assert.match(s, /Без подтягивания задачу не начинаешь/);
  assert.match(s, /PR волны N в `main` открываешь, только когда все ранние волны[^\n]*в `main`/);
});

// Команду свежести исполняем такой, какая она в тексте: на настоящих ветках, gh — заглушка
test("AC-1: команда свежести видит отставание по каждой ранней волне и не выдаёт сбой за свежесть", () => {
  const code = read("refs/next-wave.md").match(/```bash\n([\s\S]*?)```/)[1].replace("N=13; R=tradelab-app;", "N=4; R=x;");
  const d = mkdtempSync(join(tmpdir(), "wave-")), up = join(d, "up"), cl = join(d, "cl");
  const git = (cwd, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.kz", ...a], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const commit = (m) => git(up, "commit", "-q", "--allow-empty", "-m", m);
  try {
    execFileSync("git", ["init", "-q", "-b", "main", up]); commit("a");
    git(up, "checkout", "-qb", "wave/1"); commit("w1"); const one = git(up, "rev-parse", "HEAD");   // слита в main squash-ом: родства нет, есть слитый PR
    git(up, "checkout", "-qb", "wave/2", "main"); commit("w2");
    git(up, "checkout", "-qb", "wave/4"); commit("w4");
    git(up, "checkout", "-qb", "wave/3", "main"); commit("w3");
    git(up, "checkout", "-qb", "wave/5", "main"); commit("w5"); git(up, "checkout", "-q", "main");
    execFileSync("git", ["clone", "-q", "--depth", "1", "--single-branch", `file://${up}`, cl], { stdio: "ignore" });
    const gh = (body) => { writeFileSync(join(d, "gh"), `#!/bin/bash\n${body}\n`); chmodSync(join(d, "gh"), 0o755); };
    const run = () => execFileSync("bash", ["-c", code], { cwd: cl, encoding: "utf8", env: { ...process.env, PATH: `${d}:${process.env.PATH}` }, stdio: ["ignore", "pipe", "ignore"] }).trim().split("\n");
    gh(`[[ "$*" == *${one}* && "$*" == *wave/1* ]] && echo 7; exit 0`);
    assert.deepEqual(run(), ["wave/2 в wave/4: 0", "wave/3 в wave/4: 1", "конец"]);
    git(up, "checkout", "-q", "wave/2"); commit("починка"); git(up, "checkout", "-q", "main");
    assert.deepEqual(run(), ["wave/2 в wave/4: 1", "wave/3 в wave/4: 1", "конец"], "новое в ранней волне видно в мелком клоне");
    gh("exit 1");
    assert.ok(run().includes("СБОЙ wave/2"), "отказ GitHub — не «свежая»");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("AC-2: потолок — одни и те же блокеры в навыке и у ревьюера", () => {
  assert.match(read("return.md"), /\*\*Предел\*\*[^\n]*`refs\/ceiling\.md`/);
  const c = read("refs/ceiling.md"), own = line("../../agents/reviewer.md", "**Потолок**");
  for (const w of [/доступ, вход, права, чужие данные, данные клиентов в репозитории/, /деньги/, /потеря или порча данных/, /сервер падает/,
    /«Готово, когда» не выполнен в обычной работе или без теста/, /«обязательный тест» не написан/, /правка вне рамки, чужая таблица или общий файл/,
    /замок тестов, правки проверок, секреты/]) { assert.match(c, w); assert.match(own, w); }
  assert.match(own, /tradelab-app, tradelab-orda/);
  assert.match(own, /Сомневаешься[^.]*— блокер/);
});

test("AC-2: ещё круг без вопроса — с пределом и без смены прав и состава", () => {
  const c = read("refs/ceiling.md");
  assert.match(c, /Блокер в круге 3 — остановка/); // T-2081: было — после пятого
  assert.match(c, /Красный CI, не починенный за два круга, — остановка/);
  assert.match(c, /меняет права или состав — Q-… сразу/);
  assert.match(c, /только четыре случая `take-task\/steps\.md` п\.4/);
  assert.match(c, /ревьюеру — «круг целиком»/);
});

test("AC-3: два продукта — образцы до тестов, проверки защиты не сужаются", () => {
  const o = read("refs/one-session.md"), b = read("refs/both-products.md");
  assert.ok(o.indexOf("`both-products.md`") > o.indexOf("# Тесты и код") && o.indexOf("`both-products.md`") < o.indexOf("## Когда"));
  assert.match(b, /T-1651[^\n]*T-1689/);
  assert.match(b, /Проверки защиты не сужаются/);
});

test("AC-4 (T-1757): полный прогон Орды — ci.yml на ветке волны и экраны у себя", () => {
  assert.match(read("run-checks.md"), /`refs\/orda-full\.md`/);
  assert.match(read("tradelab-orda.md"), /`refs\/orda-full\.md`/);
  const f = read("refs/orda-full.md");
  assert.match(f, /ci\.yml\/dispatches -f ref=\$B/);
  assert.match(f, /«База: pgTAP и типы» не пропущена/);
  assert.match(f, /`wait` «полный прогон <ветка>» не ставишь/);
});
