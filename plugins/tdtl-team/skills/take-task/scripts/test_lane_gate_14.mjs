// node --test plugins/tdtl-team/skills/take-task/scripts/test_lane_gate_14.mjs
// T-1200, пакет «да» Ерлана 12.12 09:03, пункт 1: take-task, «Метки в журнале» — вердикт по PR засчитывается по репозиторию PR
// (tradelab-app, tl-pm-demo, team-plugin, tradelab-orda — только «Астерион»; DocsSystem — «Мунин» или «Наиль»), как в asterion и munin.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const line = readFileSync(join(dir, "SKILL.md"), "utf8").split("\n").find((l) => l.startsWith("- Вердикты засчитываются"));

test("T-1200 AC-27: take-task — вердикт по PR засчитывается по репозиторию PR, по зерну — по линии задачи", () => {
  assert.ok(line, "нет пункта «Вердикты засчитываются…»");
  assert.match(line, /по репозиторию PR/);
  assert.match(line, /tradelab-app, tl-pm-demo, team-plugin и tradelab-orda — только участник «Астерион»[^.]*по задаче SP-32 тоже/);
  assert.match(line, /DocsSystem — участник «Мунин» или владелец линии — участник «Наиль»/);
  assert.match(line, /[Вв]ердикт по зерну — проверяющий линии задачи: ТД\+XP — «Мунин» или «Наиль», остальные — «Астерион»/);
  assert.doesNotMatch(line, /по задаче (P-08|SP-32) запись участника «Астерион» — не вердикт/, "старое правило по линии");
  assert.match(line, /запись Ерлана — не вердикт/);
  assert.match(line, /Комментарии в PR на GitHub за «да» и за вердикт не считаются/);
});
