// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1208_skill.mjs
// T-1208 часть 1 (D-0146): Дедал сам зовёт Голема комментарием «Голем, пройди T-…» после слияния PR волны в main
// и после слияния доделок по листу — не раньше чем через 30 минут, один зов на волну или лист; человек просьбу не передаёт;
// навык golem берёт просьбу и от участника «Дедал». Правило — в файле по случаю golem-sheet.md, «Зов Голема».
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const dd = join(here, "..");
const skills = join(dd, "..");
const plugin = join(skills, "..");
const repo = join(plugin, "..", "..");
const read = (p) => (existsSync(p) ? readFileSync(p, "utf8") : "");
const between = (text, start, next) => {
  const i = text.indexOf(start);
  assert.ok(i >= 0, `нет «${start}»`);
  const j = next ? text.indexOf(next, i + start.length) : -1;
  return text.slice(i, j < 0 ? undefined : j);
};
const section = (text, head) => {
  const i = text.indexOf(`\n## ${head}`);
  assert.ok(i >= 0, `нет раздела «${head}»`);
  const j = text.indexOf("\n## ", i + 4);
  return text.slice(i, j < 0 ? undefined : j);
};

test("T-1208 AC-1: golem-sheet.md — раздел «Зов Голема (D-0146)»: комментарий, два повода, один зов, 30 минут без sleep, запись «ход»", () => {
  const g = read(join(dd, "golem-sheet.md"));
  const z = section(g, "Зов Голема (D-0146)");
  assert.match(z, /`add_comment`/);
  assert.match(z, /задаче приёмки/);
  assert.match(z, /«Голем, пройди T-<приёмка> — /);
  assert.match(z, /PR волны слит в `main`/);
  assert.match(z, /доделки листа/);
  assert.match(z, /одного зова на волну или на лист/);
  assert.match(z, /на каждое слияние не зовёшь/);
  assert.match(z, /30 минут/);
  assert.match(z, /`sleep`/);
  assert.match(z, /не запись вида «ход»[^\n]*ожидание[^\n]*а комментарий \(`add_comment`\) в задаче приёмки «Дедал: зов Голема после <ЧЧ:ММ/);
  assert.match(z, /в первом запуске после срока/);
  assert.match(z, /не в узле волны/);
  const m = section(g, "Находки — в трекере (T-1417)");
  assert.match(m, /Голема сам не зовёшь на каждое слияние \(D-0131\)/);
  assert.doesNotMatch(m, /оставляет человек/);
});

test("T-1208 AC-2: start.md 4г — без передачи просьбы человеком; поиск отложенного зова; шаблон «починено» на месте", () => {
  const s = section(read(join(dd, "golem-sheet.md")), "Находки — в трекере (T-1417)");   // T-1417: «починено» и отложенный зов — из start.md 4г
  assert.doesNotMatch(s, /`waiting` — Наиль/);
  assert.doesNotMatch(s, /просить Голема/);
  assert.doesNotMatch(s, /Просьбу Голему оставляет человек/);
  assert.match(s, /«Дедал: зов Голема после»/);
  assert.match(s, /«Зов Голема»/);
  assert.match(s, /«Дедал: починено по листу Голема — <находки, задачи, слитый коммит>;/);
});

test("T-1208 AC-3: wave.md п.13 — Голем зовётся одним зовом Дедала, без `waiting` «Наиль»; полномочия Ерлана на месте", () => {
  const w = read(join(dd, "wave.md"));
  const p13 = between(w, "**13. Один PR в `main`**", "**14. Итог**");
  const gl = between(p13, "- **Голем**", "\n");
  assert.doesNotMatch(gl, /Наиль/);
  assert.match(gl, /D-0146/);
  assert.match(gl, /«Зов Голема»/);
  assert.match(gl, /один зов/);
  assert.match(p13, /«да» Ерлана/);
  assert.match(p13, /\*\*Приёмка волны одной кнопкой\*\*/);
});

const textFiles = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  if (statSync(p).isDirectory()) return n === "fixtures" || n === "node_modules" ? [] : textFiles(p);
  return n.endsWith(".md") ? [p] : [];
});

test("T-1208 AC-4: в плагине и README нет передачи просьбы Голему человеком", () => {
  const files = [...textFiles(plugin), join(repo, "README.md")];
  const bad = [/попроси Голема/i, /Голема попросить/i, /Просьбу Голему оставляет человек/, /просить Голема не раньше/,
    /только по просьбе человека, D-0131/];
  for (const f of files) {
    const t = read(f);
    for (const r of bad) assert.doesNotMatch(t, r, `${f}: ${r}`);
  }
});

test("T-1208 AC-5: golem — просьба от участника «Дедал» тем же порядком; письмо — принимающему; повод — только просьба", () => {
  const g = read(join(skills, "golem", "SKILL.md"));
  assert.doesNotMatch(g, /Дедал тебя не зовёт/);
  const w = section(g, "Когда идёшь");
  assert.match(w, /участник «Дедал» \(D-0146\)/);
  assert.match(w, /просьба Дедала — принимающему проверяемой задачи/);
  assert.match(w, /человек из `~\/golem\/recipients\.txt`/);
  assert.match(w, /Поводов два: сначала просьба комментарием .*, потом вопрос твоей роли \(T-2193\)/);   // T-2193: было «Повод один — просьба комментарием»
});

test("T-1208 AC-6: таблица ядра — зов Голема у golem-sheet.md; record-kinds и README", () => {
  const core = read(join(dd, "SKILL.md"));
  const row = core.split("\n").find((l) => l.startsWith("|") && l.includes("`golem-sheet.md`")) ?? "";
  assert.match(row, /зов Голема/);
  const kinds = read(join(skills, "how-we-work", "record-kinds.md"));
  const comments = kinds.split("\n").find((l) => l.includes("**Это комментарии (`add_comment`)")) ?? "";
  assert.match(comments, /«Голем, пройди T-…»/);
  const readme = read(join(repo, "README.md")).split("\n").find((l) => l.startsWith("| `golem`")) ?? "";
  assert.match(readme, /по просьбе человека или Дедала \(D-0131, D-0146\)/);
});

// Круг ревьюера 1 (замок tests-2.lock): просьба Дедала — только TradeLab; отметка отложенного зова — комментарий без вида.
test("T-1208 AC-7: golem — просьба Дедала только по P-01 или части T-0894; по СЭД — «не беру»", () => {
  const w = section(read(join(skills, "golem", "SKILL.md")), "Когда идёшь");
  assert.match(w, /участник «Дедал» \(D-0146\) — автор ровно «Дедал», только по задаче проекта P-01 или части T-0894/);
  assert.match(w, /«не беру — по СЭД и вне TradeLab просит человек из списка»/);
});

test("T-1208 AC-8: отметка отложенного зова — комментарий; start.md ищет отметку; record-kinds — среди комментариев", () => {
  assert.match(read(join(dd, "golem-sheet.md")), /зова после отметки нет — зов/);
  const kinds = read(join(skills, "how-we-work", "record-kinds.md"));
  const comments = kinds.split("\n").find((l) => l.includes("**Это комментарии (`add_comment`)")) ?? "";
  assert.match(comments, /«Дедал: зов Голема после …»/);
});
