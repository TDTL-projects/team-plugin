// node --test plugins/tdtl-team/skills/take-task/scripts/test_lane_gate_2.mjs
// T-1200, ревьюер круг 1: непонятный вход — код 2, а не полоса 1; разметка в зерне; AC — из «Готово, когда».
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { main as lane } from "./lane.mjs";
import { main as gate } from "./gate.mjs";

const tmp = mkdtempSync(join(tmpdir(), "t1200-r2-"));
let n = 0;
const file = (text) => { const p = join(tmp, `f${n++}.txt`); writeFileSync(p, text); return p; };
const first = (r) => r.out.split("\n")[0];
const TL_CLEAN = "Стоп-список: «да» Ерлана не нужно — можно сливать после зелёного CI, ревьюера и демо.\n";
const PM_CLEAN = "Стоп-список: «да» Ерлана не нужно — можно сливать после зелёного CI и ревьюера.\n";
const L = (repo, { changed = "a.txt\n", stop, fast, risky } = {}) => {
  const a = ["--repo", repo, "--complexity", "простая", "--changed", file(changed)];
  if (stop !== undefined) a.push("--stop-list", file(stop));
  if (fast !== undefined || repo === "tradelab-app") a.push("--fast-mode", file(fast ?? "быстрый можно: 1 файл\n")); // tests-4.lock: флаги обязательны
  if (risky !== undefined || repo === "team-plugin") a.push("--risky", file(risky ?? ""));
  return lane(a);
};

test("T-1200 AC-1: team-plugin — пустой --changed — код 2 (git не ответил), а не полоса 1", () => {
  const r = L("team-plugin", { changed: "" });
  assert.equal(r.code, 2);
  assert.doesNotMatch(r.out, /^полоса/m);
});

test("T-1200 AC-1: team-plugin — --risky не пуст — полоса 3; пуст — не влияет", () => {
  const p = "plugins/tdtl-team/skills/pm/scripts/x.mjs\n";
  assert.equal(first(L("team-plugin", { changed: p, risky: "+import { execSync } from 'node:child_process';\n" })), "полоса 3");
  assert.equal(first(L("team-plugin", { changed: p, risky: "" })), "полоса 1");
});

test("T-1200 AC-1: fast-mode «в режим «задача»:» без строк — код 2", () => {
  assert.equal(L("tradelab-app", { stop: TL_CLEAN, fast: "в режим «задача»:\n" }).code, 2);
});

test("T-1200 AC-1: строка «чисто» другого репозитория и заголовок другого репозитория — код 2", () => {
  assert.equal(L("tl-pm-demo", { stop: TL_CLEAN }).code, 2);
  assert.equal(L("tradelab-app", { stop: PM_CLEAN }).code, 2);
  assert.equal(L("tradelab-app", { stop: "Нужно «да» Ерлана — база рабочая, слияние сразу выкатывает:\n  supabase/functions/x.ts\n" }).code, 2);
});

test("T-1200 AC-1: tl-pm-demo — причина новой миграции не утверждает «только добавляет», решает проверяющий", () => {
  const r = L("tl-pm-demo", { stop: "Нужно «да» Ерлана — база рабочая, слияние сразу выкатывает:\n  supabase/migrations/0300_add.sql\nНовая миграция, которая только добавляет, сливается без «да» — по вердикту Астериона (D-0140 п.6, docs/automerge.md).\n" });
  assert.equal(first(r), "полоса 2");
  assert.match(r.out, /migration_additive/);
});

test("T-1200 AC-3: seed-form — жирные имена, кавычки, обратные кавычки и CRLF читаются", () => {
  const seed = "## Для разработки (Дедал)\r\n- **Репозиторий:** team-plugin\r\n- **Техпроект:** «нет»\r\n- Затрагивает: `a.mjs`\r\n- Меняет базу: нет\r\n- Правки проверок: нет\r\n- Спека: нужна\r\n- Чем проверяется: тест\r\n- Приёмка: нет\r\n";
  assert.equal(gate(["seed-form", file(seed)]).code, 0);
  const noTouch = seed.replace("- Затрагивает: `a.mjs`\r\n", "");
  const r = gate(["seed-form", file(noTouch)]);
  assert.equal(r.code, 1);
  assert.match(r.out, /Затрагивает/);
  const wave = "## Для разработки (Дедал)\n- Репозиторий: tradelab-app\n- Техпроект: `docs/waves/w5.md`, раздел 3\n- Меняет базу: нет\n- Правки проверок: нет\n- Спека: нужна\n- Приёмка: нет\n";
  assert.match(gate(["seed-form", file(wave)]).out, /Порядок/);
});

const root = ({ spec, tests }) => {
  const r = mkdtempSync(join(tmp, "root-"));
  mkdirSync(join(r, "specs/T-9000"), { recursive: true });
  writeFileSync(join(r, "specs/T-9000/spec.md"), spec);
  writeFileSync(join(r, "specs/T-9000/seed.md"), "# T-9000\n");
  writeFileSync(join(r, "specs/T-9000/tests.lock"), "t/test_a.mjs\n");
  mkdirSync(join(r, "t"), { recursive: true });
  writeFileSync(join(r, "t/test_a.mjs"), tests);
  return r;
};
const PR = (r, changed) => gate(["pr", "--task", "T-9000", "--root", r, "--changed", file(changed), "--lock-diff", file(""),
  "--stop-list", file(""), "--repo", "team-plugin", "--complexity", "простая", "--risky", file("")]);

test("T-1200 AC-4: pr — AC берутся из «Готово, когда»: чужой AC в другом разделе теста не требует", () => {
  const spec = "## Готово, когда\n- AC-1: x\n\n## Развилки\n- как в T-0900 AC-7\n\n## Изменения\n- t/a.mjs\n";
  assert.equal(PR(root({ spec, tests: 'test("T-9000 AC-1: x");\n' }), "t/a.mjs\n").code, 0);
});

test("T-1200 AC-4: pr — «существующие не меняются» не снимает требование теста; «существующий набор» снимает", () => {
  const base = "## Готово, когда\n- AC-1: x\n- AC-2: y\n\n## Изменения\n- t/a.mjs\n\n## Проверки\n- AC-1 → t/test_a.mjs\n";
  const r = PR(root({ spec: base + "- AC-2 → новый тест не написан; существующие не меняются\n", tests: 'test("T-9000 AC-1: x");\n' }), "t/a.mjs\n");
  assert.equal(r.code, 1);
  assert.match(r.out, /AC-2 без теста/);
  assert.equal(PR(root({ spec: base + "- AC-2 → доказывает существующий набор\n", tests: 'test("T-9000 AC-1: x");\n' }), "t/a.mjs\n").code, 0);
});

test("T-1200 AC-4: pr — папка из одного сегмента («src») не прячет файл от «вне спеки»; пустой --changed — код 2", () => {
  const spec = "## Готово, когда\n- AC-1: x\n\n## Изменения\n- src\n";
  const r = PR(root({ spec, tests: 'test("T-9000 AC-1: x");\n' }), "src/lib/auth/zzz.ts\n");
  assert.match(r.out, /вне спеки: .*src\/lib\/auth\/zzz\.ts/);
  assert.equal(PR(root({ spec, tests: "" }), "").code, 2);
});
