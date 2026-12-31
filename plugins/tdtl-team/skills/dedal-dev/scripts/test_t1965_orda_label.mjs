// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t1965_orda_label.mjs
// T-1965: новый порядок PR задачи Орды после T-1957 (CI на черновике сам не идёт, его запускает кнопка CI).
// Порядок записан один раз — tradelab-orda.md; в refs/short-checks.md, «Ревьюер вместе с CI», п.1 — одна ссылка.
// Проверяется смысл по приметам, а не дословные фразы. Читает только файлы плагина: без сети и git.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const plugin = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (f) => readFileSync(join(plugin, f), "utf8");
const ORDA = "skills/dedal-dev/tradelab-orda.md";
const SHORT = "skills/dedal-dev/refs/short-checks.md";
const orda = read(ORDA);

// ---------- приметы ----------
const BUTTON = /кнопк[а-яё]* CI/i; // «кнопка» без «CI» в этом файле уже значит утверждение в Studio
const GREEN = /зел[её]н|success/i;
const UNDRAFT = /сн(им|ял|ят)[а-яё]*[^\n]{0,20}?черновик|ccr\/ready_for_review/i;
const LABEL_CMD = /labels\[\]=автослияние/;
const KEEP_BUTTON_OFF = /кнопк[а-яё]*( CI)?[^\n.;]{0,15}?не (жм|жать|нажим|запуска|нужн)|не (жм|жать|жми|нажим|запуска)[а-яё]*[^\n.;]{0,20}?кнопк/i;

/** Есть одна строка, где нашлись все приметы. */
function line(text, res, what) {
  const l = text.split("\n").find((x) => res.every((r) => r.test(x)));
  assert.ok(l, `нет строки: ${what}`);
  return l;
}

/** T-2156: нумерованные пункты порядка PR задачи вместе с их продолжениями. */
function order() {
  const ls = orda.split("\n");
  const i = ls.findIndex((l) => /^ {2}1\. /.test(l));
  assert.ok(i >= 0, "нет нумерованного порядка PR задачи");
  let j = i + 1;
  while (j < ls.length && /^( {2}\d+\. | {4,}\S)/.test(ls[j])) j++;
  return ls.slice(i, j).join("\n");
}

/** Приметы идут в тексте по порядку; возвращает начало каждой и конец последней. */
function inOrder(text, steps) {
  let pos = 0;
  const at = steps.map(([re, what]) => {
    const m = re.exec(text.slice(pos));
    assert.ok(m, `по порядку нет шага «${what}»`);
    const start = pos + m.index;
    pos = start + m[0].length;
    return start;
  });
  return { at, end: pos };
}

test("T-1965 AC-1: порядок по шагам — черновик, ревьюер, исправления одной отправкой, без блокеров, кнопка CI, снять черновик, метка; прежняя строка «Метка» заменена", () => {
  line(orda, [/код[^\n]{0,30}?(закончен|готов|дописан)/i, /свои проверки[^\n]{0,30}?зел[её]н|зел[её]н[^\n]{0,30}?свои/i], "код закончен и свои проверки зелёные");
  line(orda, [/push|пуш/i, /черновиком/i], "push и PR черновиком");
  line(order(), [/без блокеров|блокеров нет/i, BUTTON], "кнопка CI — после ревьюера без блокеров");
  assert.doesNotMatch(order(), /кнопк[а-яё]* CI[^\n]{0,160}?сразу[^\n]{0,30}?ревьюер/i, "прежний шаг «кнопка CI и сразу ревьюер» остался");
  line(orda, [/блокер/i, /красн/i, /одним (push|пуш)/i, /кнопк/i, /ещё раз|снова|заново|повторно/i], "блокеры и красный CI — одним push, кнопка ещё раз");
  line(orda, [/без блокеров/i, /кнопк|запуск/i, GREEN, /последн[а-яё]* (голов|коммит)|на голове/i], "ревьюер без блокеров и кнопка зелёная на последней голове");
  inOrder(order(), [
    [/код[^\n]{0,30}?(закончен|готов|дописан)|свои проверки/i, "код закончен, свои проверки зелёные"],
    [/черновиком/i, "PR черновиком"],
    [/ревьюер/i, "ревьюер"],
    [/одним (push|пуш)|одной отправк/i, "исправления одной отправкой"],
    [/без блокеров|блокеров нет/i, "ревьюер без блокеров"],
    [BUTTON, "кнопка CI"],
    [UNDRAFT, "снять черновик"],
    [LABEL_CMD, "команда метки «автослияние»"],
  ]);
  assert.equal(orda.split("labels[]=автослияние").length - 1, 1, "команда метки записана один раз");
  assert.doesNotMatch(orda, /\*\*Метка\*\* «автослияние» — после ревьюера без блокеров и зел[её]ного CI на последнем коммите\./,
    "прежняя строка «Метка» осталась рядом с новым порядком — два правила");
});

