// node plugins/tdtl-team/skills/take-task/scripts/test_lane.mjs
// T-1200: lane.mjs — полоса задачи (1, 2, 3) по выводам стоп-листов и путям. Скрипт читает только файлы-аргументы.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "./lane.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "t1200-lane-"));
let n = 0;
const file = (text) => { const p = join(dir, `f${n++}.txt`); writeFileSync(p, text); return p; };
const lane = (repo, { changed = "", stop, fast, complexity = "простая" } = {}) => {
  const argv = ["--repo", repo, "--changed", file(changed)];
  if (complexity !== undefined) argv.push("--complexity", complexity);
  if (stop !== undefined) argv.push("--stop-list", file(stop));
  if (fast !== undefined || repo === "tradelab-app") argv.push("--fast-mode", file(fast ?? "быстрый можно: 1 файл\n")); if (repo === "team-plugin") argv.push("--risky", file("")); // tests-4.lock: флаги обязательны (вердикт Астериона по PR #89)
  return main(argv);
};
const first = (r) => r.out.split("\n")[0];

const TL_CLEAN = "Стоп-список: «да» Ерлана не нужно — можно сливать после зелёного CI, ревьюера и демо.\n";
const TL_YES = "Нужно «да» Ерлана — секреты, слияние только по «да» в трекере:\n  .env.example\n";
const TL_VERDICT = "Нужен вердикт проверяющего — правки проверок, слияние после записи «проверка не ослаблена»:\n  scripts/stop-list.sh\n  playwright.config.ts — настройки тестов\n";
const TL_NODA = "Без «да» (D-0039, до пилота) — слияние после зелёного CI и ревьюера, на стенд после слияния (stand.yml):\n  supabase/migrations/0200_x.sql\n";
const PM_BASE = "База: origin/main, изменено файлов: 4.\nНужно «да» Ерлана — база рабочая, слияние сразу выкатывает:\n  supabase/functions/dispatcher/dedal.ts\n";
const PM_MIG_NOTE = "Новая миграция, которая только добавляет, сливается без «да» — по вердикту Астериона (D-0140 п.6, docs/automerge.md).\n";
const PM_LOCK = "Нужно «да» Ерлана — изменены или удалены строки теста под замком другой задачи:\n  tests/frame.spec.js\n";
const PM_CLEAN = "Стоп-список: «да» Ерлана не нужно — можно сливать после зелёного CI и ревьюера.\n";
const DS_HEAD = "Стоп-список: origin/main (общий предок 0123456789ab) .. HEAD, задача T-0900\n";

test("T-1200 AC-1: tradelab-app — чистый стоп-список и «Без «да»» — полоса 1", () => {
  const r = lane("tradelab-app", { stop: TL_CLEAN });
  assert.equal(r.code, 0);
  assert.equal(first(r), "полоса 1");
  assert.equal(first(lane("tradelab-app", { stop: "Задача: T-0900 — из названия PR\n" + TL_NODA })), "полоса 1");
});

test("T-1200 AC-1: tradelab-app — «да» Ерлана → 3, вердикт проверяющего → 2, причина — строкой с файлом", () => {
  const a = lane("tradelab-app", { stop: TL_YES });
  assert.equal(a.code, 0);
  assert.equal(first(a), "полоса 3");
  assert.match(a.out, /^- \.env\.example — /m);
  const b = lane("tradelab-app", { stop: TL_VERDICT });
  assert.equal(first(b), "полоса 2");
  assert.match(b.out, /^- scripts\/stop-list\.sh — /m);
  assert.match(b.out, /^- playwright\.config\.ts — /m);
  assert.equal(first(lane("tradelab-app", { stop: TL_VERDICT + TL_YES })), "полоса 3", "берётся наибольшая");
});

