#!/usr/bin/env node
// Навык dedal-dev (T-0863): можно ли ставить метку «автослияние» на PR tradelab-app.
// Случай PR #204 (30.11): метку поставили, пока CI на последнем коммите ещё шёл; сценарий счёл конец CI после метки
// «новым коммитом», снял метку, PR простоял час. Метка — только когда голова PR = проверенный коммит, он запушен
// и все проверки GitHub Actions на нём закончились зелёными, включая лёгкий CI.
// Голова — merge-коммит GitHub после update-branch («ветка отстала») поверх проверенного коммита — тоже можно: такой коммит
// приносит только main (--head-commit: ответ gh api commits/<голова>; --merge-tree: дерево автоматического слияния — T-0871).
// checks.json — ответ check-runs головы (check_runs, total_count) вместе со списком запусков ci.yml на ней (workflow_runs).
// Пустой запуск нового CI (успешен, а проверки в нём пропущены) отсеиваем: иначе его пропущенные задачи заслоняют настоящий
// зелёный и метку не поставить (T-2047). Условие — как isEmpty в tradelab-app scripts/merge-gate.mjs (T-2035).
//   node label-gate.mjs --sha <проверенный> --local <HEAD worktree | none> --pr pr.json --checks checks.json [--head-commit head.json --merge-tree <дерево>]
// Вызов целиком — SKILL.md, «Слияние — меткой». --local none — у PR нет своего worktree (подтянуть main, PR волны в main).
// Код 0 — «можно ставить метку»; 1 — «нельзя: …» (жди или чини); 2 — неверный вызов. Без сети, без внешних команд, файлы только читает.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Те же имена, что в tradelab-app scripts/automerge.mjs (LIGHT_CI, SELF) и .github/workflows/automerge.yml (job unlabel)
export const LIGHT_CI = "Линт, типы, юнит-тесты, сторож данных";
const SELF = "Автослияние";
const OK = new Set(["success", "skipped", "neutral"]);
// Имена задач ci.yml tradelab-app: WAKE — как в scripts/automerge.mjs, CHANGES и BASE_CI — как в scripts/merge-gate.mjs
const CHANGES = "Что изменилось", BASE_CI = "База: pgTAP и типы", WAKE = "Разбудить автослияние";

// Наборы проверок (check_suite.id) пустых запусков. Итог запуска обязан быть success: не прочитан — не пустой.
// Нет в наборе лёгкой или «Базы» — список неполный, тоже не пустой. Проверка без набора ни в какой не входит.
function emptySuites(checkRuns, workflowRuns) {
  const suites = new Map();
  for (const r of checkRuns) {
    const id = r.check_suite?.id;
    if (id != null) suites.set(id, [...(suites.get(id) ?? []), r]);
  }
  const empty = new Set();
  for (const [id, jobs] of suites) {
    const ended = (name) => jobs.find((j) => j.name === name)?.conclusion;
    if (workflowRuns?.find((w) => w.check_suite_id === id)?.conclusion === "success"
      && ended(CHANGES) === "success" && ended(LIGHT_CI) === "skipped" && ended(BASE_CI) === "skipped"
      && jobs.every((j) => [CHANGES, WAKE].includes(j.name) || j.conclusion === "skipped")) empty.add(id);
  }
  return empty;
}

const sameSha = (a, b) => {
  const x = String(a || "").toLowerCase(), y = String(b || "").toLowerCase();
  return x.length >= 7 && y.length >= 7 && (x.startsWith(y) || y.startsWith(x));
};

// Merge-коммит, который делает GitHub на update-branch: два родителя, первый — прежняя голова ветки (проверенный коммит),
// второй — голова базы PR (T-0871: так update-branch отличается от правки конфликта на сайте GitHub — у той второй родитель другой
// или в коммите свои правки), коммитер GitHub (web-flow), сообщение «Merge branch '<база>' into <ветка>».
// base — base.sha из ответа о PR; в ответе GitHub оно есть всегда (без него — сверки второго родителя нет, как до T-0871).
// Ревью PR #57: правку конфликта на сайте GitHub делает такой же merge-коммит (коммитер GitHub, второй родитель — база, то же сообщение),
// поэтому своих правок нет, только если дерево головы = дерево автоматического слияния проверенного коммита и базы:
// tree — `git merge-tree --write-tree <проверенный> <base.sha>` (код 0, без конфликтов). Вызов скрипта с --head-commit без --merge-tree — ошибка.
export function githubUpdateMerge(commit, reviewed, base, tree) {
  const parents = commit?.parents ?? [];
  return parents.length === 2 && sameSha(parents[0]?.sha, reviewed) && (!base || sameSha(parents[1]?.sha, base))
    && (tree === undefined || sameSha(commit?.commit?.tree?.sha, tree))
    && commit?.commit?.committer?.name === "GitHub" && /^Merge branch '[^']+' into /.test(commit?.commit?.message ?? "");
}

