// node --test plugins/tdtl-team/skills/dedal-dev/scripts/test_t2040_order.mjs
// T-2040: в tradelab-app и tl-pm-demo с новым CI (на черновике не идёт) черновик снимают после ревьюера без блокеров,
// а конца CI ждут уже после этого. Порядок записан один раз — refs/short-checks.md, «Ревьюер вместе с CI», отдельным
// куском (заголовок «### …» или строка «**…» про «новый CI»); в task.md, fast.md, wave.md, tl-pm-demo.md — ссылки.
// Проверяется смысл по приметам, а не дословные фразы. Читает только файлы плагина: без сети и git.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const skill = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(skill, f), "utf8");

const part = (file, head) => {
  const t = read(file);
  const i = t.indexOf(`\n## ${head}`);
  assert.ok(i >= 0, `${file}: нет раздела «${head}»`);
  const j = t.indexOf("\n## ", i + 4);
  return t.slice(i, j < 0 ? undefined : j);
};
const section = () => part("refs/short-checks.md", "Ревьюер вместе с CI");

// ---------- приметы ----------
const NEW_CI = /нов(ый|ым|ого|ом|ому) CI/i;
const UNDRAFT = /сн(им|ял|ят)[а-яё]*[^\n]{0,20}?черновик|ccr\/ready_for_review/i;
const AFTER_UNDRAFT = /после (снятия черновика|того,? как[^.\n]{0,30}?(черновик[а-яё]* снят|снял[а-яё]* черновик|снят[а-яё]* черновик)|снят(ия|ого) черновика)/i;
const GREEN = /зел[её]н/i;
const WAIT_END = /(дожд|жди|жд[её]шь|ждать)[^\n]{0,80}?(конц|конец|законч|заверш)/i;
const OLD_ORDER = /прежн|по-старому|стар(ый|ому|ым) порядк|старый порядок/i;

