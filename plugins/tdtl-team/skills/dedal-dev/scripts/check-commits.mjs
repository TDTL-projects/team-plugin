#!/usr/bin/env node
// Навык dedal-dev (T-0871): у каждого коммита ветки задачи — подпись модели, на которой его сделала роль
// («Co-Authored-By: Claude <модель> <noreply@anthropic.com>»). У T-0861 и T-0853 подписей не было — модель исполнителя не доказать.
//   git -C <worktree> log --format='%H%x00%B%x1e' origin/<база>..HEAD | node check-commits.mjs
// Только сообщает, код 0 (T-1365 Х1): без подписи — строка со списком коммитов в журнал; подпись — учёт, историю ради неё не переписываем,
// модель роли — в run-usage. Без сети, без внешних команд.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SIGN = /^Co-Authored-By:\s*Claude\s+(Opus|Sonnet|Haiku|Fable)\s+\d[^<]*<[^>]+>\s*$/im;   // модель по имени и номеру, не заглушка «<модель>» и не «Claude Code»

/** Коммиты без подписи модели: вход — вывод git log с форматом %H%x00%B%x1e. */
export function unsigned(log) {
  return String(log).split("\x1e").map((x) => x.replace(/^\s+/, "")).filter(Boolean).map((x) => {
    const i = x.indexOf("\0");
    return { sha: i < 0 ? x.trim() : x.slice(0, i).trim(), body: i < 0 ? "" : x.slice(i + 1) };
  }).filter((c) => c.sha && !SIGN.test(c.body)).map((c) => c.sha);
}

export function main(input) {
  const bad = unsigned(input);
  if (!bad.length) { console.log("все коммиты с подписью модели"); return 0; }
  console.log(`без подписи модели: ${bad.map((s) => s.slice(0, 8)).join(", ")} — учёт, историю не переписываем; модель роли — в run-usage`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main(readFileSync(0, "utf8")));