test("T-1965 AC-2: команда кнопки CI с веткой и базой PR; итог — запуск на этой голове закончен и зелёный; пустой запуск — не итог", () => {
  const cmd = line(orda, [/gh api/, /ci\.yml\/dispatches/, /inputs\[base\]=/], "команда кнопки CI с `inputs[base]`");
  assert.match(cmd, /tradelab-orda/, "команда — в репозиторий Орды");
  assert.match(cmd, /-f ['"]?ref=(?!main\b|wave\/\d)\S/, "ref — ветка PR, а не main и не ветка волны");
  assert.match(cmd, /inputs\[base\]=(?!main\b|wave\/\d)[^\s'"`]/, "база — та, что у PR, а не постоянная");
  assert.match(orda, /ветк[а-яё]*[ -](этого )?PR|head\.ref/i, "не сказано, что ref — ветка PR");
  assert.match(orda, /баз[а-яё]*[ -](этого |своего )?PR|base\.ref/i, "не сказано, что база — база PR");
  line(orda, [/голов/i, /закончен|заверш|completed/i, GREEN], "итог кнопки — запуск на этой голове закончен и зелёный");
  line(orda, [/пропущен|skipped|пуст[а-яё]* запуск/i, /не (итог|зел[её]н|счита)|итогом не/i], "запуск, где проверки пропущены, — не итог и не зелёный");
  // data.md, замечание 2: Studio кнопку не видит — итог ждут здесь же, опросом GitHub по номеру запуска
  assert.match(orda, /actions\/runs|head_sha|номер[а-яё]* запуска|orda-full\.md`?[^\n]{0,10}?п\. ?1/i, "не сказано, как найти запуск кнопки и узнать его итог");
  line(orda, [/PR N: CI|op_step|wait/, /не (став|заводи|жд)/i], "в Studio ожидание «PR N: CI» на кнопку не ставят");
});

test("T-1965 AC-3: после снятия черновика — дождаться нового запуска и его конца, допуск зелёный, потом метка; зелёная кнопка не повторяется", () => {
  const { at, end } = inOrder(orda, [
    [UNDRAFT, "снять черновик"],
    [/(появ|начал)[а-яё]*[^\n]{0,80}?запуск|запуск[^\n]{0,80}?(появ|начал)[а-яё]*/i, "дождаться, что новый запуск начался"],
    [/конц|законч|заверш/i, "его конец"],
    [/допуск[^\n]{0,40}?зел[её]н|зел[её]н[а-яё]*[^\n]{0,20}?допуск/i, "допуск зелёный"],
    [LABEL_CMD, "только потом метка"],
  ]);
  const after = orda.slice(at[0], end + 600);
  assert.match(after, /не повторя/i, "не сказано, что после зелёной кнопки проверки не повторяются");
  line(orda, [/(пош|ид[уё]т|запустил)[а-яё]*[^\n]{0,15}?(заново|снова|повторно|второй раз)|(заново|снова|повторно|второй раз)[^\n]{0,30}?(пош|ид[уё]т|запуст)/i, /жд|дожд/i, /конц|конец|законч|заверш/i],
    "проверки пошли заново — ждать их конца");
});

test("T-1965 AC-4: промежуточные коммиты проверок не запускают; кнопку CI на незаконченном коде не жать, кроме неповторимой у себя проверки — причина в журнал", () => {
  line(orda, [/промежуточн/i, /не запуска/i], "промежуточные коммиты отправлять можно: проверок они не запускают");
  line(orda, [/незаконч|недописан|не закончен/i, /кнопк/i, /не (жм|жать|жми|нажим|запуска)/i,
    /не повторить|повторить[^\n]{0,20}?(нельзя|нечем|не выйдет|не получ)|(нельзя|нечем|не получ[а-яё]*)[^\n]{0,20}?повторить|у себя[^\n]{0,30}?не повтор/i, /журнал/i],
    "кнопку на незаконченном коде не жать, кроме случая, когда у себя проверку не повторить; причина — в журнал");
});

test("T-1965 AC-5: правка после снятия черновика — по п.5 short-checks.md (метка, черновик, отзыв запроса), дальше порядок с ревьюера", () => {
  const l = line(orda, [/short-checks\.md[^\n]{0,80}?п\. ?5|п\. ?5[^\n]{0,80}?short-checks\.md/i], "ссылка на п.5 refs/short-checks.md");
  assert.match(l, /прав/i, "не сказано, что это случай «решил править»");
  assert.match(l, /черновик/i, "не сказано про снятый черновик");
  assert.match(l, /с ревьюер/i, "не сказано, что дальше порядок с ревьюера");
  assert.doesNotMatch(l, /с кнопки CI/i, "правка после снятого черновика всё ещё ведёт к кнопке CI");
  assert.match(orda, /без второго круга|ревьюер[а-яё]* (снова|ещё раз)|снова[^\n]{0,10}?ревьюер/i, "новый код после ревьюера — снова ревьюер или «без второго круга»");
  // то, на что ссылаемся, на месте: п.5 снимает метку, возвращает черновик и отзывает запрос
  line(read(SHORT), [/^5\. /, /автослияни/, /convert_to_draft/, /revoke_approval/], "п.5 «Ревьюер вместе с CI»");
});

test("T-1965 AC-6: PR с правками проверок — метка после вердикта Астериона, он идёт после снятия черновика", () => {
  assert.match(orda, /черновик ждёт, пока его не снимешь/, "прежнее правило о вердикте и черновике");
  const { at, end } = inOrder(orda, [[UNDRAFT, "снять черновик"], [LABEL_CMD, "команда метки"]]);
  const eol = orda.indexOf("\n", end);
  assert.match(orda.slice(at[0], eol < 0 ? undefined : eol), /вердикт/i, "в порядке между снятием черновика и меткой не назван вердикт");
});

test("T-1965 AC-7: в базе PR нет нового CI (ready_for_review в ci.yml базы или ветки PR) — порядок прежний, кнопку CI не жать", () => {
  const l = line(orda, [/ready_for_review/, /ci\.yml/, /баз/i, /ветк/i], "признак нового CI: ready_for_review в ci.yml базы PR или ветки PR");
  assert.match(l, /хотя бы в одн|или[^\n]{0,20}?ветк|ветк[а-яё]*[^\n]{0,20}? или |либо/i, "хватает одного из двух: базы или ветки PR");
  line(orda, [/прежн|по-старому|стар(ый|ому) порядк|старый порядок/i, KEEP_BUTTON_OFF], "признака нет — порядок прежний, кнопку CI не жать");
  // урок 1: исключение читают до шага, который оно отменяет
  assert.ok(orda.indexOf(l) < orda.indexOf("ci.yml/dispatches"), "признак нового CI стоит после команды кнопки");
});

test("T-1965 AC-8: у Nexus, Studio и плагина порядок прежний — в short-checks.md одна ссылка на Орду у п.1, других файлов новый порядок не касается", () => {
  const short = read(SHORT);
  const part = short.slice(short.indexOf("\n## Ревьюер вместе с CI"), short.indexOf("\n## Исправление без второго круга"));
  const first = part.slice(part.indexOf("\n1. "), part.indexOf("\n2. "));
  assert.match(first, /tradelab-orda\.md/, "у п.1 «Ревьюер вместе с CI» нет ссылки на tradelab-orda.md");
  assert.equal(short.split("\n").filter((x) => /tradelab-orda|Орд[аеуыо]/.test(x)).length, 1, "про Орду в short-checks.md — одна ссылка, а не пересказ");
  assert.doesNotMatch(short, /inputs\[base\]|ci\.yml\/dispatches/, "команда кнопки CI — только в tradelab-orda.md");
  // остальные тексты плагина новый порядок не получили (refs/orda-full.md — прежний полный прогон волны, у него нет базы PR)
  const others = ["agents", "skills"].flatMap((d) => readdirSync(join(plugin, d), { recursive: true }).map((f) => `${d}/${f}`))
    .filter((f) => f.endsWith(".md") && f !== ORDA);
  for (const f of others) assert.doesNotMatch(read(f), /inputs\[base\]|ready_for_review[^\n]{0,40}?ci\.yml|ci\.yml[^\n]{0,60}?ready_for_review/, `${f}: новый порядок Орды записан не только в tradelab-orda.md`);
  for (const f of ["skills/dedal-dev/merge.md", "skills/dedal-dev/tl-pm-demo.md"]) assert.doesNotMatch(read(f), BUTTON, `${f}: порядок Nexus и Studio не меняется`);
});
