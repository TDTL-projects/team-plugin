#!/usr/bin/env node
// Навык dedal-dev (T-0863): можно ли ставить метку «автослияние» на PR tradelab-app.
// Случай PR #204 (30.11): метку поставили, пока CI на последнем коммите ещё шёл; сценарий счёл конец CI после метки
// «новым коммитом», снял метку, PR простоял час. Метка — только когда голова PR = проверенный коммит, он запушен
// и все проверки GitHub Actions на нём закончились зелёными, включая лёгкий CI.
//   gh api repos/TDTL-projects/tradelab-app/pulls/<N> > pr.json
//   gh api "repos/TDTL-projects/tradelab-app/commits/$(node -p "require('./pr.json').head.sha")/check-runs?per_page=100" > checks.json
//   node label-gate.mjs --sha <проверенный коммит> --local "$(git -C <worktree> rev-parse HEAD)" --pr pr.json --checks checks.json
// Код 0 — «можно ставить метку»; 1 — «нельзя: …» (жди или чини); 2 — неверный вызов. Без сети, без внешних команд, файлы только читает.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Те же имена, что в tradelab-app scripts/automerge.mjs (LIGHT_CI, SELF) и .github/workflows/automerge.yml (job unlabel)
export const LIGHT_CI = "Линт, типы, юнит-тесты, сторож данных";
const SELF = /^Автослияние/;
const OK = new Set(["success", "skipped", "neutral"]);

const sameSha = (a, b) => {
  const x = String(a || "").toLowerCase(), y = String(b || "").toLowerCase();
  return x.length >= 7 && y.length >= 7 && (x.startsWith(y) || y.startsWith(x));
};

/**
 * @param {{ pr: any, checks: any, sha: string, local?: string }} a
 * @returns {{ ok: boolean, reason: string }}
 */
export function gate({ pr, checks, sha, local }) {
  const no = (reason) => ({ ok: false, reason });
  if (!pr?.head?.sha) return no("нет ответа о PR — перечитай PR");
  if (pr.merged) return no("PR уже слит");
  if (pr.state !== "open") return no("PR закрыт");
  if (pr.draft) return no("PR — черновик");
  const head = pr.head.sha;
  if (!sameSha(head, sha)) return no(`голова PR ${head.slice(0, 7)} — не проверенный коммит ${String(sha).slice(0, 7)}: в ветке новый коммит, проверь его заново`);
  if (local !== undefined && !sameSha(head, local)) return no(`последний коммит ${String(local).slice(0, 7)} не запушен (голова PR ${head.slice(0, 7)})`);
  const runs = Array.isArray(checks) ? checks : checks?.check_runs;
  if (!Array.isArray(runs)) return no("нет ответа о проверках — перечитай check-runs");
  // последняя проверка по каждому имени (перезапуск заменяет прежнюю), только GitHub Actions, без самого автослияния
  const by = new Map();
  for (const r of runs) {
    if (r.app?.slug !== "github-actions" || SELF.test(r.name ?? "")) continue;
    if (r.head_sha && !sameSha(r.head_sha, head)) return no("проверки не для головы PR — запроси check-runs по её sha");
    const prev = by.get(r.name);
    if (!prev || r.id > prev.id) by.set(r.name, r);
  }
  const latest = [...by.values()];
  const going = latest.filter((c) => c.status !== "completed");
  if (going.length) return no(`CI ещё идёт (${going.map((c) => c.name).join(", ")}) — жди конца, метку после`);
  const red = latest.filter((c) => !OK.has(c.conclusion));
  if (red.length) return no(`красные проверки: ${red.map((c) => c.name).join(", ")}`);
  if (!latest.some((c) => c.name === LIGHT_CI && c.conclusion === "success")) return no("нет зелёного лёгкого CI на голове PR — жди или запусти");
  return { ok: true, reason: `можно ставить метку: голова PR ${head.slice(0, 7)} проверена, CI на ней закончился зелёным` };
}

function arg(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : undefined;
}

export function main(argv, read = (p) => readFileSync(p, "utf8")) {
  const sha = arg(argv, "--sha"), prPath = arg(argv, "--pr"), checksPath = arg(argv, "--checks"), local = arg(argv, "--local");
  if (!sha || !prPath || !checksPath) {
    console.error("как вызвать: node label-gate.mjs --sha <проверенный коммит> [--local <HEAD worktree>] --pr pr.json --checks checks.json");
    return 2;
  }
  let pr, checks;
  try { pr = JSON.parse(read(prPath)); checks = JSON.parse(read(checksPath)); } catch (e) {
    console.log(`нельзя: не прочитал ответ GitHub (${e.message}) — перечитай PR и проверки`);
    return 1;
  }
  const r = gate({ pr, checks, sha, local });
  console.log(r.ok ? r.reason : `нельзя: ${r.reason}`);
  return r.ok ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
