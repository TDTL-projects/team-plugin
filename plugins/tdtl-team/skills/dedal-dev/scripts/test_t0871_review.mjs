// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_*.mjs
// T-0871, ревью PR #57 (замок tests-2.lock):
// Б1 — правку конфликта на сайте GitHub делает такой же merge-коммит (коммитер GitHub, второй родитель = база), поэтому update-branch
//      доказывает только дерево: дерево головы = дерево автоматического слияния (git merge-tree) проверенного коммита и базы;
// Б2 — подпись дописывается от merge-base, только неподписанным коммитам, push --force-with-lease, проверка — без merge-коммитов.
// Замечания: check-commits не принимает заглушку «Claude <модель>» и «Claude Code»; --roles без --since — ошибка вызова.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { gate, main as gateMain, LIGHT_CI } from "./label-gate.mjs";
import { unsigned } from "./check-commits.mjs";
import { main as usageMain } from "./run-usage.mjs";

const here = dirname(fileURLToPath(import.meta.url));
// T-1140 п.13: навык разрезан на ядро SKILL.md и файлы по случаю — правила ищем во всех *.md навыка (ядро первым).
const skill = ["SKILL.md", ...readdirSync(join(here, "..")).filter((f) => f.endsWith(".md") && f !== "SKILL.md").sort()].map((f) => readFileSync(join(here, "..", f), "utf8")).join("\n");
const section = (title) => {
  const i = skill.indexOf(`## ${title}`);
  assert.ok(i >= 0, `нет раздела «${title}»`);
  const j = skill.indexOf("\n## ", i + 3);
  return skill.slice(i, j < 0 ? undefined : j);
};
const quiet = (fn) => { const l = console.log, e = console.error; console.log = () => {}; console.error = () => {}; try { return fn(); } finally { console.log = l; console.error = e; } };

const HEAD = "ea6b1ac0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6", BASE = "167761d0aaaabbbbccccddddeeeeffff00001111";
const MERGE = "f00dbabe11112222333344445555666677778888", TREE = "7ee7ee0011112222333344445555666677778888", HAND = "4a4d4a4d11112222333344445555666677778888";
const checks = { check_runs: [{ id: 1, name: LIGHT_CI, status: "completed", conclusion: "success", head_sha: MERGE, app: { slug: "github-actions" } }] };
const pr = { state: "open", merged: false, draft: false, head: { sha: MERGE, ref: "claude/T-0853-goods" }, base: { ref: "main", sha: BASE } };
const merge = (tree) => ({ sha: MERGE, parents: [{ sha: HEAD }, { sha: BASE }],
  commit: { tree: { sha: tree }, committer: { name: "GitHub" }, message: "Merge branch 'main' into claude/T-0853-goods\n\n# Conflicts:\n#\tsrc/x.ts" } });

test("Б1: update-branch — дерево головы = дерево автоматического слияния — можно; правка конфликта на сайте (то же, но другое дерево) — нельзя", () => {
  assert.equal(gate({ pr, checks, sha: HEAD, local: MERGE, headCommit: merge(TREE), mergeTree: TREE }).ok, true);
  const r = gate({ pr, checks, sha: HEAD, local: MERGE, headCommit: merge(HAND), mergeTree: TREE });
  assert.equal(r.ok, false);
  assert.match(r.reason, /не проверенный коммит/);
});

test("Б1: вызов скрипта с --head-commit без --merge-tree — ошибка вызова (код 2): путь update-branch без сверки дерева закрыт", () => {
  const files = { "pr.json": JSON.stringify(pr), "c.json": JSON.stringify(checks), "h.json": JSON.stringify(merge(TREE)) };
  const read = (p) => files[p];
  assert.equal(quiet(() => gateMain(["--sha", HEAD, "--local", MERGE, "--pr", "pr.json", "--checks", "c.json", "--head-commit", "h.json"], read)), 2);
  assert.equal(quiet(() => gateMain(["--sha", HEAD, "--local", MERGE, "--pr", "pr.json", "--checks", "c.json", "--head-commit", "h.json", "--merge-tree", TREE], read)), 0);
  assert.equal(quiet(() => gateMain(["--sha", HEAD, "--local", MERGE, "--pr", "pr.json", "--checks", "c.json", "--head-commit", "h.json", "--merge-tree", HAND], read)), 1);
});

test("Б1: команда метки в навыке считает дерево git merge-tree и передаёт --merge-tree", () => {
  const s = section("Слияние — меткой");
  assert.match(s, /merge-tree --write-tree "\$R" "\$B"/);
  assert.match(s, /--merge-tree "\$T"/);
});

test("Б2: подпись — fetch базы, проверка без merge-коммитов, rebase от merge-base только неподписанных, push --force-with-lease, ревьюер заново", () => {
  const s = section("Роли");
  assert.match(s, /git -C <worktree> fetch -q origin <база>/);
  assert.match(s, /log --no-merges --format=/);
  assert.match(s, /merge-base origin\/<база> HEAD/);
  assert.match(s, /grep -qiE "\^Co-Authored-By: Claude \(Opus\|Sonnet\|Haiku\|Fable\)" \|\| git commit --amend/);
  assert.match(s, /--force-with-lease/);
  assert.match(s, /ревьюер на новый коммит/);
  assert.doesNotMatch(s, /git rebase origin\/<база> --exec/);
});

test("check-commits: заглушка «Claude <модель>» и «Claude Code» — не подпись модели", () => {
  const L = (body) => `aaaaaaa1\0${body}\x1e`;
  assert.deepEqual(unsigned(L("x\n\nCo-Authored-By: Claude <модель> <noreply@anthropic.com>")), ["aaaaaaa1"]);
  assert.deepEqual(unsigned(L("x\n\nCo-Authored-By: Claude Code <noreply@anthropic.com>")), ["aaaaaaa1"]);
  assert.deepEqual(unsigned(L("x\n\nCo-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>")), []);
});

test("--roles без --since — ошибка вызова (код 2), а не пустой массив", () => {
  assert.equal(quiet(() => usageMain(["--roles", "/нет/такого.jsonl"])), 2);
});