/**
 * @param {{ pr: any, checks: any, sha: string, local: string, headCommit?: any, mergeTree?: string }} a
 * @returns {{ ok: boolean, reason: string }}
 */
export function gate({ pr, checks, sha, local, headCommit, mergeTree }) {
  const no = (reason) => ({ ok: false, reason });
  if (!pr?.head?.sha) return no("нет ответа о PR — перечитай PR");
  if (pr.merged) return no("PR уже слит");
  if (pr.state !== "open") return no("PR закрыт");
  if (pr.draft) return no("PR — черновик");
  const head = pr.head.sha;
  const updated = !sameSha(head, sha) && headCommit && sameSha(headCommit.sha, head) && githubUpdateMerge(headCommit, sha, pr.base?.sha, mergeTree);
  if (!sameSha(head, sha) && !updated) return no(`голова PR ${head.slice(0, 7)} — не проверенный коммит ${String(sha).slice(0, 7)}: в ветке новый коммит, проверь его заново`);
  if (local !== "none" && !sameSha(head, local)) return no(`последний коммит ${String(local).slice(0, 7)} не запушен или worktree не подтянут (голова PR ${head.slice(0, 7)})`);
  const runs = Array.isArray(checks) ? checks : checks?.check_runs;
  if (!Array.isArray(runs)) return no("нет ответа о проверках — перечитай check-runs");
  if (typeof checks?.total_count === "number" && checks.total_count > runs.length) return no(`проверок ${checks.total_count}, прочитано ${runs.length} — прочитай все страницы`);
  // последняя проверка по каждому имени (перезапуск заменяет прежнюю), только GitHub Actions, без самого автослияния
  const actions = runs.filter((r) => r.app?.slug === "github-actions" && r.name !== SELF);
  if (actions.some((r) => r.head_sha && !sameSha(r.head_sha, head))) return no("проверки не для головы PR — запроси check-runs по её sha");
  const empty = emptySuites(actions, checks?.workflow_runs);
  const by = new Map();
  for (const r of actions) {
    if (empty.has(r.check_suite?.id)) continue;
    const prev = by.get(r.name);
    if (!prev || r.id > prev.id) by.set(r.name, r);
  }
  const latest = [...by.values()];
  const going = latest.filter((c) => c.status !== "completed");
  if (going.length) return no(`CI ещё идёт (${going.map((c) => c.name).join(", ")}) — жди конца, метку после`);
  const red = latest.filter((c) => !OK.has(c.conclusion));
  if (red.length) return no(`красные проверки: ${red.map((c) => c.name).join(", ")}`);
  if (!latest.some((c) => c.name === LIGHT_CI && c.conclusion === "success")) return no("нет зелёного лёгкого CI на голове PR — жди или запусти");
  return { ok: true, reason: `можно ставить метку: голова PR ${head.slice(0, 7)} ${updated ? "— merge main поверх проверенного" : "проверена"}, CI на ней закончился зелёным` };
}

function arg(argv, name) {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : undefined;
}

export function main(argv, read = (p) => readFileSync(p, "utf8")) {
  const sha = arg(argv, "--sha"), prPath = arg(argv, "--pr"), checksPath = arg(argv, "--checks"), local = arg(argv, "--local"), headPath = arg(argv, "--head-commit");
  const mergeTree = arg(argv, "--merge-tree");
  if (!sha || !prPath || !checksPath || !local) {
    console.error("как вызвать: node label-gate.mjs --sha <проверенный коммит> --local <HEAD worktree | none> --pr pr.json --checks checks.json [--head-commit head.json --merge-tree <дерево git merge-tree>]");
    return 2;
  }
  let pr, checks, headCommit;
  try { pr = JSON.parse(read(prPath)); checks = JSON.parse(read(checksPath)); if (headPath) headCommit = JSON.parse(read(headPath)); } catch (e) {
    console.log(`нельзя: не прочитал ответ GitHub (${e.message}) — перечитай PR и проверки`);
    return 1;
  }
  // путь update-branch (голова ≠ проверенный) без дерева автоматического слияния закрыт: ошибка вызова; голова = проверенный - дерево не нужно
  if (headCommit && !mergeTree && pr?.head?.sha && !sameSha(pr.head.sha, sha)) {
    console.error("как вызвать: голова PR — не проверенный коммит, нужен --merge-tree <дерево git merge-tree --write-tree <проверенный> <base.sha>>");
    return 2;
  }
  const r = gate({ pr, checks, sha, local, headCommit, mergeTree });
  console.log(r.ok ? r.reason : `нельзя: ${r.reason}`);
  return r.ok ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
