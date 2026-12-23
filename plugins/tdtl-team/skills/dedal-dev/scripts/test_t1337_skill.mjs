// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1337_skill.mjs
// T-1337: «На приёмке» Дедал сам не ставит — ведёт задачу: «В работе» или «Ожидание»; «На приёмке» ставит трекер (когда — T-1568),
// если принимает человек; его Дедал не откатывает.
// Правило — одно место (dedal-dev/tracker.md), остальные файлы навыка и агенты dev-* не велят ставить или возвращать «На приёмке».
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..");
const agents = join(dir, "..", "..", "agents");
const files = [
  ...readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => join(dir, f)),
  ...readdirSync(agents).filter((f) => f.startsWith("dev-") && f.endsWith(".md")).map((f) => join(agents, f)),
];

test("правило «Статус, пока PR открыт» — в tracker.md", () => {
  assert.match(readFileSync(join(dir, "tracker.md"), "utf8"),
    /^- \*\*Статус, пока PR открыт\*\* \(T-1337\): работаешь — «В работе», ждёшь \(CI, «да», вердикт\) — «Ожидание» и .*«На приёмке» ставит трекер, не ты: .*«На приёмке» — статус не трогаешь и при остановке, и по ответу\.$/m);
});

test("нигде в навыке и dev-* не велено ставить, держать или возвращать «На приёмке»", () => {
  const bad = /(остаётся|верни|ставь|поставь|переведи в|переводишь в) «На приёмке»|верни «В работе»/;
  const hits = files.filter((f) => bad.test(readFileSync(f, "utf8")));
  assert.deepEqual(hits, []);
});

test("«Слить не дали» ссылается на правило, а не задаёт статус сам", () => {
  const m = readFileSync(join(dir, "merge.md"), "utf8");
  assert.match(m, /статус задачи — как у ждущей \(`tracker\.md`, «Статус, пока PR открыт»; вызов Studio — сначала `wait`, `studio-call\.md` п\.4\)/);
});
