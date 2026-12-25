// node --test plugins/tdtl-team/skills/dedal-architect/scripts/test_t1610_release_plan.mjs
// T-1610: release-plan.mjs - каждый код отказа, граф, участки, PR, сравнение заказов, решения SP-50.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { areaNorm, blocked, check, checkDecisions, countPrs, cross, diffOrders, findCycle, parseDecision, readDecisions, readOrder, report, schedule } from "./release-plan.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const file = (f) => join(here, "fixtures", f);
const json = (f) => JSON.parse(readFileSync(file(f), "utf8"));
const plan = () => json("demo-plan.json");
const raw = () => json("demo-order.json");
const item = (p, k) => p.items.find((i) => i.key === k);
/** Коды отказа плана после правки. */
const codes = (edit, orderEdit = () => {}) => {
  const p = plan(), o = raw();
  edit(p); orderEdit(o);
  return check(p, { order: readOrder(o) }).errors.map((e) => e.code);
};
const only = (code, edit, orderEdit) => assert.deepEqual([...new Set(codes(edit, orderEdit))], [code]);
const run = (...a) => { const r = spawnSync(process.execPath, [join(here, "release-plan.mjs"), ...a], { encoding: "utf8" }); return { code: r.status, out: r.stdout, err: r.stderr }; };
const folder = (files) => {
  const d = mkdtempSync(join(tmpdir(), "t1610-"));
  mkdirSync(join(d, "decisions"));
  for (const [n, t] of Object.entries(files)) writeFileSync(join(d, "decisions", n), t);
  return d;
};
const ta = (id, version, status = "предложено", replaces = "null", text = "Решение.") =>
  `---\nid: ${id}\n${version === null ? "" : `version: ${version}\n`}status: ${status}        # предложено | действует | заменено\ntitle: Проба\nproducts: [nexus, orda]\nreplaces: ${replaces}\n---\n${text}\n`;

test("пример из договора годен целиком", () => assert.deepEqual(codes(() => {}), []));

test("plan_shape: форма", () => {
  only("plan_shape", (p) => { p.items = []; });
  only("plan_shape", (p) => { p.items[0].kind = "идея"; });
  only("plan_shape", (p) => { delete p.items[0].goal; });
  only("plan_shape", (p) => { delete p.items[1].needs[0].why; });
  only("plan_shape", (p) => { p.items[1].uses[0].mode = "потом"; });
  only("plan_shape", (p) => { p.items[0].changes = ["схема"]; });
  only("plan_shape", (p) => { p.items[0].days = 0; });
  only("plan_shape", (p) => { p.items[0].provides = ["kp.version"]; });
  only("plan_shape", (p) => { p.items[0].area = "src/"; });
  only("plan_shape", (p) => { p.items.push(null); });
  only("plan_shape", (p) => { p.items[1].area = ["src/app/(app)/kp/"]; });
  only("plan_shape", (p) => { p.items[0].title = "Волна 1"; });
  only("plan_shape", (p) => { p.items[0].key = "K 0"; });
  only("plan_shape", (p) => { delete p.impact[0].why; });
  assert.equal(check([]).errors[0].code, "plan_shape");
});

test("plan_order: не та версия, не тот заказ, не тот выпуск", () => {
  only("plan_order", (p) => { p.order.version = 1; });
  only("plan_order", (p) => { p.order.id = "AO-0002"; });
  only("plan_order", (p) => { p.release = "0.3"; });
  only("plan_order", () => {}, (o) => { o.body.release.processes[1].scenarios.push(o.body.release.processes[0].scenarios[0]); });
});

test("plan_uncovered: сценарий без пункта, исключения и блокера", () => {
  only("plan_uncovered", (p) => { p.coverage = p.coverage.filter((c) => c.scenario !== "S3"); });
  only("plan_uncovered", () => {}, (o) => { o.body.release.processes[0].scenarios.push({ id: "S7", kind: "отказ", expected: "нет", result: "не проверен" }); });
});

