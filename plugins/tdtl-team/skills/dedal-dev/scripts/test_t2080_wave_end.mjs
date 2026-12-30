// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t2080_wave_end.mjs
// T-2080 (T-2077 п.2 и п.3): конец волны не гоняет дорогое дважды — мутации Nexus один раз и последними, приёмка
// засчитывает части из разных запусков, зелёный прогон Орды на том же коммите волны (и ночной) заменяет часть 1.
// Тексты проверяются по смыслу опорными фразами; команды из run-checks.md и refs/orda-full.md исполняются с заглушкой gh.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, chmodSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const skills = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (f) => readFileSync(join(skills, f), "utf8");
const RC = () => read("dedal-dev/run-checks.md");
const WAVE = () => read("dedal-dev/wave.md");
const ORDA = () => read("dedal-dev/refs/orda-full.md");

/** Раздел от заголовка до следующего заголовка того же уровня. */
const section = (s, start) => {
  const i = s.indexOf(start);
  assert.ok(i >= 0, `нет раздела «${start}»`);
  const j = s.indexOf("\n## ", i + start.length);
  return s.slice(i, j < 0 ? undefined : j);
};
const checkpoints = () => section(RC(), "## Полный прогон — только на чекпоинтах");
const waveEnd = () => section(WAVE(), "## Конец волны");
/** Где сказано о конце волны: раздел прогона и «Конец волны». Команда запуска — не текст правила. */
const endRules = () => `${checkpoints()}\n${waveEnd()}`.replace(/`B=[^`]*full\.yml[^`]*`/g, "`команда`");
const lines = (s) => s.split("\n").filter(Boolean);
const sentences = (s) => lines(s).flatMap((l) => l.split(/(?<=[.!?])\s+(?=[«*`A-ZА-ЯЁ])/));
const some = (list, res, why) => assert.ok(list.some((x) => res.every((r) => r.test(x))), `${why}: ${res.join(" + ")}`);
const bullet = (start) => {
  const l = lines(RC()).find((x) => x.startsWith(start));
  assert.ok(l, `run-checks.md: нет пункта «${start}»`);
  return l;
};

// ───────────── команда запуска full.yml (run-checks.md) ─────────────

const launchCommand = () => {
  const code = RC().split("`").filter((_, i) => i % 2).find((c) => c.includes("actions/workflows/full.yml") && c.includes("/dispatches"));
  assert.ok(code, "run-checks.md: нет команды запуска full.yml в обратных кавычках");
  return code;
};

/** Исполняет команду из текста: gh и sleep — заглушки; отдаёт, что ушло в кнопку, и вывод. */
function launch({ db, mut, e2e }) {
  let code = launchCommand();
  assert.match(code, /\bMUT=[^;]*;/, "нет отдельной переменной мутаций MUT в начале команды");
  for (const [re, v] of [[/\bB=[^;]*;/, "B=wave/7;"], [/\bE=('[^']*'|[^;]*);/, `E='${e2e}';`], [/\bDB=[^;]*;/, `DB=${db};`], [/\bMUT=[^;]*;/, `MUT=${mut};`]]) {
    assert.match(code, re, `в команде нет ${re}`);
    code = code.replace(re, () => v);
  }
  const d = mkdtempSync(join(tmpdir(), "t2080-l-"));
  try {
    const stub = (name, body) => { writeFileSync(join(d, name), body); chmodSync(join(d, name), 0o755); };
    stub("sleep", "#!/bin/bash\nexit 0\n");
    stub("gh", `#!/usr/bin/env node
const fs = require("fs"), cp = require("child_process");
const a = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(join(d, "log"))}, JSON.stringify(a) + "\\n");
if (a.includes("POST")) process.exit(0);
const jq = a[a.indexOf("--jq") + 1], path = a.find((x) => x.startsWith("repos/"));
const body = /\\/actions\\/runs\\/101$/.test(path) ? { head_sha: "abc123" }
  : { workflow_runs: path.includes("branch=") ? [{ id: 101 }, { id: 100 }] : [{ id: 100 }] };
process.stdout.write(cp.execFileSync("jq", ["-r", "-c", jq], { input: JSON.stringify(body) }));
`);
    const r = spawnSync("bash", ["-c", code], { cwd: d, encoding: "utf8", timeout: 30000, env: { ...process.env, PATH: `${d}:${process.env.PATH}` } });
    assert.equal(r.status, 0, `команда запуска упала: ${r.stderr}`);
    const posts = lines(readFileSync(join(d, "log"), "utf8")).map((l) => JSON.parse(l)).filter((a) => a.includes("POST"));
    assert.equal(posts.length, 1, "кнопка нажата не один раз");
    const fields = Object.fromEntries(posts[0].flatMap((x, i) => (posts[0][i - 1] === "-f" ? [[x.slice(0, x.indexOf("=")), x.slice(x.indexOf("=") + 1)]] : [])));
    return { fields, out: r.stdout.trim().split("\n") };
  } finally { rmSync(d, { recursive: true, force: true }); }
}

// ───────────── AC-1 … AC-4, AC-6, AC-7: тексты и запуск ─────────────

test("T-2080 AC-1: первый запуск конца волны — база и все экраны без мутаций, в итоге — «мутации впереди»", () => {
  const first = sentences(endRules()).filter((s) => /mutations=false|MUT=false/.test(s));
  assert.ok(first.length, "не сказано, что первый запуск конца этапа идёт с mutations=false");
  some(first, [/баз/i, /экран/i], "в первом запуске — база и экраны");
  for (const s of first) assert.doesNotMatch(s, /баз[а-яё]*,?\s+(и\s+)?мутаци|мутаци[а-яё]*\s+(и\s+)?(все\s+)?экран/i, "мутации вернулись в первый запуск");
  some(lines(endRules()).filter((l) => /mutations=false|MUT=false/.test(l)), [/конц[еау] (этапа|волны)|конец (этапа|волны)|перв|сначала|Полный прогон/i], "mutations=false — про конец волны");
  some(lines(endRules()), [/мутации впереди/i, /баз/i, /экран/i], "итог называет прогнанные части");
  assert.match(checkpoints(), /красные куски и задетые починкой/);
  assert.match(bullet("- **Итог**"), /«Дедал: полный прогон <…> зелёный/, "начало записи читает Studio — не менять");
});

test("T-2080 AC-1: команда запуска первым запуском шлёт db=true, mutations=false и все экраны", () => {
  const { fields, out } = launch({ db: "true", mut: "false", e2e: "все" });
  assert.deepEqual(fields, { ref: "wave/7", "inputs[db]": "true", "inputs[mutations]": "false", "inputs[e2e]": "все" });
  assert.deepEqual(out, ["101", "abc123"]);
});

test("T-2080 AC-2: мутации запускаются отдельно — та же команда с DB=false, MUT=true и без экранов", () => {
  const { fields } = launch({ db: "false", mut: "true", e2e: "" });
  assert.deepEqual(fields, { ref: "wave/7", "inputs[db]": "false", "inputs[mutations]": "true", "inputs[e2e]": "" });
});

test("T-2080 AC-2: мутации — последними: после тестировщика, сверки и main, до приёмки и PR волны", () => {
  some(sentences(endRules()), [/мутаци/i, /последн/i, /отдельн/i], "мутации последними и отдельным запуском");
  some(lines(endRules()), [/мутаци/i, /тестировщик/i, /сверк/i, /main/, /подтяг|подтян/i], "после каких починок и подтягивания");
  some(lines(endRules()), [/мутаци/i, /приёмк/i, /PR/], "раньше просьбы о приёмке и PR волны");
});

test("T-2080 AC-2: упала среда — перезапуск упавших задач; починка — мутации целиком и задетые база и экраны", () => {
  some(sentences(endRules()), [/сред/i, /перезапус|rerun/i, /упавш/i, /(т|эт)(от|ого|ом) же|(того|этого|том|этом) запуск/i], "упала среда");
  some(lines(endRules()), [/починк/i, /мутаци/i, /целиком|заново|нов[а-яё]+ запуск/i, /баз/i, /экран/i, /задет|задел/i], "была починка");
});

test("T-2080 AC-2: сверка и приёмка — две просьбы, приёмка — после зелёных мутаций", () => {
  const asks = waveEnd().match(/«Астерион, сверь волну[^»]*»/g) ?? [];
  assert.ok(asks.length, "wave.md: нет просьбы о сверке волны");
  for (const q of asks) {
    assert.match(q, /3-after-merge\.md/);
    assert.doesNotMatch(q, /приёмк|4-acceptance/i, "приёмка не просится одной просьбой со сверкой: между ними мутации");
  }
  assert.match(waveEnd(), /4-acceptance\.md/, "просьба о приёмке блока остаётся");
  some(sentences(waveEnd()), [/после/i, /мутаци/i, /приёмк/i], "приёмку просят после мутаций");
});

test("T-2080 AC-3: PR волны в main — только с зелёными мутациями на голове; новый коммит — мутации снова", () => {
  some(sentences(endRules()), [/мутаци/i, /PR/, /голов/i, /не открыва|без |только/i], "PR волны не открывается без мутаций на голове");
  some(sentences(endRules()), [/мутаци/i, /нов[а-яё]+ коммит|коммит новее/i, /снова|заново|ещё раз|повтор|нов/i], "новый коммит — мутации снова");
  for (const part of [/\*\*Полный прогон\*\*/, /\*\*Тестировщик\*\*/, /\*\*Сверка\*\*/, /CI по PR волны зелёный/]) assert.match(waveEnd(), part, "состав проверок до main прежний");
});

const point0 = () => {
  const s = read("asterion/4-acceptance.md"), i = s.indexOf("\n0. "), j = s.indexOf("\n1. ");
  assert.ok(i >= 0 && j > i, "4-acceptance.md: нет пункта 0");
  return s.slice(i, j);
};

test("T-2080 AC-4: приёмка принимает зелёные части из разных запусков, не хватает части — запускается только она", () => {
  const p = point0();
  assert.match(p, /(разн|раздельн|отдельн|нескольк)[а-яё]+\s+(зел[её]н[а-яё]+\s+)?(запуск|прогон)/i, "не сказано про разные запуски");
  assert.doesNotMatch(p, /отметке \**прогона со всеми частями/, "осталось требование одного прогона со всеми частями");
  assert.doesNotMatch(p, /запусти кнопкой со всеми частями/, "не хватает части — а запускается всё");
  some(sentences(p), [/не хватает|недостающ|нет [а-яё]+ части/i, /только/i], "запускается только недостающая часть");
  assert.match(p, /волн/i, "приёмка волны не названа");
});

test("T-2080 AC-4: без зелёных мутаций на коммите приёмки не принимают; база и экраны — и с прежнего коммита волны после повтора", () => {
  const parts = sentences(point0()).flatMap((s) => s.split(/;\s+/));
  some(parts.filter((x) => !/прежн/i.test(x)), [/мутаци/i, /коммите приёмки|на нём|на этом коммите/i, /зел[её]н/i], "мутации — зелёные на коммите приёмки");
  for (const x of parts.filter((x) => /прежн/i.test(x) && /мутаци/i.test(x)))
    assert.match(x, /не засчит|не годя|не принима|не в счёт/i, `мутации с прежнего коммита не засчитываются: ${x}`);
  some(sentences(point0()), [/баз/i, /экран/i, /прежн[а-яё]+ коммит/i, /красн/i, /задет|задел/i, /починк/i, /подтян|подтяг/i, /повтор/i, /зел[её]н/i],
    "прежний коммит — только с зелёным повтором красного и задетого починкой или подтянутым main");
});

test("T-2080 AC-6: прогон Орды не заменяет экраны и CI на PR волны в main", () => {
  some(sentences(ORDA()), [/экран/i, /не замен|не отменя|не засчит|всегда|всё равно|в любом случае|как и раньше|как прежде|как сейчас|по-прежнему|оста[её]тся/i], "экраны идут как раньше");
  assert.match(ORDA(), /\*\*Все экраны\*\* у себя/);
  assert.match(ORDA(), /`pnpm test:e2e` без списка файлов/);
  assert.match(waveEnd(), /CI по PR волны зелёный/);
});

test("T-2080 AC-7: перед волной — база и мутации вместе (MUT равна DB), починка по красному прежняя", () => {
  some(sentences(endRules()), [/MUT/, /перед волной/i, /DB/], "перед волной MUT равна DB");
  const red = bullet("- **после красного**");
  assert.match(red, /перед волной[^;]*баз[^;]*мутаци[^;]*supabase\//i, "прежнее правило повтора — про прогон перед волной");
  some(red.split(";"), [/конц[еау] (этапа|волны)|конец (этапа|волны)/i, /мутаци/i], "мутации конца этапа — по своему правилу");
  assert.match(red, /красные куски и задетые починкой/);
  assert.match(bullet("- **перед волной**"), /один по `main`, до первой задачи волны/);
  assert.match(bullet("- **Итог**"), /затем повтор красных и задетых починкой кусков/);
  assert.match(ORDA(), /Перед следующей волной \(`next-wave\.md` п\.5\) хватает части 1/);
});

// ───────────── AC-5: команда поиска прогона Орды (refs/orda-full.md) ─────────────

const H = "fe059f73defe687c667ad2fe1626191fa6bd5654", OTHER = "1392e33c73bb6898e39936a5a1ae31f4ea765f64";
const BOT = "github-actions[bot]";

/** Задачи запуска ci.yml Орды: база — в имени шага, «База: pgTAP и типы» — итог проверки базы. */
function jobs({ base = "main", database = "success", parts = 3 } = {}) {
  const job = (name, conclusion, steps = []) => ({ name, status: "completed", conclusion, steps: ["Set up job", ...steps].map((n) => ({ name: n, conclusion })) });
  return [
    job("Что изменилось", "success", ["Коммит слияния, как у PR"]),
    job("Линт, типы, юнит-тесты, сторож данных", "success", [`База слияния: ${base}`, "Run actions/checkout@v4"]),
    ...Array.from({ length: parts }, (_, i) => job(`Проверка базы: часть mutate-${i + 1}`, database === "skipped" ? "skipped" : "success", ["Проверка базы"])),
    ...(database ? [job("База: pgTAP и типы", database, ["Все части проверки базы успешны"])] : []),
    job("Разбудить автослияние", "skipped"),
  ];
}

const run = (id, { at = "2026-12-29T09:00:00Z", status = "completed", conclusion = "success", sha = H, by = "golem-tdtl", ...rest } = {}) =>
  ({ run: { id, status, conclusion: status === "completed" ? conclusion : null, head_sha: sha, head_branch: "wave/7", event: "workflow_dispatch", created_at: at, actor: { login: by }, triggering_actor: { login: by } }, jobs: jobs(rest) });
const at = (h) => `2026-12-29T${String(h).padStart(2, "0")}:00:00Z`;

const searchBlock = () => {
  const own = [...ORDA().matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1]).filter((b) => b.startsWith("B=wave/<N>;"));
  assert.equal(own.length, 1, "refs/orda-full.md: команда поиска — блок ```bash, первая строка начинается с `B=wave/<N>;`");
  return own[0].replace("B=wave/<N>;", "B=wave/7;");
};

/**
 * Исполняет команду из текста с заглушкой gh. Заглушка отвечает как GitHub: страница — 30 записей, если не просят больше;
 * head_sha и event в запросе запусков отбирают (ignoreFilter — ответ с чужими запусками); при отказе тело ошибки идёт в stdout.
 */
function search(runs, { fail = "", ignoreFilter = false } = {}) {
  const code = searchBlock();
  const d = mkdtempSync(join(tmpdir(), "t2080-s-"));
  try {
    writeFileSync(join(d, "data.json"), JSON.stringify({ head: H, runs, fail, ignoreFilter }));
    writeFileSync(join(d, "gh"), `#!/usr/bin/env node
const fs = require("fs"), cp = require("child_process");
const { head, runs, fail, ignoreFilter } = JSON.parse(fs.readFileSync(${JSON.stringify(join(d, "data.json"))}, "utf8"));
const a = process.argv.slice(2), rest = [];
const bad = (why) => { fs.appendFileSync(${JSON.stringify(join(d, "bad"))}, why + ": " + a.join(" ") + "\\n"); process.exit(1); };
const refuse = () => { process.stdout.write('{"message":"Server Error","status":"502"}\\n'); process.stderr.write("gh: Server Error (HTTP 502)\\n"); process.exit(1); };
let jq;
for (let i = 0; i < a.length; i++) {
  if (a[i] === "--jq" || a[i] === "-q") jq = a[++i];
  else if (a[i].startsWith("-")) bad("лишний ключ");
  else rest.push(a[i]);
}
if (rest.length !== 2 || rest[0] !== "api" || !jq) bad("не вида gh api <путь> --jq");
const url = new URL(rest[1].replace(/^\\/?/, "https://x/"));
const R = "/repos/TDTL-projects/tradelab-orda/";
if (!url.pathname.startsWith(R)) bad("другой репозиторий");
const p = url.pathname.slice(R.length), size = Math.min(Number(url.searchParams.get("per_page") || 30), 100);
fs.appendFileSync(${JSON.stringify(join(d, "log"))}, rest[1] + "\\n");
let body, m;
if (p === "branches/wave/7") {
  if (fail === "branches") refuse();
  body = { name: "wave/7", commit: { sha: head } };
} else if (p === "actions/workflows/ci.yml/runs") {
  if (fail === "runs") refuse();
  const q = (k) => url.searchParams.get(k);
  const list = runs.map((r) => r.run).filter((r) => ignoreFilter || ((!q("head_sha") || r.head_sha === q("head_sha")) && (!q("event") || r.event === q("event"))));
  body = { total_count: list.length, workflow_runs: list.slice(0, size) };
} else if ((m = p.match(/^actions\\/runs\\/(\\d+)\\/jobs$/))) {
  if (fail === "jobs" || fail === "jobs:" + m[1]) refuse();
  const found = runs.find((r) => String(r.run.id) === m[1]);
  if (!found) refuse();
  body = { total_count: found.jobs.length, jobs: found.jobs.slice(0, size) };
} else bad("неизвестный путь");
const out = cp.spawnSync("jq", ["-r", "-c", jq], { input: JSON.stringify(body), encoding: "utf8" });
process.stdout.write(out.stdout); process.stderr.write(out.stderr); process.exit(out.status);
`);
    chmodSync(join(d, "gh"), 0o755);
    const r = spawnSync("bash", ["-c", code], { cwd: d, encoding: "utf8", timeout: 30000, env: { ...process.env, PATH: `${d}:${process.env.PATH}` } });
    const file = (n) => (existsSync(join(d, n)) ? readFileSync(join(d, n), "utf8") : "");
    assert.equal(file("bad"), "", "команда зовёт gh не по договору");
    return { last: r.stdout.trim().split("\n").at(-1), calls: lines(file("log")), stderr: r.stderr };
  } finally { rmSync(d, { recursive: true, force: true }); }
}

const is = (runs, want, why, opts) => {
  const r = search(runs, opts);
  assert.equal(r.last, want, `${why}${r.stderr ? ` (stderr: ${r.stderr.slice(0, 300)})` : ""}`);
};
const NO = "не засчитан";

test("T-2080 AC-5: зелёный полный прогон на голове волны засчитан; ночной — со словом «ночной»", () => {
  is([run(11)], `засчитан 11 ${H}`, "зелёный полный");
  is([run(12, { by: BOT })], `засчитан ночной 12 ${H}`, "зелёный ночной");
  is([run(13, { by: BOT, at: at(19) }), run(11, { at: at(9) })], `засчитан ночной 13 ${H}`, "называется последний — ночной");
  is([run(14, { at: at(21) }), run(13, { by: BOT, at: at(19) })], `засчитан 14 ${H}`, "называется последний — кнопкой");
});

test("T-2080 AC-5: запрос — голова волны и запуски кнопкой по этой голове", () => {
  const { calls } = search([run(11)]);
  assert.ok(calls.some((c) => /branches\/wave\/7$/.test(c)), "голова читается из ветки волны");
  const runs = calls.filter((c) => c.includes("actions/workflows/ci.yml/runs"));
  assert.ok(runs.length, "запуски ci.yml не читаются");
  for (const c of runs) {
    assert.match(c, new RegExp(`[?&]head_sha=${H}(&|$)`), "запуски не отобраны по голове волны");
    assert.match(c, /[?&]event=workflow_dispatch(&|$)/, "в отбор попадут прогоны PR");
  }
});

test("T-2080 AC-5: после зелёного был красный или неполный — не засчитан", () => {
  const green = run(11, { at: at(9) });
  for (const conclusion of ["failure", "timed_out"]) is([run(12, { at: at(19), conclusion, by: BOT }), green], NO, `новее — ${conclusion}`);
  is([run(12, { at: at(19), database: "skipped" }), green], NO, "последний прогон без базы — прежний полный не берётся");
  is([run(11, { database: "skipped" })], NO, "«База: pgTAP и типы» пропущена");
  is([run(11, { database: null })], NO, "задачи «База: pgTAP и типы» нет");
});

test("T-2080 AC-5: отменённый и незаконченный прогон новее зелёного пропускаются", () => {
  const green = run(11, { at: at(9) });
  is([run(12, { at: at(19), conclusion: "cancelled" }), green], `засчитан 11 ${H}`, "новее — отменён");
  for (const status of ["in_progress", "queued"]) is([run(12, { at: at(19), status, by: BOT }), green], `засчитан 11 ${H}`, `новее — ${status}`);
  is([run(12, { status: "in_progress" })], NO, "есть только идущий");
  is([run(12, { conclusion: "cancelled" })], NO, "есть только отменённый");
});

test("T-2080 AC-5: считаются только прогоны с базой main", () => {
  is([run(12, { at: at(19), base: "wave/6", conclusion: "failure" }), run(11, { at: at(9) })], `засчитан 11 ${H}`, "красный с базой другой волны не мешает");
  is([run(12, { at: at(19), base: "wave/6" }), run(11, { at: at(9), conclusion: "failure" })], NO, "зелёный с базой другой волны не перекрывает красный с main");
  is([run(11, { base: "wave/6" })], NO, "база — только другая волна");
});

test("T-2080 AC-5: запусков нет или они с другого коммита — не засчитан", () => {
  is([], NO, "запусков нет");
  is([run(11, { sha: OTHER })], NO, "запуск другого коммита");
  is([run(11, { sha: OTHER })], NO, "в ответе запуск другого коммита", { ignoreFilter: true });
});

test("T-2080 AC-5: «последний» — по created_at, затем по id, а не по порядку ответа", () => {
  is([run(11, { at: at(9) }), run(12, { at: at(19), conclusion: "failure" })], NO, "красный новее стоит в ответе вторым");
  is([run(21, { at: at(9), conclusion: "failure" }), run(12, { at: at(19) })], `засчитан 12 ${H}`, "время главнее номера");
  is([run(11), run(12, { conclusion: "failure" })], NO, "одно время — новее больший id");
  is([run(11, { conclusion: "failure" }), run(12)], `засчитан 12 ${H}`, "одно время — новее больший id, он зелёный");
});

test("T-2080 AC-5: задач в запуске больше тридцати — «База: pgTAP и типы» не теряется", () => {
  is([run(11, { parts: 40 })], `засчитан 11 ${H}`, "задача базы — за первой страницей");
});

test("T-2080 AC-5: gh отказал на любом шаге — не засчитан", () => {
  const two = [run(12, { at: at(19), conclusion: "failure" }), run(11, { at: at(9) })];
  is([run(11)], NO, "голова ветки не прочитана", { fail: "branches" });
  is([run(11)], NO, "запуски не прочитаны", { fail: "runs" });
  is([run(11)], NO, "задачи не прочитаны", { fail: "jobs" });
  is(two, NO, "задачи последнего прогона не прочитаны — прежний зелёный не берётся", { fail: "jobs:12" });
});

test("T-2080 AC-5: засчитанный прогон вместо части 1, в записи — ссылка и «ночной»; только в конце волны", () => {
  some(sentences(ORDA()), [/засчит/i, /част[ьи] 1/i, /не запуска|не идёт|не нуж|не гоня|не жм|пропуск/i], "засчитан — часть 1 не запускается");
  some(sentences(ORDA()), [/ссылк/i, /ночн/i], "в записи ссылка на прогон и слово «ночной»");
  assert.match(ORDA(), /конц[еау] волны|конец волны/i, "правило — про конец волны");
});
