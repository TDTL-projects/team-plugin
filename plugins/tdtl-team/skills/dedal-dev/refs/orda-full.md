<!-- dedal-dev, по ссылке из run-checks.md и tradelab-orda.md. -->
# Полный прогон в tradelab-orda

`full.yml` там нет: кнопка `ci.yml` на ветке волны гоняет на сборке с `main` всё, кроме экранов (вся проверка базы, порча правил — это и мутации). «Полный прогон» здесь — две части.

Сначала в волне есть `main` с T-1787 (`wave.md` п.10): без него кнопка падает с «refusing to merge unrelated histories» — это не «красный»: подтяни `main` и запусти снова.

**Конец волны — сначала поиск** прогона:

```bash
B=wave/<N>; A=repos/TDTL-projects/tradelab-orda
trap 'echo не засчитан' EXIT
H=$(gh api $A/branches/$B --jq .commit.sha) || exit
L=$(gh api "$A/actions/workflows/ci.yml/runs?head_sha=$H&event=workflow_dispatch&per_page=100" --jq "[.workflow_runs[] | select(.head_sha == \"$H\" and .status == \"completed\" and .conclusion != \"cancelled\")] | sort_by(.created_at, .id) | reverse[] | \"\(.id) \(.conclusion) \(.actor.login)\"") || exit
while read -r R C U && [ "$R" ]; do
  J=$(gh api "$A/actions/runs/$R/jobs?per_page=100" --jq '"\(any(.jobs[].steps[]?; .name == "База слияния: main")) \(any(.jobs[]; .name == "База: pgTAP и типы" and .conclusion == "success"))"') || exit
  [ "${J% *}" = true ] || continue
  [ "$C ${J#* }" = "success true" ] || exit
  [ "$U" = 'github-actions[bot]' ] && R="ночной $R"
  trap - EXIT; echo "засчитан $R $H"; exit
done <<<"$L"
```
`засчитан` — часть 1 не запускаешь, в итоге — ссылка на прогон и «ночной», если так в ответе; `не засчитан` — запускаешь. Экраны и CI на PR волны в `main` идут всегда.

1. **CI на ветке волны**, одним Bash с `timeout: 300000`:
   `B=wave/<N>; A=repos/TDTL-projects/tradelab-orda; H=$(gh api $A/branches/$B --jq .commit.sha); P=$(gh api "$A/actions/workflows/ci.yml/runs?per_page=1" --jq '.workflow_runs[0].id // 0'); gh api -X POST $A/actions/workflows/ci.yml/dispatches -f ref=$B && for i in {1..5}; do sleep 20; R=$(gh api "$A/actions/workflows/ci.yml/runs?event=workflow_dispatch&head_sha=$H" --jq "[.workflow_runs[] | select(.id > $P)] | last | .id // empty"); [ -n "$R" ] && break; done; echo "$R $H"`
   Ждёшь здесь же командой из `run-checks.md`, «Пока идёт», с `tradelab-orda` и `sleep 60`. `wait` «полный прогон <ветка>» не ставишь: Studio ждёт по нему `full.yml`.
   Зелёный — `conclusion: success` **и** задача «База: pgTAP и типы» не пропущена.
2. **Все экраны** у себя: `pnpm build`, `pnpm test:e2e` без списка файлов. Среда не поднялась — остановка «среда», а не зелёное.

Записи — как в `run-checks.md`, в итоге — обе части. Красное — починка PR в ветку волны, повтор упавшего и задетого. Перед следующей волной (`next-wave.md` п.5) хватает части 1.