test("plan_scenario: сценария нет в заказе", () => {
  only("plan_scenario", (p) => { item(p, "K1").scenarios.push("S99"); });
  only("plan_scenario", (p) => { p.coverage.push({ scenario: "S98", by: "исключение", ref: "D-0001", why: "нет" }); });
});

test("plan_key: повтор ключа, потерянная зависимость, PR и пункт интеграции", () => {
  only("plan_key", (p) => { p.items.push({ ...item(p, "K2") }); });
  only("plan_key", (p) => { item(p, "K9").needs.push({ key: "K77", why: "потерян" }); });
  only("plan_key", (p) => { item(p, "K3").conflicts[0].key = "K77"; });
  only("plan_key", (p) => { item(p, "K2").pr = "PR-9"; });
  only("plan_key", (p) => { p.integration[0].item = "K77"; });
  only("plan_key", (p) => { p.prs[0].repo = "tl-pm-demo"; });
});

test("plan_cycle: круг назван целиком, в том числе на себя", () => {
  only("plan_cycle", (p) => { item(p, "K0").needs.push({ key: "K9", why: "круг" }); });
  only("plan_cycle", (p) => { item(p, "K0").needs.push({ key: "K0", why: "круг" }); });
  const c = findCycle([{ key: "A", needs: [{ key: "B" }] }, { key: "B", needs: [{ key: "C" }] }, { key: "C", needs: [{ key: "B" }] }]);
  assert.deepEqual(c, ["B", "C", "B"]);
  // ромб - не круг; длинная цепочка не роняет стек
  assert.equal(findCycle([{ key: "A" }, { key: "B", needs: [{ key: "A" }] }, { key: "C", needs: [{ key: "A" }] }, { key: "D", needs: [{ key: "B" }, { key: "C" }] }]), null);
  assert.equal(findCycle(Array.from({ length: 20000 }, (_, n) => ({ key: `N${n}`, needs: n + 1 < 20000 ? [{ key: `N${n + 1}` }] : [] }))), null);
});

test("plan_contract: нет поставщика, другая версия, готов без needs, имитация без интеграции", () => {
  only("plan_contract", (p) => { delete item(p, "K4").provides; });
  only("plan_contract", (p) => { item(p, "K0").provides = ["kp.version@2"]; });
  only("plan_contract", (p) => { item(p, "K1").needs = item(p, "K1").needs.filter((n) => n.key !== "K4"); });
  only("plan_contract", (p) => { p.integration = p.integration.filter((x) => x.contract !== "kp.confirmed@1"); });
  const p = plan();
  item(p, "K0").provides = ["kp.version@2"];
  assert.match(check(p).errors[0].text, /нужен kp\.version@1, а в плане kp\.version@2/);
});

test("имитация: проверка интеграции, которая никого не ждёт, - к сведению", () => {
  const p = plan();
  item(p, "K9").needs = item(p, "K9").needs.filter((n) => n.key !== "K3");
  const r = check(p, { order: readOrder(raw()) });
  assert.deepEqual(r.errors, []);
  assert.ok(r.warnings.some((w) => w.where === "K9" && /не ждёт K3/.test(w.text)));
});

test("plan_ref: нет доказательства, решения или вопроса", () => {
  only("plan_ref", (p) => { delete item(p, "K4").ref; });
  only("plan_ref", (p) => { item(p, "K4").ref = "сделано"; });
  only("plan_ref", (p) => { Object.assign(item(p, "K4"), { kind: "в работе", ref: "идёт" }); });
  only("plan_ref", (p) => { item(p, "K1").decisions = ["ТА-009@1"]; });
  only("plan_ref", (p) => { delete p.coverage[1].ref; });
  only("plan_ref", (p) => { p.coverage[0].ref = "Q9"; });
  only("plan_ref", () => {}, (o) => { o.body.release.open_questions[0].blocks = ["S1"]; });
  for (const ref of ["PR #12", "tradelab-app#12", "https://github.com/x/y/pull/12"]) assert.deepEqual(codes((p) => { item(p, "K4").ref = ref; }), []);
});

test("plan_task: номер не тот или одна задача в двух пунктах", () => {
  only("plan_task", (p) => { item(p, "K1").task_id = "задача 5"; });
  only("plan_task", (p) => { item(p, "K1").task_id = "T-9001"; item(p, "K2").task_id = "T-9001"; });
});

