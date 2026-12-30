// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_*.mjs
// T-2085 AC-5: правила разведчика не входят в чтение запуска; сами пределы держат прежние тесты.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dir, f), "utf8");
// Файлы счёта чтения запуска — как в test_t1140_split.mjs и test_t1311_slim.mjs.
const RUN = ["SKILL.md", "start.md", "merge.md", "roles.md", "tracker.md", "cost.md", "return.md", "task.md", "fast.md", "wave.md"];

test("T-2085 AC-5: текста правил разведчика нет в файлах, которые читает рабочий запуск", () => {
  for (const rule of ["разведчик: N вызовов, мимо M", "Ответ — подсказка, а не доказательство"]) {
    assert.ok(read("refs/scout.md").includes(rule), `в refs/scout.md нет «${rule}»`);
    for (const f of RUN) assert.ok(!read(f).includes(rule), `${f}: «${rule}»`);
  }
});