test("T-1200 AC-1: tradelab-app — fast-mode: «быстро» → 1; причины «вход…», «деньги…» → 3; «база стенда», «CI» → 2", () => {
  assert.equal(first(lane("tradelab-app", { stop: TL_CLEAN, fast: "быстрый можно: 3 файла\n" })), "полоса 1");
  const hard = (why) => first(lane("tradelab-app", { stop: TL_CLEAN, fast: `в режим «задача»:\n- src/x.ts — ${why}\n` }));
  for (const why of ["секреты и стенд", "вход и правила доступа", "деньги: счета, суммы, курсы", "отправка наружу: Telegram и письма", "маска и сторож данных перед моделью"]) {
    assert.equal(hard(why), "полоса 3", why);
  }
  for (const why of ["база и её проверки", "CI и хуки", "сторожа и скрипты проверок", "замки тестов и спеки", "словарь: новое слово"]) {
    assert.equal(hard(why), "полоса 2", why);
  }
  const r = lane("tradelab-app", { stop: TL_CLEAN, fast: "в режим «задача»:\n- supabase/migrations/0200_x.sql — база и её проверки\n- src/lib/auth/session.ts — вход и правила доступа\n" });
  assert.equal(first(r), "полоса 3");
  assert.match(r.out, /^- src\/lib\/auth\/session\.ts — /m);
});

test("T-1200 AC-1: tl-pm-demo — рабочая база → 3; строки теста под замком другой задачи → 3; чисто → 1", () => {
  const a = lane("tl-pm-demo", { stop: PM_BASE });
  assert.equal(first(a), "полоса 3");
  assert.match(a.out, /^- supabase\/functions\/dispatcher\/dedal\.ts — /m);
  assert.equal(first(lane("tl-pm-demo", { stop: PM_LOCK })), "полоса 3");
  assert.equal(first(lane("tl-pm-demo", { stop: PM_CLEAN })), "полоса 1");
});

test("T-1200 AC-1: tl-pm-demo — новая миграция и в разделе только supabase/migrations → 2; с другим файлом → 3; без строки про миграцию → 3", () => {
  const onlyMig = "Нужно «да» Ерлана — база рабочая, слияние сразу выкатывает:\n  supabase/migrations/0300_add.sql\n";
  assert.equal(first(lane("tl-pm-demo", { stop: onlyMig + PM_MIG_NOTE })), "полоса 2");
  assert.equal(first(lane("tl-pm-demo", { stop: PM_BASE.replace("\n  supabase/functions", "\n  supabase/migrations/0300_add.sql\n  supabase/functions") + PM_MIG_NOTE })), "полоса 3");
  assert.equal(first(lane("tl-pm-demo", { stop: onlyMig })), "полоса 3");
});

test("T-1200 AC-1: DocsSystem — «да Наиля» → 3, «правки проверок» → 2, файл в обоих разделах → 3, чисто → 1", () => {
  const edits = "правки проверок:\n  tests/foo.test.js\n";
  const nail = "да Наиля:\n  scripts/deploy-preview.cjs\n";
  assert.equal(first(lane("DocsSystem", { stop: DS_HEAD + edits })), "полоса 2");
  const b = lane("DocsSystem", { stop: DS_HEAD + nail });
  assert.equal(first(b), "полоса 3");
  assert.match(b.out, /^- scripts\/deploy-preview\.cjs — /m);
  assert.equal(first(lane("DocsSystem", { stop: DS_HEAD + edits + "да Наиля:\n  tests/foo.test.js\n" })), "полоса 3");
  assert.equal(first(lane("DocsSystem", { stop: "Чисто: правок проверок и файлов «да Наиля» нет.\n" })), "полоса 1");
});

