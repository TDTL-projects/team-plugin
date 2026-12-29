# T-2047: факты вне репозитория

## Замечания Астериона к зерну версии 4 («к сведению», учесть в тестах и коде)
1. Чтение запуска волны в main — 60 498 байт при пределе 60 500, `merge.md` в него входит: любая добавка красит test_t1373_slim, test_pr_body_check, test_t1890_learning. Пределы не поднимать, сократить сам `merge.md`. Проверенный вариант, выходит 60 484:
   - вместо чтения check-runs в checks.json:
     `(gh api "$A/actions/workflows/ci.yml/runs?head_sha=$H&per_page=100"; gh api "$A/commits/$H/check-runs?per_page=100") | jq -s add > "$D/checks.json"`
   - во вступлении «Метка значит «условия слияния выполнены» — поэтому порядок ниже — граница.» заменить на «Порядок ниже — граница.»: условия уже названы в пункте «Метка — только после последнего коммита…».
2. Порядок склейки важен: `total_count` есть в обоих ответах, остаться должен тот, что у проверок, поэтому список запусков идёт первым. Обязательный тест: `total_count` проверок больше прочитанного — метки нет и со списком запусков в файле.

## Слитый код T-2035, часть 1 (tradelab-app, scripts/merge-gate.mjs)
```js
const WAKE = "Разбудить автослияние";
const CHANGES = "Что изменилось", BASE_CI = "База: pgTAP и типы";
function isEmpty(run, jobs) {
  if (run.conclusion ? run.conclusion !== "success" : !finished(run, jobs)) return false;
  const ended = (name) => jobs.find((j) => j.name === name)?.conclusion;
  return ended(CHANGES) === "success" && ended(LIGHT_CI) === "skipped" && ended(BASE_CI) === "skipped"
    && jobs.every((j) => [CHANGES, WAKE].includes(j.name) || j.conclusion === "skipped");
}
```
В label-gate итог запуска обязателен: нет `conclusion` — не пустой (зерно, «Подход»). Ветка `finished` не переносится.

## Форма ответов GitHub
- check-runs: `{ total_count, check_runs: [{ id, name, status, conclusion, head_sha, app: { slug }, check_suite: { id } }] }`
- ci.yml/runs: `{ total_count, workflow_runs: [{ id, status, conclusion, head_sha, check_suite_id }] }`
- у каждого запуска свой `check_suite.id`; проверки одной головы из разных запусков лежат в одном списке.
