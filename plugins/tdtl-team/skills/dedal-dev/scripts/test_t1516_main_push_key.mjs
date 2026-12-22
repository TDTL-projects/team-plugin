// T-1516: version.yml пушит в main ключом развёртывания MAIN_PUSH_KEY; без ключа — GITHUB_TOKEN, как раньше.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const w = readFileSync(new URL("../../../../../.github/workflows/version.yml", import.meta.url), "utf8");

test("T-1516: ключ не попадает в лог и .git/config, файл удаляется, хост GitHub сверяется", () => {
  assert.doesNotMatch(w, /set -\w*x|core\.sshCommand|ssh-key:/);
  assert.ok(w.includes(`trap 'rm -rf "$d"' EXIT`));
  assert.match(w, /unset MAIN_PUSH_KEY/);
  assert.match(w, /StrictHostKeyChecking=yes/);
});

test("T-1516: job с push — в окружении main-push (ключ — только для main, не секрет репозитория)", () => {
  const job = w.slice(w.indexOf("\n  bump:"), w.indexOf("\n    steps:"));
  assert.match(job, /\n    environment: main-push(\s|$)/);
});

test("T-1516: без ключа — origin; push ключом не будит сценарии — [skip ci] в коммите", () => {
  assert.match(w, /to=origin\n\s+if \[ -n "\$MAIN_PUSH_KEY" \]; then/);
  assert.match(w, /git push -q "\$to" HEAD:main/);
  assert.match(w, /git commit -q -m "Версия плагина \$next \[skip ci\]"/);
});
