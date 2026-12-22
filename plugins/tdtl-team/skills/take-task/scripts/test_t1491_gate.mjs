// node plugins/tdtl-team/skills/take-task/scripts/test_t1491_gate.mjs
// T-1491: сторож тест-повтора — gate.mjs pr (tradelab-app) по задаче с находкой Голема без строки «тест-повтор» в описании PR даёт стоп.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { main } from "./gate.mjs";

const tmp = mkdtempSync(join(tmpdir(), "t1491-gate-"));
let n = 0;
const file = (text) => { const p = join(tmp, `f${n++}.txt`); writeFileSync(p, text); return p; };
const TEST = "tests/e2e/t9000-golem.spec.ts";
const SPEC = `# T-9000\n\n## Готово, когда\n- AC-1: кнопка видна\n\n## Изменения\n- src/app/page.tsx\n\n## Проверки\n- AC-1 → ${TEST}\n`;
const STOP = {
  "tradelab-app": "Стоп-список: «да» Ерлана не нужно — можно сливать после зелёного CI, ревьюера и демо.\n",
  "tl-pm-demo": "Стоп-список: «да» Ерлана не нужно — можно сливать после зелёного CI и ревьюера.\n",
  DocsSystem: "Чисто: правок проверок и файлов «да Наиля» нет.\n",
};
const mkRoot = ({ seed = "# T-9000\n", data, spec = SPEC } = {}) => {
  const root = mkdtempSync(join(tmp, "root-"));
  const d = join(root, "specs/T-9000");
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, "seed.md"), seed);
  writeFileSync(join(d, "spec.md"), spec);
  if (data !== undefined) writeFileSync(join(d, "data.md"), data);
  writeFileSync(join(d, "tests.lock"), `${TEST}\n`);
  mkdirSync(join(root, dirname(TEST)), { recursive: true });
  writeFileSync(join(root, TEST), 'test("T-9000 AC-1: Голем golem-2026-12-10-1333 F2 — кнопка видна");\n');
  return root;
};
const pr = (root, { repo = "tradelab-app", body } = {}) => {
  const a = ["pr", "--task", "T-9000", "--root", root, "--changed", file("src/app/page.tsx\n"), "--lock-diff", file(""), "--repo", repo, "--complexity", "простая"];
  if (STOP[repo]) a.push("--stop-list", file(STOP[repo]));
  if (repo === "tradelab-app") a.push("--fast-mode", file("быстрый можно: 1 файл\n"));
  if (repo === "team-plugin") a.push("--risky", file(""));
  if (body !== undefined) a.push("--pr-body", file(body));
  return main(a);
};
const last = (r) => r.out.trim().split("\n").at(-1);
const GOLEM_SEED = "# T-9000\n\n- Лист Голема golem-2026-12-10-1333 по T-1165: F2, F3 (стенд main 55a4734).\n";
const REPEAT = `Что сделано: кнопка.\n\nтест-повтор: \`${TEST}\` — Голем golem-2026-12-10-1333 F2, красный на main 55a4734: кнопки нет\n`;

test("T-1491 AC-1: tradelab-app, находка Голема в seed.md, --pr-body не передан — стоп, прогон и находка названы", () => {
  const r = pr(mkRoot({ seed: GOLEM_SEED }));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /находка Голема: golem-2026-12-10-1333 F2/);
  assert.match(r.out, /--pr-body/);
  assert.match(last(r), /^стоп: .*находка Голема/);
});

test("T-1491 AC-2: описание без «тест-повтор» — стоп; со строкой под замком и «красный на main <хеш>» — код 0", () => {
  const root = mkRoot({ seed: GOLEM_SEED });
  const no = pr(root, { body: "Что сделано: кнопка.\nПроверки: юнит.\n" });
  assert.equal(no.code, 1, no.out);
  assert.match(last(no), /находка Голема/);
  const ok = pr(root, { body: REPEAT });
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, new RegExp(`тест-повтор: ок \\(${TEST.replace(/\./g, "\\.")}\\)`));
  assert.equal(last(ok), "полоса 1: ревьюер смотрит смысл");
});

