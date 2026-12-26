// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1745_wave_close.mjs
// T-1745, часть 1: повод Studio `wave_close` — Дедал закрывает волну: вход и продолжение, остановки, которые Studio продолжает,
// PR закрытия под номером узла, конец дела только после слияния волны. Спека — specs/T-1745/spec.md, договор — seed.md и data.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const dd = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dd, f), "utf8");
const CALL = read("studio-call.md");
const WAVE = read("wave.md");

// Раздел «## …» от заголовка до следующего «## ».
const section = (text, pred) => {
  const lines = text.split("\n");
  const from = lines.findIndex((l) => l.startsWith("## ") && pred(l));
  if (from < 0) return "";
  const to = lines.findIndex((l, i) => i > from && l.startsWith("## "));
  return lines.slice(from, to < 0 ? undefined : to).join("\n");
};
const sentences = (s) => s.split("\n").flatMap((l) => l.split(/(?<=[.!?])\s+/));
// Часть предложения до «;» — чтобы код одной ссылки не засчитался другой.
const clauses = (s) => sentences(s).flatMap((x) => x.split(";"));
const need = (list, what, ...res) =>
  assert.ok(list.some((x) => res.every((r) => (typeof r === "string" ? x.includes(r) : r.test(x)))), what);
const CLOSE = () => {
  const s = section(CALL, (l) => l.includes("`wave_close`"));
  assert.ok(s, "studio-call.md: нет раздела «## …» с `wave_close` в заголовке");
  return s;
};
const FIELD = /`attempt(`|\s*[=:])/;

test("T-1745 AC-1: `wave_close` — строка таблицы поводов (узел, `repo`, `branch` wave/N) и вход с продолжением в wave.md", () => {
  const rows = CALL.split("\n").filter((l) => l.startsWith("|"));
  need(rows, "studio-call.md: в таблице поводов нет `wave_close` с `task_id` (узел), `repo`, `branch` = wave/N, `resume_point` и файлом `wave.md`",
    "`wave_close`", "`task_id`", /узел|узла/i, "`repo`", "`branch`", /wave\/<?N>?/, "`resume_point`", "`wave.md`");
  need(WAVE.split("\n"), "wave.md: не сказано, как входят по `wave_close` и продолжают по `resume_point` (со ссылкой на `studio-call.md`)",
    "`wave_close`", "`resume_point`", "`studio-call.md`");
});