test("версии решений плана сверяются с папкой SP-50", () => {
  const by = (...d) => check(plan(), { decisions: d.map(([v, s]) => parseDecision(ta("ТА-001", v, s), "ТА-001.md")) });
  assert.deepEqual(by([1, "действует"]).errors, []);
  assert.match(by([1, "предложено"]).warnings.map((w) => w.text).join(), /не утверждено/);
  assert.match(by([2, "действует"]).errors[0].text, /действующая версия - 2/);
  assert.match(by([1, "заменено"]).errors[0].text, /заменено/);
  assert.equal(check(plan(), { decisions: [] }).errors[0].code, "plan_ref");
});

test("открытый вопрос: пункт со сценарием под вопросом виден как стоящий", () => {
  const p = plan();
  item(p, "K1").scenarios.push("S3");
  assert.deepEqual([...blocked(p, readOrder(raw()))], [["K1", ["Q1"]]]);
  assert.match(report(p, { order: readOrder(raw()) }).text, /K1 стоит до ответа на Q1/);
});

test("участки: те же правила, что op_area_norm и op_area_cross", () => {
  const i = (repo, ...area) => ({ repo, area });
  assert.deepEqual(areaNorm("tradelab-app", ["`./supabase/migrations/0200_x.sql`", "supabase/migrations/0201_y.sql", " src/a.ts "]), ["src/a.ts", "supabase/migrations/"]);
  assert.equal(cross(i("tradelab-app", "supabase/migrations/1.sql"), i("tradelab-app", "supabase/migrations/2.sql")), "supabase/migrations/");
  assert.equal(cross(i("docssystem", "supabase/migrations/1.sql"), i("docssystem", "supabase/migrations/2.sql")), null);
  const db = (n) => i("tl-pm-demo", `db/t${n}`, `supabase/tests/t${n}_checks.sql`);
  assert.equal(cross(db(1), db(2)), null, "разные объекты и свои файлы проверок трекера идут рядом (T-1614)");
  assert.equal(cross(i("tl-pm-demo", "supabase/tests/a.sql"), i("tl-pm-demo", "supabase/tests/a.sql")), "supabase/tests/a.sql");
  assert.equal(cross(i("a", "src/lib/"), i("a", "src/lib/kp/x.ts")), "src/lib/");
  assert.equal(cross(i("a", "src/lib"), i("a", "src/library/")), "src/lib", "сравнение по началу строки, как в базе");
  assert.equal(cross(i("a", "src/x.ts"), i("b", "src/x.ts")), null, "разные репозитории не пересекаются");
  assert.equal(cross(i("a"), i("a", "src/x.ts")), "весь репозиторий", "неназванный участок - весь репозиторий");
});

test("критический путь и ширина", () => {
  const s = schedule(plan());
  assert.deepEqual(s.critical, ["K0", "K1", "K9"]);
  assert.equal(s.days, 3);
  assert.equal(s.byNeeds.max, 3);
  assert.deepEqual(s.byNeeds.steps[0], { from: 0, to: 0.5, keys: ["K0", "K2", "K3"] });
  assert.equal(s.byArea.max, 2);
  assert.deepEqual(s.waits, [{ key: "K3", by: "K2", from: 0, until: 1, why: "общий список событий" }]);
  assert.equal(s.needsWait.find((w) => w.key === "K1").by, "K0");
});

test("ширина: 15 независимых идут вместе; одна миграция на всех - по одной; один PR - по одной", () => {
  const many = (f) => ({ items: Array.from({ length: 15 }, (_, n) => ({ key: `N${n}`, kind: "задача", repo: "tradelab-app", days: 1, needs: [], ...f(n) })) });
  assert.equal(schedule(many((n) => ({ area: [`src/z${String(n).padStart(2, "0")}/`] }))).byArea.max, 15);
  const base = schedule(many((n) => ({ area: [`supabase/migrations/${n}.sql`] })));
  assert.deepEqual([base.byNeeds.max, base.byArea.max, base.byArea.days], [15, 1, 15]);
  assert.equal(schedule(many((n) => ({ area: [`src/z${String(n).padStart(2, "0")}/`], pr: "PR-1" }))).byArea.max, 1);
});

