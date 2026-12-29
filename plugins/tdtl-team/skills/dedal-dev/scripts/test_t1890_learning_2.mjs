// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1890_learning_2.mjs
// T-1890, блокеры ревьюера круга 1: счёт третьего случая выполним (вид в записях, закрытый сторож, номер, начало счёта,
// «(сторож: T-…)») и новые строки отчёта ревьюера не ломают его разбор в трекере и рамки gate.mjs frame.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { frames } from "../../take-task/scripts/gate.mjs";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const at = (p) => readFileSync(join(plugin, p), "utf8");
const d = (f) => at(`skills/dedal-dev/${f}`);
const reviewer = () => at("agents/reviewer.md");

/** Есть строка (абзац или пункт списка), в которой есть всё названное. */
function line(text, where, ...res) {
  const found = text.split("\n").find((l) => res.every((re) => re.test(l)));
  assert.ok(found, `${where}: нет строки, где есть всё из ${res.map(String).join(" и ")}`);
  return found;
}
function guardSection() {
  const t = d("fix-lesson.md");
  const i = t.indexOf("\n## Повтор — сторож"), j = t.indexOf("\n## ", i + 4);
  assert.ok(i >= 0, "fix-lesson.md: нет раздела «Повтор — сторож»");
  return t.slice(i, j < 0 ? undefined : j);
}
const WORDS = ["чужие-строки", "прямой-адрес", "чужая-компания", "путь-к-файлу", "порядок-блокировок", "версия-без-замка",
  "нет-предела", "обход-сторожа", "правка-без-замка", "потерян-ввод", "повод-вернулся", "пропущен-читатель", "прочее"];

// ---------- блокер 1: счёт третьего случая ----------
const RECORDS = ["skills/take-task/steps.md", "skills/dedal-dev/fast.md", "skills/dedal-dev/refs/short-checks.md"];

test("T-1890 AC-8: вид пишется в каждую запись «Ревьюер: блокеры — …», по которой идёт счёт", () => {
  for (const f of RECORDS) line(at(f), f, /«Ревьюер: блокеры — [^»]*вид:<слово>/);
});

test("T-1890 AC-8: строка «урок:» доделки несёт вид, поиск счёта ищет ту же метку, что пишут", () => {
  line(d("fix-lesson.md"), "fix-lesson.md, «Строка «урок:»", /«урок: <[^»]*\(вид:<слово>\)»/);
  const sec = guardSection();
  line(sec, "fix-lesson.md, «Повтор — сторож»", /`find_tasks`/, /«журнал»/, /«вид:<слово>»/, /`changed_since`/);
  assert.doesNotMatch(sec, /text «урок:» и text со словом вида/, "поиск по голому слову вида находит любую прозу");
});

test("T-1890 AC-8: сторожа ищут и среди закрытых, номер — следующий после самого большого, занятый ключ не берут", () => {
  const sec = guardSection();
  line(sec, "сторож", /`find_tasks`/, /«сторож:<вид>:»/, /`include_closed`/);
  line(sec, "сторож", /номер/i, /на единицу больше/i, /сам(ого|ый) больш/i, /отмен/i);
  line(sec, "сторож", /`request_key`/, /занят/i, /не созда/i);
});

test("T-1890 AC-8: новый счёт — только случаи после выпуска последнего сторожа и не старше 30 дней", () => {
  const sec = guardSection();
  line(sec, "сторож", /`changed_since`/, /позднее из/i, /30 дней/, /выпуск/i);
  line(sec, "сторож", /выпуск/i, /слит/i, /PR/);
});

test("T-1890 AC-8: прежнее правило «(сторож: T-…)» на месте — в открытую задачу комментарий, второй не заводят", () => {
  line(guardSection(), "сторож", /уже есть «\(сторож: T-…\)»/, /новую задачу не заводишь/, /комментари/i);
});

test("T-1890 AC-8: порядок выполним — сначала открытый сторож, потом счёт, потом новая задача", () => {
  const sec = guardSection();
  const find = sec.indexOf("«сторож:<вид>:»"), count = sec.indexOf("«вид:<слово>»"), create = sec.indexOf("`create.md`");
  assert.ok(find >= 0 && count > find, "поиск открытого сторожа стоит после счёта — при открытом стороже счёт идёт зря");
  assert.ok(create > count, "заведение задачи стоит раньше счёта");
  assert.equal(d("fix-lesson.md").split("## Повтор — сторож").length - 1, 1, "порядок один");
});

// ---------- блокер 3: форма отчёта ревьюера ----------
test("T-1890 AC-5: вид стоит в конце строки рамки «править только …», а не отдельной частью блокера", () => {
  const r = reviewer();
  line(r, "reviewer.md", /вид/i, /у каждого блокера/i, /одн(о|им) слов/i, /«править только/, /\(вид:<слово>\)/);
  assert.doesNotMatch(r, /перед рамкой/, "часть «вид» перед рамкой ломает понижение ложного блокера (review_verify strict)");
});

test("T-1890 AC-5: вид с любым словом списка не ломает рамки gate.mjs frame", () => {
  const list = reviewer().split(/\n\s*\n/).find((p) => p.includes("чужие-строки"));
  for (const w of WORDS) {
    assert.ok(list.includes(w), `reviewer.md: в списке нет «${w}»`);
    const report = `## Блокирует PR\n- нет \`fooBar\` — править только \`src/a.ts\`, \`specs/T-1/spec.md\` (вид:${w})\n## Мелочи\n`;
    assert.deepEqual(frames(report), ["src/a.ts", "specs/T-1/spec.md"], w);
  }
});

test("T-1890 AC-6: ответы по урокам — под «## Уроки» после «Мелочи», чтобы разбор отчёта не принял их за блокеры", () => {
  line(reviewer(), "reviewer.md", /урок/i, /после «Мелочи»/, /«## Уроки»/);
  line(d("tl-pm-demo.md"), "tl-pm-demo.md", /Отчёт ревьюера/, /после «Мелочи»/, /«## Уроки»/);
});