test("T-1491 AC-2: файл тест-повтора не под замком задачи или без «красный на main <хеш>» — стоп", () => {
  const root = mkRoot({ seed: GOLEM_SEED });
  const other = pr(root, { body: REPEAT.replace(`\`${TEST}\``, "tests/e2e/other.spec.ts") });
  assert.equal(other.code, 1, other.out);
  assert.match(last(other), /находка Голема/);
  const noRed = pr(root, { body: REPEAT.replace(", красный на main 55a4734", "") });
  assert.equal(noRed.code, 1, noRed.out);
  const noHash = pr(root, { body: REPEAT.replace("красный на main 55a4734", "красный на main") });
  assert.equal(noHash.code, 1, noHash.out);
  const mention = pr(root, { body: `Правило: строка «тест-повтор: …» — потом. ${TEST}, красный на main 55a4734\n` });
  assert.equal(mention.code, 1, "«тест-повтор:» не в начале строки — не строка тест-повтора");
});

test("T-1491 AC-3: «находка не воспроизводится — Голем <прогон> <F…>» — стопа нет; без id прогона и F<n> — стоп", () => {
  const root = mkRoot({ seed: GOLEM_SEED });
  const ok = pr(root, { body: "СТОП: находка не воспроизводится — Голем golem-2026-12-10-1333 F2: тест зелёный на main\n" });
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /не воспроизводится/);
  const bare = pr(root, { body: "находка не воспроизводится\n" });
  assert.equal(bare.code, 1, bare.out);
});

test("T-1491 AC-4: признак — в data.md и spec.md; без id прогона, шаблон и прогон без F<n> — не признак", () => {
  const inData = pr(mkRoot({ data: "# Находка Голема\n\nГолем: golem-2026-12-14-1203 F1\n" }));
  assert.equal(inData.code, 1, inData.out);
  assert.match(inData.out, /находка Голема: golem-2026-12-14-1203 F1/);
  const inSpec = pr(mkRoot({ spec: SPEC.replace("# T-9000\n", "# T-9000\n\nЛист Голема golem-2026-12-11-1232, F2, F3.\n") }));
  assert.equal(inSpec.code, 1, inSpec.out);
  for (const seed of [
    "# T-9000\n\nПо листу Голема T-1165 — кнопка.\n",
    "# T-9000\n\nМетка: «Голем: <прогон> <F…>».\n",
    "# T-9000\n\nT-1165: лист Голема golem-2026-12-10-1333 (комментарий 10.12).\n",
    "# T-9000\n\nПрогон golem-2026-12-10-1333 F2x — не номер находки.\n",
  ]) {
    const r = pr(mkRoot({ seed }));
    assert.equal(r.code, 0, `${seed}\n${r.out}`);
    assert.doesNotMatch(r.out, /находка Голема/);
  }
});

test("T-1491 AC-5: другие репозитории — как раньше, без строки «находка Голема»", () => {
  for (const repo of ["team-plugin", "tl-pm-demo", "DocsSystem"]) {
    const r = pr(mkRoot({ seed: GOLEM_SEED }), { repo });
    assert.doesNotMatch(r.out, /находка Голема/, repo);
    assert.equal(r.code, 0, `${repo}: ${r.out}`);
  }
});

test("T-1491 AC-6: строки зёрен 6 PR приёмки T-1202 — признак находится, описание без «тест-повтор» — стоп", () => {
  const lines = [
    "- Лист Голема по T-1165 от 10.12: golem-2026-12-10-1333 F2, F3, F5 (стенд main 55a4734, обе роли брокера, компьютер и 375 px).", // #403
    "- Лист Голема golem-2026-12-11-1232, F2 и F3 (ошибки), комментарий в T-1258 11.12 12:47: старший клиента, компьютер.", // #409
    "- Лист Голема golem-2026-12-10-1333 по T-1165 (стенд main 55a4734, 10.12): F7, F8, F9, F10.", // #410
    "- Листы Голема по T-1238 (10.12): golem-2026-12-10-1103 F10, F12, F13; golem-2026-12-10-1503 F1 (повтор F10), F3, F4.", // #416
    "Голем: golem-2026-12-14-1203 F1", // #417, data.md
    "- Листы Голема golem-2026-12-11-0932 (T-1244): F5, F6, F8, F9; golem-2026-12-11-1232 (T-1258): F1, F7, F8.", // #419
  ];
  for (const l of lines) {
    const r = pr(mkRoot({ seed: `# T-9000\n\n${l}\n` }), { body: "Что сделано: правка по листу Голема.\n" });
    assert.equal(r.code, 1, `${l}\n${r.out}`);
    assert.match(r.out, /находка Голема: golem-\d{4}-\d{2}-\d{2}-\d{4} F\d+/, l);
  }
});
