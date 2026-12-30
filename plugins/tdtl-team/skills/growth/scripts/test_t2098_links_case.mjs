// node --test plugins/tdtl-team/skills/growth/scripts/test_t2098_links_case.mjs
// T-2098, блокер ревью круга 1. Только чтение файлов, без сети.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");

test("T-2098 AC-6: в условии новой пары сказано, что Г-… здесь — номера задач Studio", () => {
  const intro = readFileSync(join(dir, "exam/links-case.md"), "utf8").split(/^## /m)[0];
  assert.match(intro.replace(/\s+/g, " "), /Г-…[^.]*номера задач Studio/, "в условии не сказано, что Г-… — номера задач Studio");
});
