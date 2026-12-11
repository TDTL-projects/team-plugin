// node --test plugins/tdtl-team/skills/take-task/scripts/test_lane_gate_8.mjs
// T-1200, PR 2, ревьюер круг 1: fast-mode tradelab-app не знает своей задачи и называет свою спеку и свой замок
// («замки тестов и спеки») — полоса 1 в режиме «задача» была недостижима. Своё (specs/<задача>/…, файлы своих замков) не в счёт;
// чужое — по-прежнему полоса 2. Плюс тексты по блокерам 2–5 круга 1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { main as lane } from "./lane.mjs";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const tmp = mkdtempSync(join(tmpdir(), "t1200-r8-"));
let n = 0;
const file = (t) => { const p = join(tmp, `f${n++}.txt`); writeFileSync(p, t); return p; };
const CLEAN = "Стоп-список: «да» Ерлана не нужно — можно сливать после зелёного CI, ревьюера и демо.\n";
const root = () => {
  const r = mkdtempSync(join(tmp, "root-"));
  mkdirSync(join(r, ".git"));
  for (const t of ["T-0001", "T-0002"]) mkdirSync(join(r, "specs", t), { recursive: true });
  writeFileSync(join(r, "specs/T-0001/tests.lock"), "tests/e2e/mine.spec.ts\n");
  writeFileSync(join(r, "specs/T-0002/tests.lock"), "tests/e2e/other.spec.ts\n");
  return r;
};
const TL = (fast, task = "T-0001") => lane(["--repo", "tradelab-app", "--complexity", "простая", "--changed", file("A\tsrc/lib/x.ts\n"),
  "--stop-list", file(CLEAN), "--fast-mode", file(fast), "--root", root(), ...(task ? ["--task", task] : [])]);
const first = (r) => r.out.split("\n")[0];

test("T-1200 AC-12: tradelab-app, своя спека, свой замок и файл своего замка в выводе fast-mode — полоса 1", () => {
  const r = TL("в режим «задача»:\n- specs/T-0001/spec.md — замки тестов и спеки\n- specs/T-0001/tests.lock — замки тестов и спеки\n- tests/e2e/mine.spec.ts — замки тестов и спеки\n");
  assert.equal(r.code, 0, r.out);
  assert.equal(first(r), "полоса 1", r.out);
});

test("T-1200 AC-12: чужая спека, чужой замок, своё без --task и прочие причины fast-mode — как раньше", () => {
  assert.equal(first(TL("в режим «задача»:\n- specs/T-0002/tests.lock — замки тестов и спеки\n")), "полоса 2");
  assert.equal(first(TL("в режим «задача»:\n- tests/e2e/other.spec.ts — замки тестов и спеки\n")), "полоса 2");
  assert.equal(first(TL("в режим «задача»:\n- specs/T-0001/spec.md — замки тестов и спеки\n", null)), "полоса 2", "без --task своего нет");
  assert.equal(first(TL("в режим «задача»:\n- specs/T-0001/spec.md — замки тестов и спеки\n- src/lib/auth/s.ts — вход и правила доступа\n")), "полоса 3");
  assert.equal(first(TL("в режим «задача»:\n- specs/T-0001/spec.md — замки тестов и спеки\n- scripts/x.mjs — сторожа и скрипты проверок\n")), "полоса 2");
});

const steps = readFileSync(join(plugin, "skills/take-task/steps.md"), "utf8");
const para = () => { const i = steps.indexOf("**Полоса и проверки скриптом (T-1200).**"); return steps.slice(i, steps.indexOf("\n## ", i)); };

test("T-1200 AC-13: полоса 3 не равна «да» — что требует «да», решает п.9, 3, как раньше; только правка проверок ведёт в п.9, 2", () => {
  const b = para();
  assert.doesNotMatch(b, /[Пп]олоса 3 — п\.9, 3/);
  assert.match(b, /«да» — только то, что названо в п\.9, 3/);
  const p6 = steps.slice(steps.indexOf("## 6. Ревьюер"), steps.indexOf("## 7. PR и CI"));
  assert.doesNotMatch(p6, /сверил скрипт/, "ревьюер проходит свои пункты сам");
  assert.match(p6, /проходит их сам, как раньше/);
  const t = readFileSync(join(plugin, "skills/dedal-dev/task.md"), "utf8");
  const p8a = t.split("\n").find((l) => l.startsWith("**8а. Полоса**"));
  assert.match(p8a, /пп\.9–14 как раньше/, "тестировщик и демо не пропускаются");
});

test("T-1200 AC-14: grep для --risky ловит образцы ревьюера, блок идёт из корня и снимает CRLF замков", () => {
  const b = para();
  const line = b.split("\n").find((l) => l.startsWith("grep '^+'"));
  assert.ok(line, "нет строки grep по добавленным строкам");
  const re = new RegExp(line.match(/grep -E "(.*?)" >> /)[1].replace(/\\"/g, '"').replace(/\\`/g, "`"));
  for (const s of ['import socket', 'import http.client', 'from http import client', 'os.popen("curl x")', 'os.execvp(a, b)', 'import httpx',
    'fs.rm(dir, {recursive:true}, cb)', 'await fs.promises.rm(p)', 'import { rm } from "node:fs/promises"', 'import dns from "node:dns/promises"',
    'import cluster from "node:cluster"', 'await import(`node:child_process`)', '"mcpServers": { "x": {} }', 'fetch (url)', 'import { request } from "undici"',
    'import { x } from "node:child_process"', '"hooks": {}'])
    assert.match("+" + s, re, s);
  assert.doesNotMatch("+  assert.match(block, /child_process/);", re);
  assert.match(b, /cd "\$\(git rev-parse --show-toplevel\)"/);
  assert.match(b, /tr -d '\\r' < "\$L"/);
  assert.match(b, /\$D\/gate` пуст/);
  assert.match(b, /«нет AC»/);
});