test("T-1200 AC-1: team-plugin — полоса по путям, стоп-листа нет", () => {
  const p = "plugins/tdtl-team/";
  const at = (path) => lane("team-plugin", { changed: path + "\n" });
  for (const x of [`${p}skills/asterion/SKILL.md`, `${p}skills/munin/SKILL.md`, `${p}hooks/hooks.json`, `${p}settings.json`, `.mcp.json`, `.claude-plugin/marketplace.json`]) {
    assert.equal(first(at(x)), "полоса 3", x);
  }
  for (const x of [`${p}skills/take-task/SKILL.md`, `${p}agents/reviewer.md`, `${p}agents/spec-tests.md`, "CLAUDE.md"]) {
    assert.equal(first(at(x)), "полоса 2", x);
  }
  for (const x of [`${p}skills/pm/SKILL.md`, "README.md", `${p}.claude-plugin/plugin.json`, "specs/T-1200/spec.md", `${p}agents/dedal.md`]) {
    assert.equal(first(at(x)), "полоса 1", x);
  }
  const r = lane("team-plugin", { changed: `${p}skills/pm/SKILL.md\n${p}skills/asterion/SKILL.md\n${p}agents/reviewer.md\n` });
  assert.equal(first(r), "полоса 3");
  assert.match(r.out, new RegExp(`^- ${p}skills/asterion/SKILL\\.md — `, "m"));
});

test("T-1200 AC-1: непонятный вход — код 2, полосу не угадываем", () => {
  const bad = (r) => { assert.equal(r.code, 2); assert.doesNotMatch(r.out, /^полоса \d/m); };
  bad(main(["--repo", "unknown-repo", "--changed", file(""), "--complexity", "простая", "--stop-list", file(TL_CLEAN)]));
  bad(main(["--repo", "tradelab-app", "--changed", join(dir, "net-takogo"), "--complexity", "простая", "--stop-list", file(TL_CLEAN)]));
  bad(main(["--repo", "tradelab-app", "--changed", file(""), "--complexity", "простая", "--stop-list", join(dir, "net-takogo")]));
  bad(main(["--repo", "tradelab-app", "--changed", file(""), "--complexity", "простая"]));
  bad(lane("tradelab-app", { stop: "что-то совсем другое\n" }));
  bad(lane("tradelab-app", { stop: "" }));
  bad(lane("DocsSystem", { stop: TL_YES }));
  bad(lane("tl-pm-demo", { stop: DS_HEAD + "да Наиля:\n  a.js\n" }));
  bad(main(["--repo", "tradelab-app", "--changed", file(""), "--complexity", "простая", "--stop-list", file(TL_CLEAN), "--fast-mode", join(dir, "net-takogo")]));
});

test("T-1200 AC-2: сложность не «простая» или не задана поднимает полосу 1 до 2", () => {
  for (const c of ["средняя", "сложная"]) {
    const r = lane("tradelab-app", { stop: TL_CLEAN, complexity: c });
    assert.equal(first(r), "полоса 2", c);
    assert.match(r.out, new RegExp(`^- задача — сложность ${c}`, "m"));
  }
  const none = main(["--repo", "tradelab-app", "--changed", file(""), "--stop-list", file(TL_CLEAN), "--fast-mode", file("быстрый можно: 1 файл\n")]); // T-1200 tests-2.lock: флага --complexity нет (помощник lane подставлял «простая» на undefined)
  assert.equal(none.code, 0);
  assert.equal(first(none), "полоса 2");
  assert.match(none.out, /^- задача — сложность /m);
  assert.equal(first(lane("team-plugin", { changed: "README.md\n", complexity: "сложная" })), "полоса 2");
  assert.equal(first(lane("tradelab-app", { stop: TL_YES, complexity: "сложная" })), "полоса 3", "3 не понижается");
});

test("T-1200 AC-6: lane.mjs без внешних команд, сети и удаления файлов", () => {
  const src = readFileSync(join(HERE, "lane.mjs"), "utf8");
  assert.doesNotMatch(src, /child_process|node:(https?|net|dgram|tls)\b|from\s+["'](https?|net)["']|\bfetch\s*\(|unlink|\brm\b|rmSync|rmdir/);
});
