// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1566_skill.mjs
// T-1566: Дедал называет в начале запуска операцию (или причину, почему её нет), а версии карточек ФАБ берёт у Studio.
// Правило целиком — refs/fab-marks.md (в счёт 35 000 байт не входит); start.md, task.md, fast.md и studio-call.md — короткие ссылки.
// Каждый пункт правила ищется в одной строке файла (пункт списка или строка таблицы): условие и действие не расходятся.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const dd = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(dd, f), "utf8");
const lines = (f) => read(f).split("\n");
const has = (f, ...res) => lines(f).some((l) => res.every((r) => r.test(l)));
const need = (f, what, ...res) => assert.ok(has(f, ...res), `${f}: ${what}`);
const lineAt = (f, head) => lines(f).find((l) => l.startsWith(head)) ?? "";
const RULE = "refs/fab-marks.md";

test("T-1566 AC-1: номер операции «разработка» — в начале запуска: из вызова Studio, op_take, list_ops и get_op; операция проверки не берётся", () => {
  need(RULE, "номер идёт в dev_run start полем op_id", /`op_id`/, /dev_run|начал/i);
  need(RULE, "источник для вызова Studio — `op` из блока", /Studio/, /`op`/);
  need(RULE, "источник из очереди — op_take", /`op_take`/, /O-…|операци|номер/i);
  need(RULE, "после take_for_dev — list_ops, затем get_op", /`take_for_dev`/, /`list_ops`/, /`get_op`/);
  need(RULE, "открытая операция «разработка», где ответственный — Дедал", /разработка/, /ответствен|отвечает/i);
  need(RULE, "операция проверки (зерна или PR) не берётся", /проверк/i, /ФАБ-02|зерна|PR/, /не (бер|в счёт|годит|подход|счита|назыв|пиш)/i);
  assert.doesNotMatch(read(RULE), /без `op_take`[^.\n]*меток нет/, "взявший через take_for_dev тоже имеет операцию");
  assert.ok(lineAt("start.md", "7. **Начало запуска**").includes("`refs/fab-marks.md`"), "start.md п.7 не ведёт к правилу");
  assert.match(lineAt("start.md", "7. **Начало запуска**"), /операци|`op_id`/, "start.md п.7: что брать по ссылке");
  assert.match(lineAt("task.md", "**4. Взять.**"), /операци/i, "task.md п.4: номер операции после op_take и take_for_dev");
  need("studio-call.md", "начало запуска называет `op` из блока", /`op_id`/, /`op`/);
});

test("T-1566 AC-2: причина — только без операции: «чат», «пачка», «не указана» (и старый диспетчер); в пачке — на каждую задачу", () => {
  need(RULE, "причина no_op_reason пишется только когда операции нет", /`no_op_reason`/, /только|нет|без/i);
  need(RULE, "«чат» — по просьбе человека", /«чат»[^\n]{0,120}человек|человек[^\n]{0,120}«чат»/i);
  need(RULE, "«пачка» — задача быстрой пачки", /«пачка»[^\n]{0,120}быстр|быстр[^\n]{0,120}«пачка»/i);
  need(RULE, "«не указана» — остальные поводы", /«не указана»[^\n]{0,160}(остальн|проч|друг|ин(ой|ые|аче))|(остальн|проч|друг|ин(ой|ые|аче))[^\n]{0,160}«не указана»/i);
  need(RULE, "вызов старого диспетчера — тоже «не указана»", /диспетчер/i, /«не указана»/);
  need("fast.md", "номер или причина — отдельно на каждую задачу пачки", /кажд/i, /`dev_run` `action: start`/, /операци|`op_id`|`no_op_reason`|причин/i);
});

test("T-1566 AC-3: отказ начала из-за операции не останавливает: повтор с тем же run_key и причиной, потом запись «ход»; отказ claim_op — конец", () => {
  const b = lines(RULE).find((l) => /`no_op_reason`/.test(l) && /«отказ по операции»/.test(l) && /«ход»/.test(l));
  assert.ok(b, `${RULE}: нет пункта об отказе по операции с причиной и записью «ход»`);
  assert.match(b, /`run_key`/, "повтор — с тем же run_key");
  assert.match(b, /без (неё|операции|`op_id`)/i, "повтор — без операции");
  assert.match(b, /не останавлив|не стоп|продолжа/i, "Дедал не останавливается");
  assert.match(b, /(потом|затем|после)[^\n]*«ход»|«ход»[^\n]*после/i, "сначала начало, потом запись (хук)");
  need(RULE, "отказ claim_op — другое: конец запуска", /`claim_op`/, /конец|заканчива|конч/i);
  need("studio-call.md", "отказ claim_op по-прежнему конец, без начала и op_take", /`claim_op`/, /Отказ/, /конец/, /`dev_run` не отмечаешь/, /`op_take`[^.]*не зовёшь/);
});

test("T-1566 AC-4: запуск, продолженный после обрыва, называет ту же операцию", () => {
  need(RULE, "после обрыва (run_broken) — та же операция", /обрыв|run_broken/i,
    /(ту же|тот же|та же|то же)[^.\n]*(операци|номер|`op_id`)|(операци|номер|`op_id`)[^.\n]*(тот же|та же|ту же|то же)/i);
});

test("T-1566 AC-5: версии карточек — из get_process на начало запуска, только «утверждена», иначе метка без версии; в тексте навыка их нет", () => {
  const md = [...readdirSync(dd).filter((f) => f.endsWith(".md")), ...readdirSync(join(dd, "refs")).map((f) => `refs/${f}`)];
  for (const f of md) {
    assert.doesNotMatch(read(f), /process_version`?\s*[:=]\s*`?\d/, `${f}: версия карточки записана в тексте`);
    assert.doesNotMatch(read(f), /ФАБ-0[345][^\n|]{0,12}\bv\d/, `${f}: версия карточки записана в тексте`);
  }
  need(RULE, "версия — get_process своей ролью", /`get_process`/, /ФАБ\.ведущий|сво(ей|ю) рол/i);
  need(RULE, "у каждой из трёх карточек своя", /`get_process`/, /кажд|ФАБ-03[^\n]*ФАБ-04[^\n]*ФАБ-05/i);
  need(RULE, "берётся в начале запуска, до первой метки", /`get_process`/, /начал[^.\n]*запуск|до первой метки|перед первой меткой/i);
  need(RULE, "только «утверждена», черновик не в счёт", /«утверждена»/, /черновик|только/i);
  need(RULE, "Studio не ответила или утверждённой нет — метка без версии", /без (версии|`process_version`)/i, /не ответ|нет|черновик/i);
  need(RULE, "взятую версию получает op_mark", /`op_mark`/, /`process_version`/);
});

test("T-1566 AC-6: Studio без новых полей — повтор начала без них с тем же run_key; это не «отказ по операции», записи нет", () => {
  const b = lines(RULE).find((l) => /незнаком|не знает|не принима|unrecognized/i.test(l) && /без новых полей|без `op_id`|без обоих/i.test(l));
  assert.ok(b, `${RULE}: нет пункта о коннекторе, который не знает новых полей`);
  assert.match(b, /`run_key`/, "повтор — с тем же run_key");
  assert.match(b, /не «отказ по операции»|не отказ по операции/i, "это не отказ по операции");
  assert.match(b, /запис[^.\n]*не (нужн|пиш|дела)|без записи|в журнал[^.\n]*не /i, "запись в журнал не нужна");
});
