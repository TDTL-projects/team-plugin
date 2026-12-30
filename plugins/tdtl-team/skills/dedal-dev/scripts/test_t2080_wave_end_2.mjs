// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t2080_wave_end_2.mjs
// T-2080, круг 1 ревьюера: прогонов в конце волны два, поэтому читатели слова «зелёный» должны знать, какие части прошли.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const skills = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (f) => readFileSync(join(skills, f), "utf8");
const RC = () => read("dedal-dev/run-checks.md");
const line = (s, start) => {
  const l = s.split("\n").find((x) => x.trimStart().startsWith(start));
  assert.ok(l, `нет строки «${start}»`);
  return l;
};
const COMMIT = /<6 знаков/, PARTS = /части:/i;

test("T-2080 AC-1: итог прогона записывается одним видом — с коммитом и частями", () => {
  const quoted = RC().match(/«[^«»]*(«[^«»]*»[^«»]*)*»/g) ?? [];
  const green = quoted.filter((q) => /зел[её]н/i.test(q) && /—/.test(q));
  assert.ok(green.length, "run-checks.md: нет формы записи зелёного итога");
  for (const q of green) {
    assert.match(q, COMMIT, `в записи итога нет коммита: ${q}`);
    assert.match(q, PARTS, `в записи итога нет частей: ${q}`);
  }
  const result = line(RC(), "- **Итог**");
  assert.match(result, /«Дедал: полный прогон <…> зелёный/, "начало записи читает Studio — не менять");
  const red = result.match(/«… красный[^»]*»/)?.[0] ?? "";
  assert.match(red, COMMIT, "в записи красного итога нет коммита");
  assert.match(red, PARTS, "в записи красного итога нет частей");
});

test("T-2080 AC-1: «Прогон без итога» сверяет и коммит, и части", () => {
  const s = RC().slice(RC().indexOf("\n## Прогон без итога"));
  assert.match(s, /с тем же коммитом и (теми же )?частями/, "итог другого запуска на том же коммите закроет прогон мутаций");
});

test("T-2080 AC-7: прогон перед волной не повторяют только при зелёных всех частях", () => {
  const before = line(RC(), "- **перед волной**");
  assert.match(before, /(все части|всеми частями|всех частей)/i, "частичный зелёный сойдёт за прогон перед волной");
  for (const part of [/баз/i, /мутаци/i, /экран/i]) assert.match(before, part, "части названы");
});

test("T-2080 AC-4: приёмка идёт дальше при зелёных всех частях, а не по одной зелёной отметке", () => {
  const s = read("asterion/4-acceptance.md"), p = s.slice(s.indexOf("\n0. "), s.indexOf("\n1. "));
  const next = p.split("\n").filter((l) => /^\s*- /.test(l) && /— дальше|иди дальше/.test(l));
  assert.ok(next.length, "в п.0 нет строки «дальше»");
  for (const l of next) {
    assert.match(l, /все части|всех частей|всеми частями/i, "дальше — только когда зелёные все части");
    assert.doesNotMatch(l, /отметка зел[её]ная/i, "отметка зелёная и у запуска с одной частью");
  }
});
