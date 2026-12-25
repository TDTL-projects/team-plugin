// node --test plugins/tdtl-team/skills/take-task/scripts/test_lane_gate_10.mjs
// T-1200, PR 3 из 4 («да» Ерлана 11.12 16:59, ровно три пункта): asterion — без сверки после слияния в полосе 1;
// agents/reviewer.md — формат блокера (T-1201 п.1) и отдельный список «мелочи», asterion и munin пересказывают его так же;
// вердикт засчитывается по репозиторию PR — в asterion и munin одно правило.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (p) => readFileSync(join(plugin, p), "utf8");
/** Абзац (до пустой строки), где встречается `start`. */
const para = (s, start) => {
  const i = s.indexOf(start);
  assert.ok(i >= 0, `нет «${start}»`);
  const a = s.lastIndexOf("\n\n", i) + 2, b = s.indexOf("\n\n", i);
  return s.slice(a, b < 0 ? s.length : b);
};

test("T-1200 AC-15: asterion — полоса 1 без сверки после слияния, полосу считает скрипт, а не слово автора", () => {
  const when = para(read("skills/asterion/3-after-merge.md"), "Когда:");
  assert.match(when, /[Пп]олоса 1[^\n]*сверки после слияния нет/);
  assert.match(when, /lane\.mjs|`take-task\/steps\.md`, п\.5/, "полосу считает скрипт");
  for (const w of ["тест", "CI", "свои экраны", "ревьюер", "вечерн", "Голем"]) assert.ok(when.includes(w), `нет «${w}» в замене сверки`);
  const s = read("skills/asterion/SKILL.md");
  assert.match(s, /\| «Астерион: после слияния PR #N — полоса 1, сверки нет» \| журнал задачи \|/);
  assert.match(s, /\| сверка после слияния \(не в полосе 1\);/, "таблица разделов");
});

test("T-1200 AC-16: reviewer — блокер: файл:строка, что не так, доказательство, «править только <файлы>»; мелочи — отдельно и не в этот круг", () => {
  const r = read("agents/reviewer.md");
  assert.doesNotMatch(r, /отбирать будет исполнитель/);
  assert.doesNotMatch(r, /«можно позже»/);
  assert.match(r, /`файл:строка`, что не так, доказательство[^\n]*«править только <файлы>»/);
  assert.match(r, /«мелочи»[^\n]*исполнителю в этом круге не передаются/);
  assert.match(r, /«урок»/, "урок остаётся");
  for (const sk of ["asterion", "munin"]) {
    assert.match(read(`skills/${sk}/5-human-pr.md`), /как блокер ревьюера \(`agents\/reviewer\.md`\)[^\n]*«мелочи»/, `${sk}: 5-human-pr`);
    assert.match(read(`skills/${sk}/3-after-merge.md`), /«мелочи» ревьюера[^\n]*причина/, `${sk}: 3-after-merge`);
  }
});

test("T-1200 AC-17: вердикт по репозиторию PR — tradelab-app, tl-pm-demo, team-plugin, tradelab-orda только Астерион; DocsSystem — Мунин или Наиль", () => {
  const RULE = /tradelab-app, tl-pm-demo, team-plugin и tradelab-orda — только участник «Астерион»; DocsSystem — «Мунин» или «Наиль»/;
  for (const sk of ["asterion", "munin"]) {
    const p = para(read(`skills/${sk}/SKILL.md`), "Версия в вердикте");
    assert.match(p, RULE, `${sk}: правило по репозиторию`);
    assert.match(p, /[Зз]апись под чужим ключом[^\n]*не вердикт/, `${sk}: чужой ключ`);
  }
});
