// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1373_slim.mjs
// T-1373 часть 1: dedal-dev короче — потолки сумм чтения (спека specs/T-1373/spec.md, «было → стало», запас ~2 КБ),
// раздел слияния трекера — файл по случаю, границы на месте дословно, прежние потолки не подняты.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dir, f), "utf8");
const size = (f) => Buffer.byteLength(read(f), "utf8");
const md = readdirSync(dir).filter((f) => f.endsWith(".md"));
const RUN = ["SKILL.md", "start.md", "merge.md", "roles.md", "tracker.md", "cost.md", "return.md"];
const sum = (list) => list.reduce((a, f) => a + size(f), 0);

test("T-1373 AC-1: ядро и файлы счёта рабочего запуска (без файла режима) — не больше 46 500 байт", () => {
  assert.ok(sum(RUN) <= 46500, `${sum(RUN)}`);
});

test("T-1373 AC-2: чтение рабочего запуска по режимам — быстрый ≤ 55 000, задача ≤ 63 000, волна ≤ 60 500 байт", () => {
  assert.ok(sum([...RUN, "fast.md"]) <= 55000, `быстрый: ${sum([...RUN, "fast.md"])}`);
  assert.ok(sum([...RUN, "task.md"]) <= 63000, `задача: ${sum([...RUN, "task.md"])}`);
  assert.ok(sum([...RUN, "wave.md"]) <= 60500, `волна: ${sum([...RUN, "wave.md"])}`);
});

// T-1373 доделка (замок specs/T-1373/tests-2.lock): задача трекера читает ещё tl-pm-demo.md — свой потолок, запас ~2 КБ.
test("T-1373 AC-7: чтение задачи трекера (ядро + task.md + tl-pm-demo.md) — не больше 66 850 байт", () => {
  const n = sum([...RUN, "task.md", "tl-pm-demo.md"]);
  assert.ok(n <= 66850, `задача трекера: ${n}`);
});

test("T-1373 AC-3: слияние трекера — файл по случаю tl-pm-demo.md; в merge.md его нет; ядро на него ссылается", () => {
  const sec = "## Слияние — меткой (tl-pm-demo, T-1065)";
  assert.deepEqual(md.filter((f) => read(f).includes(sec)), ["tl-pm-demo.md"]);
  const t = read("tl-pm-demo.md");
  assert.match(t, /Расписания у сценария трекера нет/);
  assert.match(t, /\*\*Никогда сам\*\* \(«Слить не дали»\)/);
  assert.match(t, /запись \*\*вида «да»\*\* с `#N`/);
  const core = read("SKILL.md");
  const row = core.split("\n").find((l) => l.startsWith("|") && l.includes("`tl-pm-demo.md`")) ?? "";
  assert.match(row, /«Слияние — меткой \(tl-pm-demo, T-1065\)»/);
  const line = core.slice(core.indexOf("\n## Линия\n"), core.indexOf("\n## Ключи\n"));
  assert.match(line, /`tl-pm-demo\.md`/);
});

// Границы, которые держит порядок или слово, — дословно (список — задача T-1373, «Границы остаются»).
const BOUNDS = {
  "merge.md": [
    "Метка — только в этой же команде, после кода 0 и повторной сверки головы.",
    "Метку без кода 0 не ставишь.",
    "label-gate.mjs --sha \"$R\" --local \"$L\" --pr \"$D/pr.json\" --checks \"$D/checks.json\" --head-commit \"$D/head.json\" --merge-tree \"$T\" && [ \"$(gh api $A/pulls/$N --jq .head.sha)\" = \"$H\" ] && gh api -X POST $A/issues/$N/labels -f 'labels[]=автослияние'",
    "метка после вердикта проверяющего «Астерион: проверка не ослаблена — PR #N (коммит X)» на голову PR",
    "**Секреты** (раздел «Нужно «да» Ерлана», туда же — правки тестов базы сверх дописывания) и **правку самих чужих замков** (`specs/T-…/tests*.lock`) сценарий не сливает никогда — «Слить не дали»",
    "Метку ставишь только ты и только после ревьюера",
    "## Слить не дали",
  ],
  "SKILL.md": [
    "**После «остановки» или «вопроса»** в задаче (у волны — в узле), пока нет ответа, — только «остановка»/«вопрос» с тем же `waiting`",   // T-1417: «без вида» держит трекер (T-1415)
    "Вердикты за проверяющего, `main` без PR, слияние красного.",
    "Коннектор «Астерион» в запуске Дедала не нужен и не используется.",
  ],
  "roles.md": ["Ревьюер — всегда отдельный субагент: автор не проверяет своё."],
  "fast.md": ["`git diff <хеш> HEAD -- <путь>` пуст; не пуст — блокер", "автор не проверяет своё"],
  "task.md": [
    "Тест правится только в четырёх случаях `steps.md`, п.4: правка теста прежней задачи, названная в спеке; противоречивый тест своей задачи; тест, который назвал ревьюер; только имена кнопок или селекторы в чужом замке (D-0147).",
    "**замок коммитится вместе с исправленным тестом**",
    "«да» Ерлана или Наиля (кто что — «Кто даёт «да» в TradeLab» в `take-task/SKILL.md`, D-0147)",
  ],
};
test("T-1373 AC-4: границы на месте дословно — метка, «Слить не дали», запись после остановки, автор не проверяет своё, тест-повтор, четыре случая, «да» D-0147", () => {
  for (const [f, list] of Object.entries(BOUNDS)) for (const b of list) assert.ok(read(f).includes(b), `в ${f} нет «${b}»`);
});

test("T-1373 AC-5: потолки прежних тестов не подняты (T-1140: 80 000, 86 500, 72 500; T-1311: 58 000, 68 000, 77 500, 75 500)", () => {
  const a = read("scripts/test_t1140_split.mjs");
  for (const n of ["80000", "86500", "72500"]) assert.match(a, new RegExp(`n <= ${n}\\b`));
  const b = read("scripts/test_t1311_slim.mjs");
  for (const n of ["58000", "68000", "77500", "75500"]) assert.match(b, new RegExp(`<= ${n}\\b`));
});
