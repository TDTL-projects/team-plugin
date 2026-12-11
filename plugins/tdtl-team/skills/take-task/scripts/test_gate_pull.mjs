// node --test plugins/tdtl-team/skills/take-task/scripts/test_gate_pull.mjs
// T-1205 Х7: gate.mjs pull — ревьюер заново не нужен, если после его круга в ветке только подтягивание базы
// (merge-коммиты по цепочке первых родителей от R) и дифф ветки против базы — те же строки, что он читал.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { main } from "./gate.mjs";

const tmp = mkdtempSync(join(tmpdir(), "t1205-pull-"));
let n = 0;
const file = (text) => { const p = join(tmp, `f${n++}.txt`); writeFileSync(p, text); return p; };
const h = (c) => c.repeat(40);
const R = h("a"), M1 = h("b"), M2 = h("c"), B1 = h("d"), B2 = h("e"), X = h("f");

const BEFORE = [
  "diff --git a/src/a.ts b/src/a.ts",
  "index 1111111..2222222 100644",
  "--- a/src/a.ts",
  "+++ b/src/a.ts",
  "@@ -10,3 +10,4 @@ export function f() {",
  " const x = 1;",
  "-return x;",
  "+if (!x) throw new Error(\"x\");",
  "+return x;",
  " }",
  "",
].join("\n");
// та же правка, база подросла выше по файлу: другие номера строк и хэши файлов
const AFTER = BEFORE.replace("index 1111111..2222222", "index 3333333..4444444").replace("@@ -10,3 +10,4 @@", "@@ -25,3 +25,4 @@");

const pull = ({ commits, before = BEFORE, after = AFTER, reviewed = R }) =>
  main(["pull", "--reviewed", reviewed, "--commits", file(commits), "--before", file(before), "--after", file(after)]);

test("T-1205 AC-1: после R один merge-коммит подтягивания, дифф тот же (другие номера строк и хэши) — код 0, ревьюер не нужен", () => {
  const r = pull({ commits: `${M1} ${R} ${B1}\n` });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /ревьюер не нужен/);
});

test("T-1205 AC-1: подтягивание дважды подряд (цепочка первых родителей от R) — код 0", () => {
  const r = pull({ commits: `${M2} ${M1} ${B2}\n${M1} ${R} ${B1}\n` });
  assert.equal(r.code, 0, r.out);
});

test("T-1205 AC-1: после R коммитов нет — код 0", () => {
  const r = pull({ commits: "", after: BEFORE });
  assert.equal(r.code, 0, r.out);
});

test("T-1205 AC-2: после R обычный коммит (не merge) — код 1, круг, даже если дифф тот же", () => {
  for (const commits of [`${X} ${R}\n`, `${M1} ${X} ${B1}\n${X} ${R}\n`]) {
    const r = pull({ commits });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /круг/);
  }
});

test("T-1205 AC-2: merge-коммит не от R (первый родитель — не R и не прошлый merge) — код 1", () => {
  for (const commits of [`${M1} ${B1} ${R}\n`, `${M2} ${X} ${B2}\n${M1} ${R} ${B1}\n`]) {
    const r = pull({ commits });
    assert.equal(r.code, 1, r.out);
  }
});

test("T-1205 AC-2: дифф после подтягивания другой — код 1 (строка правки, строка контекста, новый файл, хвост заголовка куска)", () => {
  const variants = [
    AFTER.replace("+return x;", "+return x + 0;"),
    AFTER.replace(" const x = 1;", " const x = 2;"),
    AFTER + "diff --git a/src/b.ts b/src/b.ts\nindex 5555555..6666666 100644\n--- a/src/b.ts\n+++ b/src/b.ts\n@@ -1 +1 @@\n-a\n+b\n",
    AFTER.replace("@@ export function f() {", "@@ export function g() {"),
    AFTER.replace("index 3333333..4444444 100644", "old mode 100644\nnew mode 100755\nindex 3333333..4444444"),
  ];
  for (const after of variants) {
    const r = pull({ commits: `${M1} ${R} ${B1}\n`, after });
    assert.equal(r.code, 1, after);
    assert.match(r.out, /дифф/);
  }
});