/** Отдельный кусок раздела «Ревьюер вместе с CI» с порядком для нового CI. */
function order() {
  const ls = section().split("\n");
  const i = ls.findIndex((l) => /^(#{3,4} |\*\*)/.test(l) && NEW_CI.test(l));
  assert.ok(i >= 0, "в «Ревьюер вместе с CI» нет отдельного куска с порядком для нового CI (заголовок про «новый CI»)");
  const j = ls.findIndex((l, k) => k > i && /^#{2,4} /.test(l));
  return ls.slice(i, j < 0 ? undefined : j).join("\n");
}
const lines = (t) => t.split("\n");
const sentences = (t) => t.split(/\n|(?<=\.)\s+(?=[«`*А-ЯЁA-Z])/);
const clauses = (t) => sentences(t).flatMap((x) => x.split(";"));
/** Есть один кусок (строка или предложение), где нашлись все приметы. */
const has = (pieces, res, what) => {
  const x = pieces.find((p) => res.every((r) => r.test(p)));
  assert.ok(x, `нет: ${what}`);
  return x;
};
/** Приметы идут в тексте по порядку; возвращает начало каждой. */
function inOrder(text, steps) {
  let pos = 0;
  return steps.map(([re, what]) => {
    const m = re.exec(text.slice(pos));
    assert.ok(m, `по порядку нет шага «${what}»`);
    const start = pos + m.index;
    pos = start + m[0].length;
    return start;
  });
}

test("T-2040 AC-1: порядок для tradelab-app и tl-pm-demo — черновик и ревьюер, исправления одной отправкой, без блокеров, снять черновик, конец запуска, вердикт и метка", () => {
  const o = order();
  has(lines(o), [/tradelab-app/, /tl-pm-demo/], "порядок назван для tradelab-app и tl-pm-demo");
  const at = inOrder(o, [
    [/код[^\n]{0,30}?(закончен|готов|дописан)/i, "код закончен"],
    [/черновиком/i, "PR черновиком"],
    [/ревьюер|`reviewer`/i, "ревьюер"],
    [/(одн(им|ой)) (push|пуш|отправк)/i, "блокеры исправлены одной отправкой"],
    [/без блокеров/i, "ревьюер без блокеров"],
    [UNDRAFT, "снять черновик"],
    [/CI[^\n]{0,30}?(запуска[а-яё]*|запуст[а-яё]*|ид[уё]т|пойд[уё]т|стартует)[^\n]{0,15}?сам|сам[а-яё]*[^\n]{0,20}?(запуст|запуска|пойд)/i, "CI запускается сам"],
    [WAIT_END, "дождаться конца этого запуска"],
    [GREEN, "он зелёный"],
    [/вердикт/i, "просьба о вердикте, если нужна"],
    [/метк/i, "метка"],
  ]);
  has(lines(o), [/свои проверки/i, GREEN], "свои проверки зелёные");
  // data.md, замечание 6: прочие условия п.4 — до снятия черновика; тестировщик — после зелёного CI, до метки
  assert.match(o.slice(0, at[5] + 300), /п\.\s?4(?!\d)|описани[^\n]*свои экраны[^\n]*замечани/i,
    "прочие условия п.4 (описание PR, «свои экраны», ответы на замечания) не названы у снятия черновика");
  assert.match(o.slice(at[8]), /тестировщик/i, "не сказано, что тестировщик — после зелёного CI");
});

test("T-2040 AC-1: прежний п.4 не велит ждать зелёного CI на черновике там, где новый CI", () => {
  const s = section();
  const i = s.indexOf("\n4. "), j = s.indexOf("\n5. ");
  assert.ok(i >= 0 && j > i, "нет пункта 4 в «Ревьюер вместе с CI»");
  const p = s.slice(i, j);
  const exc = p.search(NEW_CI), undraft = p.search(/снимаешь черновик/i);
  assert.ok(exc >= 0, "в п.4 не разведено: зелёный CI до снятия черновика — только при прежнем CI, с новым — после снятия, до метки");
  assert.ok(undraft >= 0 && exc < undraft, "оговорка о новом CI стоит после «снимаешь черновик»");
});

test("T-2040 AC-1: task.md, fast.md, wave.md и tl-pm-demo.md ссылаются на порядок, а не повторяют его", () => {
  const LINK = [/short-checks\.md/, NEW_CI];
  const task = lines(read("task.md")).filter((l) => /^\*\*(9|10)\. /.test(l));
  has(task, LINK, "task.md пп.9–10: ссылка на порядок с новым CI в short-checks.md");
  const fast = ["6. Ревьюер", "7. PR и CI", "8. Слияние"].flatMap((h) => lines(part("fast.md", h)));
  has(fast, LINK, "fast.md пп.6–8: ссылка на порядок с новым CI в short-checks.md");
  const w = read("wave.md");
  const a = w.indexOf("\n**9. "), b = w.indexOf("\n**10. ");
  assert.ok(a >= 0 && b > a, "нет п.9 в wave.md");
  has(lines(w.slice(a, b)), LINK, "wave.md п.9: ссылка на порядок с новым CI в short-checks.md");
  // урок 1: в трекере ссылка стоит не после шага «Метка», который она меняет
  const demo = lines(read("tl-pm-demo.md"));
  const link = demo.findIndex((l) => LINK.every((r) => r.test(l)));
  const label = demo.findIndex((l) => l.startsWith("- **Метка**"));
  assert.ok(link >= 0, "tl-pm-demo.md: нет ссылки на порядок с новым CI в short-checks.md");
  assert.ok(label >= 0 && link <= label, "tl-pm-demo.md: ссылка стоит после шага «Метка»");
  for (const f of ["task.md", "fast.md", "wave.md", "tl-pm-demo.md"]) {
    assert.doesNotMatch(read(f), /номер[а-яё]* последнего запуска|нов[а-яё]* запуск[а-яё]* по событию|запуск[^\n]{0,60}?пропущен|CI (запускается|запустится|пойд[её]т) сам/i,
      `${f}: порядок повторён, а не назван ссылкой`);
  }
});

test("T-2040 AC-2: CI красный — снять метку, если стоит, вернуть PR в черновик, исправить, тот же порядок", () => {
  const l = has(lines(order()), [/CI[^\n.;]{0,15}?красн|красн[а-яё]*[^\n.;]{0,10}?CI/i], "что делать, когда CI красный");
  inOrder(l, [
    [/сн(им|ял|ят)[а-яё]*[^.;]{0,20}?метк|метк[а-яё]*[^.;]{0,30}?сн(им|ял|ят)/i, "снять метку"],
    [/черновик|convert_to_draft/i, "вернуть PR в черновик"],
    [/исправ|чини/i, "исправить"],
    [/тот же порядок|тем же порядком|порядок (тот же|снова|сначала)|(снова|дальше|заново)[^.;]{0,20}?по (порядку|этому порядку)/i, "дальше тот же порядок"],
  ]);
  assert.match(l, /если[^.;]{0,20}?стоит/i, "метка снимается, только если стоит");
  // data.md, замечание 6: отзыв запроса кнопки и ревьюер на новый коммит
  assert.match(l, /п\.\s?5(?!\d)|revoke_approval|отозва|отзов|отзыв/i, "не сказано про отзыв запроса кнопки утверждения (п.5)");
  assert.match(l, /ревьюер|reviewer|второго круга/i, "исправление — новый коммит: снова ревьюер или «без второго круга»");
});

test("T-2040 AC-2: «без второго круга» — CI на новой голове идёт после снятия черновика, это сказано прямо", () => {
  const found = [
    ...lines(order()).filter((l) => /второго круга|второй круг/i.test(l)),
    ...lines(part("refs/short-checks.md", "Исправление без второго круга")),
  ];
  has(found, [/CI/, NEW_CI, AFTER_UNDRAFT], "с новым CI проверки новой головы идут после снятия черновика");
});

test("T-2040 AC-3: итог CI — из GitHub, по задачам запуска после снятия черновика; пропущенный запуск и подпись Studio — не итог", () => {
  const o = order();
  has(lines(o), [/итог|результат/i, /GitHub/, /задач[а-яё]* (этого )?запуска|jobs/i, AFTER_UNDRAFT],
    "итог CI берут из GitHub по задачам запуска, начавшегося после снятия черновика");
  has(clauses(o), [/запуск/i, /пропущен|skipped/i, /не (итог|зел[её]н|счита)|итогом не/i], "запуск, где все проверки пропущены, — не итог");
  has(lines(o), [/Studio/, /CI зел[её]н/i, /не (итог|счита|годит|бер[иё])|итогом не|тоже не|— тоже[.;]/i], "подпись «CI зелёный» в Studio — тоже не итог");
});

test("T-2040 AC-3: запуск после снятия черновика ждут по номеру, опросом GitHub здесь же; не появился — признак, иначе остановка «среда»", () => {
  const o = order();
  // data.md, замечание 3
  inOrder(o, [
    [/номер[а-яё]*[^\n]{0,30}?запуск|запуск[а-яё]*[^\n]{0,20}?номер/i, "запомнить номер последнего запуска"],
    [UNDRAFT, "снять черновик"],
    [/нов(ый|ого) запуск/i, "дождаться нового запуска"],
    [/конц|конец|законч|заверш/i, "потом его конца"],
  ]);
  has(lines(o), [/нов(ый|ого) запуск/i, /по событию PR|pull_request/i], "новый запуск — по событию PR");
  has(lines(o), [/не появил/i, /признак/i, /остановк[^\n]{0,30}?сред/i], "не появился — перепроверить признак, есть признак — остановка «среда»");
  has(lines(o), [/GitHub|gh api/, /опрос|gh api/i, /в этом же запуске|здесь же/i], "ждать опросом GitHub в этом же запуске");
  has(sentences(o), [/PR N: CI|`wait`|ожидани/i, /Studio/, /не (став|заводи|жди|полагай)|(став|заводи|жди)[а-яё]* не/i],
    "ожидание «PR N: CI» в Studio не ставить");
});

test("T-2040 AC-3: черновик сняли снова без нового коммита — итог по зелёному запуску этой головы; не пускает label-gate — остановка", () => {
  const o = order();
  // data.md, замечание 2
  has(lines(o), [
    /без нового коммита|нового коммита (нет|не было)|тот же коммит|той же голове/i,
    /уже есть[^\n]{0,40}?зел[её]н|зел[её]н[а-яё]* запуск[^\n]{0,60}?уже есть/i, /баз/i, /итог[^\n]{0,20}?по нему|по нему[^\n]{0,20}?итог/i,
  ], "на этой голове уже есть зелёный запуск по событию PR со своей базой — итог по нему");
  has(lines(o), [/label-gate/, /остановк/i, /не (ожидани|жд)|а не ожидани/i], "label-gate метку не пускает — остановка, а не ожидание");
});

test("T-2040 AC-4: кнопка CI в этом порядке не участвует", () => {
  const o = order();
  has(sentences(o), [/кнопк[а-яё]* CI/i, /не участву|не (жм|жать|жми|нажим|запуска|нужн)/i], "кнопка CI не участвует");
  assert.doesNotMatch(o, /ci\.yml\/dispatches/, "команда кнопки CI в порядке");
});

test("T-2040 AC-5: нового CI нет ни в базе PR, ни в ветке PR — порядок прежний; признак — тот же, что в T-1965, и читают его до шагов", () => {
  const o = order();
  const l = has(lines(o), [/баз/i, /ветк/i, /(^|[^а-яё])(нет|ни|не)([^а-яё]|$)/i, OLD_ORDER], "нет ни в базе PR, ни в ветке PR — порядок прежний");
  assert.match(o, /признак[^\n]{0,60}?п\.\s?1(?!\d)|п\.\s?1(?!\d)[^\n]{0,60}?признак|ready_for_review/i, "не названо, где признак нового CI");
  // урок 1: исключение читают до шага, который оно отменяет
  const undraft = o.search(UNDRAFT);
  assert.ok(undraft >= 0 && o.indexOf(l) < undraft, "«нет признака — порядок прежний» стоит после снятия черновика");
  const s = section();
  const head = s.slice(0, s.indexOf("\n2. "));
  has(lines(head), [NEW_CI, /ниже|«[^»\n]*нов[а-яё]* CI[^»\n]*»/i], "до п.2 нет отсылки к порядку для нового CI");
  // та же примета, что в T-1965: п.1 ведёт к событию ready_for_review в ci.yml
  has(lines(head), [/признак/i, /tradelab-orda\.md/], "п.1: где записан признак");
  has(lines(read("tradelab-orda.md")), [/ready_for_review/, /ci\.yml/, /баз/i, /ветк/i], "признак в tradelab-orda.md");
});

test("T-2040 AC-6: полоса 1 трекера — рядом с порядком: снять черновик и метка, конца CI не ждать; Орда и плагин в порядок не входят", () => {
  const o = order();
  const l = has(lines(o), [/полос[а-яё]* 1(?!\d)/i, /трекер|tl-pm-demo/i, UNDRAFT, /метк/i, /не жд|без ожидания|не дожида/i],
    "полоса 1 трекера: снять черновик и метка, конца CI не ждать");
  const wait = lines(o).find((x) => WAIT_END.test(x) && x !== l);
  assert.ok(wait, "нет шага «дождаться конца запуска»");
  assert.ok(o.indexOf(l) < o.indexOf(wait), "исключение для полосы 1 стоит после шага ожидания");
  for (const s of sentences(o).filter((x) => /team-plugin|плагин/i.test(x))) {
    assert.match(s, /(^|[^а-яё])(не|кроме)([^а-яё]|$)/i, "team-plugin в порядок не входит");
  }
  const orda = read("tradelab-orda.md");
  assert.match(orda, /ci\.yml\/dispatches/, "порядок Орды с кнопкой CI на месте");
  assert.doesNotMatch(orda, /short-checks\.md[^\n]{0,40}?«[^»\n]*нов[а-яё]* CI/i, "Орда переведена на порядок Nexus и Studio");
});