test("без оценки - 1 день и строка об этом; уже идущее держит участок первым", () => {
  const p = plan();
  delete item(p, "K2").days;
  assert.deepEqual(schedule(p).assumed, ["K2"]);
  assert.match(report(p).text, /Без оценки, взят 1 день: K2/);
  const s = schedule({ items: [
    { key: "A", kind: "задача", repo: "r", area: ["src/"], days: 5 },
    { key: "B", kind: "в работе", repo: "r", area: ["src/x.ts"], days: 1 }] });
  assert.equal(s.waits[0].key, "A");
});

test("счёт PR: внутренние и итоговые отдельно, лишний без причины назван", () => {
  const c = countPrs(plan());
  assert.deepEqual([c.inner, c.final, c.remarks], [3, 1, []]);
  const p = plan();
  delete p.prs[1].why_separate;
  p.prs = p.prs.filter((x) => x.id !== "PR-4");
  delete item(p, "K0").pr;
  const r = countPrs(p).remarks.join("\n");
  assert.match(r, /PR-2: ещё один PR/);
  assert.match(r, /итогового в main нет/);
  assert.match(r, /PR не назван: K0/);
});

test("diff: добавлено, изменено, убрано и задетые пункты плана", () => {
  const a = readOrder(raw()), n = raw();
  n.version = 3;
  const [p1, p2] = n.body.release.processes;
  p1.scenarios[1].expected = "старая версия отклонена, клиент видит новую";
  p2.scenarios.splice(1, 1);
  p1.scenarios.push({ id: "S7", kind: "отказ", expected: "просроченная не подтверждается", result: "не проверен" });
  n.body.goal = "Другая цель";
  const d = diffOrders(a, readOrder(n), plan());
  assert.deepEqual(d.scenarios, { added: ["S7"], removed: ["S6"], changed: [{ id: "S2", fields: ["expected"] }] });
  assert.deepEqual(d.fields, ["goal"]);
  assert.deepEqual(d.plan, { direct: ["K0", "K1"], after: ["K9"], reread: [], uncovered: ["S7"] });
  assert.equal(diffOrders(a, readOrder(raw())).equal, true);
  const v = raw();
  v.body.release.processes[1].version = 2;
  const only = diffOrders(a, readOrder(v), plan());
  assert.deepEqual([only.touched, only.plan.direct, only.plan.reread], [[], [], ["K2", "K9"]], "версия процесса без новых сценариев - перечитать, а не держать");
});

test("diff: что придержит Studio (поле touched release_diff)", () => {
  const touched = (edit) => { const n = raw(); edit(n.body.release); return diffOrders(readOrder(raw()), readOrder(n)).touched; };
  assert.deepEqual(touched((r) => { r.processes[0].scenarios[2].result = "пройден"; }), [], "итог стал лучше - держать нечего");
  assert.deepEqual(touched((r) => { r.processes[0].scenarios[0].result = "не пройден"; }), ["S1"]);
  assert.deepEqual(touched((r) => { r.processes[0].scenarios[0].evidence = "demo/run-8/report"; }), []);
  assert.deepEqual(touched((r) => { r.processes[1].roles.push("клиент"); }), ["S5", "S6"]);
  assert.deepEqual(touched((r) => { r.open_questions.push({ id: "Q2", text: "?", blocks: ["S5"] }); }), ["S5"]);
  assert.deepEqual(touched((r) => { r.data_limits = "другие"; }).length, 6);
});

test("diff: порядок ключей - не отличие, вложенное изменение - отличие", () => {
  const b = raw();
  b.body.release.processes[0].scenarios[0] = Object.fromEntries(Object.entries(b.body.release.processes[0].scenarios[0]).reverse());
  b.body.release.open_questions[0] = { blocks: ["S3"], text: "S3 ожидает проверки изоляции", id: "Q1" };
  assert.equal(diffOrders(readOrder(raw()), readOrder(b)).equal, true);
  b.body.release.open_questions[0].blocks = ["S2"];
  assert.deepEqual(diffOrders(readOrder(raw()), readOrder(b)).fields, ["release.open_questions"]);
});

