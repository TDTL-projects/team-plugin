// T-1639 (specs/T-1639/spec.md): репозиторий Орды tradelab-orda — полоса по его стоп-списку, допуск PR, сторож тестов, тексты навыков.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { lane, InputError } from "./lane.mjs";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const read = (f) => readFileSync(join(plugin, f), "utf8");
// вывод scripts/stop-list.sh репозитория tradelab-orda
const CLEAN = "Стоп-список: «да» Ерлана не нужно — можно сливать после зелёного CI и ревьюера.\n";
const YES = "Нужно «да» Ерлана — секреты, слияние только после его кнопки в Studio (Ф5):\n  .env.example\n";
const VERDICT = "Нужен вердикт проверяющего — правки проверок, слияние после записи «проверка не ослаблена»:\n  scripts/stop-list.sh\n  vitest.config.mts — настройки тестов\n";
const NODA = "Без «да» — слияние после зелёного CI и ревьюера:\n  db/orders/table.sql\n";
const orda = (stopList, o = {}) => lane({ repo: "tradelab-orda", complexity: "простая", changed: "M\tsrc/a.ts\n", stopList, ...o });

test("T-1639 AC-1: секреты — полоса 3, правка проверок — 2, файл назван", () => {
  const a = orda(YES), b = orda(VERDICT), c = orda(YES + VERDICT + NODA);
  assert.equal(a.lane, 3); assert.ok(a.reasons.some((r) => r.path === ".env.example" && r.lane === 3));
  assert.equal(b.lane, 2); assert.deepEqual(b.reasons.filter((r) => r.path !== "задача").map((r) => r.path), ["scripts/stop-list.sh", "vitest.config.mts"]);
  assert.equal(c.lane, 3); assert.ok(!c.reasons.some((r) => r.path === "db/orders/table.sql"));
});

test("T-1639 AC-2: быстрого режима в Орде нет — чистый стоп-список даёт полосу 2, а не 1, и называет почему", () => {
  for (const s of [CLEAN, "Задача: T-0900 — из названия PR\n" + NODA + CLEAN]) {
    const r = orda(s);
    assert.equal(r.lane, 2);
    assert.deepEqual(r.reasons.map((x) => x.path), ["задача"]);
    assert.match(r.reasons[0].why, /быстрого режима нет/);
  }
});

test("T-1639 AC-3: непонятный вход — ошибка, а не полоса", () => {
  for (const s of ["", undefined, "Нужно «да» Ерлана — база рабочая, слияние сразу выкатывает:\n  a\n", "что-то\n",
    "Стоп-список: «да» Ерлана не нужно — можно сливать после зелёного CI, ревьюера и демо.\n"]) assert.throws(() => orda(s), InputError, String(s));
  assert.throws(() => lane({ repo: "tradelab-orda2", complexity: "простая", changed: "M\ta\n", stopList: CLEAN }), InputError);
});

test("T-1639 AC-4: сторож тестов действует в tradelab-orda и молчит в похожем имени", () => {
  const repo = (url) => {
    const r = mkdtempSync(join(tmpdir(), "orda-")), g = (...a) => execFileSync("git", ["-C", r, ...a]);
    g("init", "-q"); g("config", "user.email", "t@example.kz"); g("config", "user.name", "t"); g("remote", "add", "origin", url);
    mkdirSync(join(r, "specs/T-0001"), { recursive: true }); writeFileSync(join(r, "specs/T-0001/tests.lock"), "x\n");
    g("add", "-A"); g("commit", "-qm", "i");
    return r;
  };
  const run = (r) => { const x = spawnSync(process.execPath, [join(plugin, "hooks/guard-tests.mjs")], { cwd: r, encoding: "utf8",
    input: JSON.stringify({ tool_name: "Write", tool_input: { file_path: join(r, "specs/T-0001/tests.lock"), content: "" }, cwd: r }) }); return x.status !== 0 || /"deny"/.test(x.stdout); };
  assert.equal(run(repo("https://github.com/TDTL-projects/tradelab-orda.git")), true);
  assert.equal(run(repo("https://github.com/TDTL-projects/tradelab-orda-x.git")), false);
});

test("T-1639 AC-5: навыки называют репозиторий Орды", () => {
  for (const f of ["dedal-dev/SKILL.md", "dedal-dev/task.md", "dedal-dev/start.md", "take-task/SKILL.md", "take-task/steps.md", "dedal/SKILL.md", "asterion/SKILL.md", "asterion/5-human-pr.md", "asterion/3-after-merge.md", "munin/SKILL.md", "factory-setup/SKILL.md"])
    assert.match(read(`skills/${f}`), /tradelab-orda/, f);
  const own = read("skills/dedal-dev/tradelab-orda.md");
  assert.match(own, /«tradelab-orda PR N»/); assert.match(own, /Быстрого нет/);
  assert.equal(read("skills/dedal/SKILL.md").match(/Репозиторий: tradelab-app \(или [^)]*tradelab-orda[^)]*один/g).length, 2);
});