test("T-1745 AC-3: ждёт так, что Studio зовёт снова: ссылки и коды `wait`, вопрос `stop`, продолжение, статус узла не ставит", () => {
  const w = CLOSE();
  const EVENT = "«событие другой операции»", RUN = "«прогон»";
  for (const [ref, code] of [
    [/«полный прогон wave\/<?N>?»/, RUN], [/«PR <?N>?: CI»/, RUN], [/«PR <?N>?: слияние»/, EVENT],
    [/«PR <?N>?: вердикт»/, EVENT], [/«PR <?N>?: утверждение»/, EVENT], [/«Астерион: ответ»/, EVENT],
  ]) {
    const hits = clauses(w).filter((c) => ref.test(c));
    assert.ok(hits.some((c) => c.includes(code)), `раздел wave_close: у ${ref.source} не назван код ${code}`);
    const other = code === RUN ? EVENT : RUN;
    assert.ok(!hits.some((c) => c.includes(other) && !c.includes(code)), `раздел wave_close: у ${ref.source} назван код ${other}`);
  }
  need(sentences(w), "раздел wave_close: у `op_step` `wait` нет `attempt`", /`wait`/, FIELD);
  need(sentences(w), "раздел wave_close: вопрос человеку — `stop` «вопрос»", "`stop`", "«вопрос»");
  need(sentences(w), "раздел wave_close: отказ `wait` (событие уже пришло) — разбери и продолжай", /отказ/i, /`wait`/, /продолжа/i);
  need(sentences(w), "раздел wave_close: по `resume_point` — продолжение с того же места", "`resume_point`", /продолж|с (того|названного) (же )?места/i);
  need(sentences(w), "раздел wave_close: `attempt` — из ответа `claim_op`, а не из блока", /`attempt/, "`claim_op`", /блок/i);
  need(sentences(w), "раздел wave_close: статус узла не ставит — ни «Ожидание», ни «В работе»",
    /статус[^.]*не (ставишь|меняешь|трогаешь)|не (ставишь|меняешь|трогаешь)[^.]*статус/i, "«Ожидание»", "«В работе»");
  need(sentences(w), "раздел wave_close: `report_pr` не зовёт", "`report_pr`", /не зов|не вызыва/i);
  // Общие правила, которые велят ставить статус и кончать дело, называют исключение на месте.
  const stops = section(CALL, (l) => l.includes("Остановки, которые Studio продолжает"));
  need(stops.split("\n"), "«Остановки…»: в строке «Сначала `op_step`… потом «Ожидание»» нет исключения для `wave_close`",
    /^Сначала /, "`op_step`", "`wave_close`");
  assert.ok(section(CALL, (l) => l.includes("Дело по поводу")).includes("`wave_close`"), "«Дело по поводу»: нет исключения для `wave_close`");
});

test("T-1745 AC-3: PR дела `wave_close` — под номером узла, без номеров задач волны; «подтянуть main»: переименовать → метка → `wait`", () => {
  const rule = WAVE.split("\n").find((l) => l.includes("`claude/T-<узел>-"));
  assert.ok(rule, "wave.md: нет правила о ветке `claude/T-<узел>-…`");
  for (const r of ["`wave_close`", /«T-<узел> Волна N: /, /кажд/i, /подтянуть main/i, /починк/i, /тестировщик/i, /сверк/i, /PR волны/,
    /«Задачи:»/, /коммит/i, "`main`", /`wave\/<?N>?`/, /п\.\s?9/]) {
    assert.ok(typeof r === "string" ? rule.includes(r) : r.test(rule), `wave.md, PR закрытия: нет ${r}`);
  }
  need(sentences(rule), "wave.md, PR закрытия: номеров задач волны нет ни в названии, ни в ветке, ни строкой «Задачи:»",
    /номер[а-яё]* задач/i, /назван/i, /ветк/i, "«Задачи:»", /(^|[^а-яё])(нет|ни|не)([^а-яё]|$)/i);
  const order = `${WAVE}\n${CLOSE()}`.split("\n").find((l) => /переименов/i.test(l));
  assert.ok(order, "нет правила о переименовании PR «подтянуть main»");
  assert.match(order, /подтянуть main/i);
  const a = order.search(/переименов/i);
  const b = order.slice(a).search(/метк/i);
  const c = b < 0 ? -1 : order.slice(a + b).search(/`wait`/);
  assert.ok(b > 0 && c > 0, "порядок: сначала переименовать, потом метка, потом `wait`");
});

test("T-1745 AC-4: дело кончается только после слияния волны в main; после слияния — пп.13–14; PR уроков дело не ждёт", () => {
  const lines = CLOSE().split("\n");
  need(sentences(CLOSE()), "`end` «сделано» — только после слияния волны в `main`",
    "`end`", "«сделано»", /только после слияния (PR )?волны в `main`/i);
  need(lines, "до слияния `end` и `cancel` — отказ: жди `wait` или задай вопрос",
    /до слияния/i, "`end`", "`cancel`", /отказ/i, "`wait`", /вопрос|`stop`/);
  need(lines, "после слияния PR волны зовут ещё раз: итог, Голем и уроки (пп.13–14)",
    /после слияния/i, /вызов|позов|зов[её]т/i, /14/, /Голем/, /урок/i);
  need(lines, "PR уроков остаётся под служебной задачей; дело его не ждёт, `end` — раньше; доводит обычный запуск по `start.md`",
    /урок/i, /служебн/i, /не жд/i, "`end`", "`start.md`");
});