test("decisions: годная папка, нет версии, замена", () => {
  const of = (files) => checkDecisions(Object.entries(files).map(([f, t]) => parseDecision(t, f)));
  const d = folder({ "ТА-001.md": ta("ТА-001", 1), "README.md": "вход" });
  const all = readDecisions(d);
  assert.deepEqual([all.length, all[0].version, all[0].status, all[0].products, all[0].replaces], [1, 1, "предложено", ["nexus", "orda"], null]);
  assert.deepEqual(checkDecisions(all), []);
  rmSync(d, { recursive: true });
  assert.equal(of({ "a.md": ta("ТА-001", null) })[0].code, "dec_version");
  assert.equal(of({ "a.md": "просто текст" })[0].code, "dec_shape");
  assert.equal(of({ "a.md": ta("ТА-001", 1, "принято") })[0].code, "dec_shape");
  assert.deepEqual(of({ "a.md": ta("ТА-001", 1, "заменено"), "b.md": ta("ТА-002", 1, "действует", "ТА-001@1") }), []);
  assert.equal(of({ "a.md": ta("ТА-001", 1, "действует"), "b.md": ta("ТА-002", 1, "действует", "ТА-001") })[0].code, "dec_replaced");
  assert.equal(of({ "a.md": ta("ТА-001", 1, "заменено") })[0].code, "dec_replaced");
  assert.equal(of({ "b.md": ta("ТА-002", 1, "предложено", "ТА-009") })[0].code, "dec_replaced");
});

test("decisions: две параллельные правки одной версии", () => {
  const one = [parseDecision(ta("ТА-001", 2, "предложено", "null", "Одна правка."), "a.md")], two = [parseDecision(ta("ТА-001", 2, "предложено", "null", "Другая правка."), "a.md")];
  assert.match(checkDecisions([...one, ...two])[0].text, /две правки одной версии 2/);
  assert.equal(checkDecisions(one, two)[0].code, "dec_parallel");
  assert.deepEqual(checkDecisions(one, one), []);
  assert.deepEqual(checkDecisions(one, [parseDecision(ta("ТА-001", 1), "a.md")]), [], "новая версия поверх старой - не спор");
  const r = [["ТА-001", 1, "заменено", "null"], ["ТА-002", 1, "предложено", "ТА-001"], ["ТА-003", 1, "предложено", "ТА-001"]].map((x) => parseDecision(ta(...x), `${x[0]}.md`));
  assert.match(checkDecisions(r)[0].text, /сразу ТА-002 и ТА-003/);
});

test("командная строка: 0 годен, 1 замечания, 2 не прочитал", () => {
  const P = file("demo-plan.json"), O = file("demo-order.json"), d = folder({ "ТА-001.md": ta("ТА-001", 1) }), bad = join(d, "bad.json");
  assert.equal(run("check", P, "--order", O, "--decisions", d).code, 0);
  const alone = run("check", P);
  assert.equal(alone.code, 0);
  assert.match(alone.out, /покрытие сценариев не сверены/, "молча о непроверенном не говорим «годен»");
  const p = plan(); p.order.version = 7;
  writeFileSync(bad, JSON.stringify(p));
  assert.equal(run("check", bad, "--order", O).code, 1);
  assert.equal(run("report", bad, "--order", O).code, 1);
  assert.equal(run("report", P).code, 0);
  assert.equal(run("diff", O, O).code, 0);
  const o = raw(); o.body.goal = "Иначе";
  writeFileSync(bad, JSON.stringify(o));
  assert.equal(run("diff", O, bad, "--plan", P).code, 1);
  assert.equal(run("decisions", d).code, 0);
  writeFileSync(bad, "{");
  for (const a of [["check", bad], ["check", join(d, "нет.json")], ["check"], ["check", P, "--order"], ["check", P, "--ordr", O], ["check", P, "--order", P], ["diff", O], ["decisions", join(d, "нет")], ["зачем"]]) assert.equal(run(...a).code, 2, a.join(" "));
  assert.match(run("decisions", join(d, "нет")).err, /не значит, что решений нет/);
  assert.equal(JSON.parse(run("report", P, "--json").out).days, 3);
  rmSync(d, { recursive: true });
});

