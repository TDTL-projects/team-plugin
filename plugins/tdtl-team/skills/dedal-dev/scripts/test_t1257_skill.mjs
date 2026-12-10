// T-1257: будильник «Автослияния» tradelab-app — раз в сутки; PR с меткой не слит за 9,5 минут — Дедал жмёт кнопку сценария.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(here, "..", f), "utf8");
const section = (text, title) => {
  const i = text.indexOf(`## ${title}`);
  assert.ok(i >= 0, `нет раздела «${title}»`);
  const j = text.indexOf("\n## ", i + 3);
  return text.slice(i, j < 0 ? undefined : j);
};

test("T-1257 AC-3: tradelab-app — метка стоит, не слит за 9,5 минут — кнопка сценария этого репозитория", () => {
  const s = section(read("merge.md"), "Слияние — меткой (tradelab-app, T-0769)");
  assert.match(s, /Не слит за 9,5 минут, метка стоит — кнопка `gh api -X POST repos\/TDTL-projects\/tradelab-app\/actions\/workflows\/automerge\.yml\/dispatches -f ref=main`/);
  assert.doesNotMatch(s, /tl-pm-demo\/actions\/workflows/, "кнопка tl-pm-demo — в своём разделе");
});

test("T-1257 AC-3: шаг 4а — открыт с меткой: кнопка и ждать", () => {
  const a = read("start.md").split("\n").find((l) => l.startsWith("4а. "));
  assert.ok(a, "нет шага 4а");
  assert.match(a, /открыт с меткой — кнопка \(`merge\.md`\) и жди/);
});