test("T-1205 AC-3: вход не прочитан — код 2 (нет файла, пустой дифф до подтягивания, R не хэш, строка коммитов не из хэшей)", () => {
  assert.equal(main(["pull", "--reviewed", R, "--commits", join(tmp, "нет"), "--before", file(BEFORE), "--after", file(AFTER)]).code, 2);
  assert.equal(pull({ commits: `${M1} ${R} ${B1}\n`, before: "" }).code, 2);
  assert.equal(pull({ commits: `${M1} ${R} ${B1}\n`, reviewed: "HEAD~1" }).code, 2);
  assert.equal(pull({ commits: "fatal: bad revision\n" }).code, 2);
  assert.equal(main(["pull", "--commits", file(""), "--before", file(BEFORE), "--after", file(AFTER)]).code, 2);
});

test("T-1205 AC-3: CRLF в списке коммитов — как LF; короткий R (7+ знаков) сверяется по началу хэша", () => {
  const r = pull({ commits: `${M1} ${R} ${B1}\r\n`, reviewed: R.slice(0, 7) });
  assert.equal(r.code, 0, r.out);
});

test("T-1205 AC-2: дифф сверяется побайтно — конец строки CRLF вместо LF в строке правки — код 1", () => {
  const r = pull({ commits: `${M1} ${R} ${B1}\n`, after: AFTER.replace("+return x;\n", "+return x;\r\n") });
  assert.equal(r.code, 1, r.out);
});

// Правило — в take-task/steps.md п.7 и dedal-dev/fast.md п.7 (task.md и wave.md ссылаются на steps.md п.7).
const skills = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const steps = readFileSync(join(skills, "take-task", "steps.md"), "utf8");
const fast = readFileSync(join(skills, "dedal-dev", "fast.md"), "utf8");
const part = (text, head) => {
  const i = text.indexOf(`\n## ${head}`);
  assert.ok(i >= 0, `нет раздела «${head}»`);
  const j = text.indexOf("\n## ", i + 4);
  return text.slice(i, j < 0 ? undefined : j);
};

test("T-1205 AC-4: steps.md п.7 — «Подтягивание базы после ревьюера»: gate.mjs pull, код 0 — без круга, иначе — круг п.6", () => {
  const s = part(steps, "7. PR и CI");
  assert.match(s, /\*\*Подтягивание базы после ревьюера\*\*/);
  assert.match(s, /git rev-list --parents "\$R\.\.HEAD"/);
  assert.match(s, /git diff --no-color --no-ext-diff "\$B\.\.\.\$R"/);
  assert.match(s, /git diff --no-color --no-ext-diff "\$B\.\.\.HEAD"/);
  assert.match(s, /gate\.mjs" pull --reviewed/);
  assert.match(s, /Код 0[^\n]*ревьюер не нужен/);
  assert.match(s, /Код 1[^\n]*код 2[^\n]*круг ревьюера по п\.6/);
  // прежнее правило «после ревьюера код не меняется молча» на месте, исключение — только через скрипт
  assert.match(s, /\*\*После ревьюера код не меняется молча\.\*\*[^\n]*`gate\.mjs pull`/);
});

test("T-1205 AC-4: dedal-dev/fast.md п.7 — разрешение конфликта больше не исключение; без круга — только по gate.mjs pull", () => {
  const s = part(fast, "7. PR и CI");
  assert.doesNotMatch(s, /кроме разрешения конфликта/);
  assert.match(s, /разрешение конфликта тоже/);
  assert.match(s, /`gate\.mjs pull`/);
  assert.match(s, /`take-task\/steps\.md`, п\.7, «Подтягивание базы после ревьюера»/);
});