// ---------- Ревью 25.12: то, что программа пропускала молча ----------
test("plan_ref: ссылка, которую программа не распознала, - замечание, а не «годен»", () => {
  const all = [parseDecision("---\nid: ТА-001\nversion: 1\nstatus: действует\n---\n", "ТА-001.md")];
  const go = (d) => { const p = plan(); p.decisions = [d]; for (const i of p.items) i.decisions = []; return check(p, { order: readOrder(raw()), decisions: all }); };
  for (const d of ["TA-001@9", "та-001@1", " ТА-001@1", "ТА-001"]) assert.deepEqual(go(d).errors.map((e) => e.code), ["plan_ref"], d);
  assert.deepEqual(go("ТА-001@1").errors, []);
  assert.match(go("D-0200").notes.join(), /D-0200.*: номера есть только в Studio/);
});
test("plan_ref: решение ТА в исключении сверяется с папкой, как и в decisions", () => {
  const all = [parseDecision("---\nid: ТА-001\nversion: 1\nstatus: действует\n---\n", "ТА-001.md")];
  const go = (ref) => { const p = plan(), o = raw(); const s = o.body.release.processes[0].scenarios[0].id; for (const i of p.items) { i.decisions = []; i.scenarios = (i.scenarios ?? []).filter((x) => x !== s); } p.decisions = []; p.coverage = [...(p.coverage ?? []), { scenario: s, by: "исключение", ref, why: "проба" }]; return check(p, { order: readOrder(o), decisions: all }).errors.map((e) => e.code); };
  assert.deepEqual(go("ТА-001@1"), []);
  assert.deepEqual(go("ТА-999@3"), ["plan_ref"]); assert.deepEqual(go("ТА-001@2"), ["plan_ref"]);
});
test("plan_shape: разделы и поля зерна в тексте, слишком длинные goal и why", () => {
  only("plan_shape", (p) => { p.items[0].goal = "цель\n## Готово, когда"; }); only("plan_shape", (p) => { p.items[0].goal = "Участок: src/"; });
  only("plan_shape", (p) => { p.items.find((i) => i.kind === "задача").goal = "я".repeat(4001); });
  only("plan_shape", (p) => { p.items.find((i) => i.needs?.length).needs[0].why = "я".repeat(501); });
});
test("plan_task: задача в ref идущего и в task_id другого пункта; plan_order: пример и настоящий релиз", () => {
  const p = plan(); const t = p.items.filter((i) => i.kind === "задача"); t[0].task_id = "T-0101"; p.items.push({ key: "KW", kind: "в работе", title: "Идёт", ref: "T-0101", scenarios: [] });
  assert.deepEqual(check(p, { order: readOrder(raw()) }).errors.map((e) => e.code), ["plan_task"]);
  only("plan_order", (q) => { q.is_example = !q.is_example; });
});
test("участки: владелец репозитория отбрасывается, слово без пути - не путь (op_scope 0150)", () => {
  const i = (repo, ...area) => ({ repo, area });
  assert.equal(cross(i("org/tradelab-app", "supabase/migrations/1.sql"), i("tradelab-app", "supabase/migrations/2.sql")), "supabase/migrations/");
  assert.equal(cross(i("tradelab-app", "src"), i("tradelab-app", "docs/a.md")), "весь репозиторий");
});
test("имитация: хватает одного проверяющего, который ждёт обе стороны", () => {
  const p = plan(); const x = p.integration[0]; const full = check(p, { order: readOrder(raw()) }).warnings.length;
  p.integration = [x, { contract: x.contract, item: p.items.find((i) => i.key !== x.item && !i.needs?.length).key }];
  assert.equal(check(p, { order: readOrder(raw()) }).warnings.length, full);
});
test("diff: разные заказы не сравниваются; decisions: статус - не правка, чужая версия новее и общая замена видны", () => {
  const a = raw(), b = raw(); b.id = "AO-7777"; assert.throws(() => diffOrders(readOrder(a), readOrder(b)), /разные заказы/);
  const d = (id, v, st, rep = "null", text = "") => parseDecision(`---\nid: ${id}\nversion: ${v}\nstatus: ${st}\nreplaces: ${rep}\n---\n${text}`, `${id}.md`);
  const code = (x, y) => checkDecisions(x, y).map((e) => e.code);
  assert.deepEqual(code([d("ТА-001", 1, "предложено")], [d("ТА-001", 1, "действует")]), []);
  assert.deepEqual(code([d("ТА-001", 1, "предложено", "null", "а")], [d("ТА-001", 1, "предложено", "null", "б")]), ["dec_parallel"]);
  assert.deepEqual(code([d("ТА-001", 2, "предложено")], [d("ТА-001", 3, "предложено")]), ["dec_parallel"]);
  const old = d("ТА-001", 1, "действует"); assert.deepEqual(code([old, d("ТА-011", 1, "предложено", "ТА-001@1")], [old, d("ТА-012", 1, "предложено", "ТА-001@1")]), ["dec_parallel"]);
});
test("decisions: docs/architecture без папки decisions - источник недоступен, а не «решения не найдены»", () => {
  const d = mkdtempSync(join(tmpdir(), "t1610-")); writeFileSync(join(d, "stack.md"), "# стек"); assert.throws(() => readDecisions(d), /недоступен/); rmSync(d, { recursive: true });
});

