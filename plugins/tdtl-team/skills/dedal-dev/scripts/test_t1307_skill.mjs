// T-1307: общие файлы с открытыми PR — до взятия задачи; один пуш; очередь после запуска — у диспетчера; версия plugin.json — при слиянии.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const skills = join(here, "..", "..");
const root = join(skills, "..", "..", "..");
const read = (p) => readFileSync(p, "utf8");
const steps = read(join(skills, "take-task", "steps.md"));
const dd = (f) => read(join(skills, "dedal-dev", f));
const part = (text, head) => {
  const i = text.indexOf(`\n## ${head}`);
  assert.ok(i >= 0, `нет раздела «${head}»`);
  const j = text.indexOf("\n## ", i + 4);
  return text.slice(i, j < 0 ? undefined : j);
};

test("T-1307 AC-1: steps.md п.1 — «Затрагивает» против файлов открытых PR в ту же базу; общий файл — следующая без пересечения или конец запуска", () => {
  const s = part(steps, "1. Взять");
  assert.match(s, /\*\*Общие файлы с открытыми PR\*\* \(T-1307\)/);
  assert.match(s, /«Затрагивает»/);
  assert.match(s, /pulls\?state=open&base=<база>/);
  assert.match(s, /pulls\/<N>\/files/);
  assert.match(s, /следующ[а-я]+ [^.\n]*без пересечения/);
  assert.match(s, /конец запуска/);
});

test("T-1307 AC-2: ветка — от свежей базы (git fetch перед веткой)", () => {
  const s = part(steps, "2. Ветка, зерно, факты");
  assert.match(s, /От свежей базы/);
  assert.match(s, /git fetch origin/);
});

test("T-1307 AC-3: Дедал — «Ранний выход» называет общий файл открытого PR ссылкой на steps.md п.1", () => {
  const l = dd("start.md").split("\n").find((x) => x.includes("**Ранний выход**"));
  assert.ok(l, "нет «Ранний выход»");
  assert.match(l, /общий файл с открытым PR[^)]*`take-task\/steps\.md`, п\.1/);
});

test("T-1307 AC-4: один пуш — в steps.md п.7; «Спека и тесты» в TradeLab не пушится отдельно", () => {
  const s7 = part(steps, "7. PR и CI");
  assert.match(s7, /\*\*Один пуш\*\* \(T-1307\)/);
  assert.match(s7, /спека, тесты, код, проверки у себя и итог ревьюера/);
  assert.match(s7, /по ревьюеру и проверяющему[^\n]*одним пушем/);
  const s3 = part(steps, "3. Спека и тесты до кода");
  assert.doesNotMatch(s3, /и push ветки/);
  assert.doesNotMatch(s3, /Коммит «T-xxxx Спека и тесты», push \(PR пока не открывай\)/);
  assert.match(s3, /после коммита и push — запись «Паровоз: правка проверок вне зерна/, "остановке ТД+XP ветка в GitHub нужна");
});

test("T-1307 AC-5: Дедал и исполнитель — без отдельных пушей", () => {
  const t = dd("task.md");
  assert.doesNotMatch(t, /Коммит «T-xxxx Спека и тесты», push\./);
  assert.match(t.split("\n").find((l) => l.startsWith("**10. PR и CI**")), /один пуш/);
  assert.match(dd("wave.md"), /один пуш \(`take-task\/steps\.md`, п\.7\)/);
  assert.match(part(dd("fast.md"), "7. PR и CI"), /один пуш/i);
  const ex = read(join(skills, "..", "agents", "dev-executor.md"));
  assert.doesNotMatch(ex, /Push в свою ветку/);
  assert.match(ex, /не пушишь/);
});

test("T-1307 AC-6: очередь после конца запуска — повод `queue` диспетчера, одной строкой в «Коротком запуске»", () => {
  const l = dd("start.md").split("\n").find((x) => x.startsWith("**Короткий запуск**"));
  assert.match(l, /повод `queue`/);
  assert.match(l, /T-1307/);
});

test("T-1307 AC-7: версия plugin.json — при слиянии: workflow на push в main, бот, защита от цикла; PR задачи версию не трогает", () => {
  const p = join(root, ".github", "workflows", "version.yml");
  assert.ok(existsSync(p), "нет .github/workflows/version.yml");
  const w = read(p);
  assert.match(w, /push:\s*\n\s*branches: \[main\]/);
  assert.match(w, /plugins\/tdtl-team\/\*\*/);
  assert.match(w, /contents: write/);
  assert.match(w, /github\.actor != 'github-actions\[bot\]'/);
  assert.match(w, /cancel-in-progress: false/);
  assert.deepEqual([...w.matchAll(/secrets\W+(\w+)/g)].map((m) => m[1]), ["MAIN_PUSH_KEY", "TRACKER_VERDICTS_KEY"], "секретов два: ключ push в main (T-1516) и ключ Studio у шага отчёта (T-1564)");
  const claude = read(join(root, "CLAUDE.md"));
  assert.doesNotMatch(claude, /Каждый PR поднимает версию/);
  assert.match(claude, /version\.yml/);
  assert.doesNotMatch(read(join(root, "README.md")), /при каждой правке поднимать `version`/);
});
