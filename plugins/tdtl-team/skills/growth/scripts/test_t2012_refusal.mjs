// node --test plugins/tdtl-team/skills/growth/scripts/test_t2012_refusal.mjs
// T-2012, блокер ревью круга 1: пересказ без компании — правило и для возражения, и для отказа. Только чтение файлов, без сети.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const file = join(dirname(fileURLToPath(import.meta.url)), "..", "sales.md");
const norm = (s) => s.toLowerCase().replaceAll("ё", "е").replace(/\s+/g, " ");

test("T-2012 AC-2: возражение и отказ — только пересказом, по которому компанию не узнать", () => {
  const found = norm(readFileSync(file, "utf8")).split(/\.(?: |$)/)
    .some((x) => [/возражени/, /отказ/, /по которому компанию не узнать/].every((re) => re.test(x)));
  assert.ok(found, "нет фразы, где вместе возражение, отказ и «по которому компанию не узнать»");
});