test("plan_ref: нераспознанный статус решения и два файла одного решения", () => {
  const dec = (st, f = "ТА-001.md", v = 1) => parseDecision(`---\nid: ТА-001\nversion: ${v}\nstatus: ${st}\n---\n`, f);
  const go = (...all) => { const p = plan(); p.decisions = ["ТА-001@1"]; for (const i of p.items) i.decisions = []; p.coverage = p.coverage.map((c) => (/^ТА-/.test(c.ref ?? "") ? { ...c, ref: "D-0001" } : c)); return check(p, { order: readOrder(raw()), decisions: all }).errors.map((e) => e.code); };
  assert.deepEqual(go(dec("действует")), []);
  for (const st of ["отклонено", "черновик", "Действует", ""]) assert.deepEqual(go(dec(st)), ["plan_ref"], st);
  assert.deepEqual(go(dec("действует"), dec("действует", "ТА-001b.md", 2)), ["plan_ref"]);
});
test("diff: только release - «не проверено», а не «отличий нет»; план по другой версии заказа - отказ", () => {
  const a = raw(), b = raw(); b.version = a.version + 1;
  const cut = (o) => ({ id: o.id, version: o.version, body: { release: o.body.release } });
  assert.equal(diffOrders(readOrder(a), readOrder(b)).notes.length, 0); assert.equal(diffOrders(readOrder(cut(a)), readOrder(cut(b))).notes.length, 1);
  b.body.scope = "другой объём"; assert.deepEqual(diffOrders(readOrder(a), readOrder(b), { ...plan(), order: { id: a.id, version: a.version } }).fields, ["scope"]);
  assert.throws(() => diffOrders(readOrder(a), readOrder(b), { ...plan(), order: { id: a.id, version: a.version + 5 } }), /сравнивай с версией плана/);
});
test("PR и пункт: владелец репозитория в имени не важен; is_example - да или нет", () => {
  const p = plan(), i = p.items.find((x) => x.pr); i.repo = `org/${i.repo}`; assert.deepEqual(check(p, { order: readOrder(raw()) }).errors, []);
  only("plan_shape", (q) => { q.is_example = "да"; });
});

test("командная строка: неполное сравнение - код 1, а не «отличий нет»", () => {
  const d = mkdtempSync(join(tmpdir(), "t1610-")), o = raw(), f = join(d, "o.json");
  writeFileSync(f, JSON.stringify({ id: o.id, version: o.version, body: { release: o.body.release } }));
  const r = run("diff", f, f); assert.equal(r.code, 1); assert.match(r.out, /не проверено/); rmSync(d, { recursive: true });
});
