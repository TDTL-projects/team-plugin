<!-- dedal-dev, по ссылке из run-checks.md и tradelab-orda.md (лежит в refs/). -->
# Полный прогон в tradelab-orda (T-1757)

Сценария `full.yml` там нет и не нужен: `ci.yml` кнопкой на ветке волны собирает её с `main` и гоняет всё, кроме экранов, — линт, типы, все тесты, проверку базы всеми частями (в ней и порча правил). Где навык говорит «полный прогон», в Орде это две части:

Сначала в волне есть `main` с T-1787 (`wave.md` п.10): в более старом `ci.yml` кнопка на ветке волны падает со словами «refusing to merge unrelated histories». Это не ошибка волны и не «красный»: подтяни `main` и запусти снова. Части проверки базы идут по самой ветке, без слияния с `main`, — ещё одна причина подтянуть его до прогона.

1. **CI на ветке волны**, одним вызовом Bash с `timeout: 300000` (`B` — `wave/<N>`):
   `B=wave/<N>; A=repos/TDTL-projects/tradelab-orda; H=$(gh api $A/branches/$B --jq .commit.sha); P=$(gh api "$A/actions/workflows/ci.yml/runs?per_page=1" --jq '.workflow_runs[0].id // 0'); gh api -X POST $A/actions/workflows/ci.yml/dispatches -f ref=$B && for i in 1 2 3 4 5; do sleep 20; R=$(gh api "$A/actions/workflows/ci.yml/runs?event=workflow_dispatch&head_sha=$H" --jq "[.workflow_runs[] | select(.id > $P)] | last | .id // empty"); [ -n "$R" ] && break; done; echo "$R $H"`
   Ждёшь здесь же, 15–25 минут: `timeout 3600 bash -c 'until [ "$(gh api repos/TDTL-projects/tradelab-orda/actions/runs/<R> --jq .status)" = completed ]; do sleep 60; done'` — `run_in_background`. `wait` «полный прогон <ветка>» не ставишь: Studio ждёт по нему `full.yml` и не дождётся.
   Зелёный — `conclusion: success` **и** задача «База: pgTAP и типы» не пропущена (`gh api $A/actions/runs/<R>/jobs --jq '.jobs[] | "\(.name): \(.conclusion)"'`).
2. **Все экраны** у себя: `pnpm build`, `pnpm test:e2e` без списка файлов. Среда не поднялась — так и пишешь, и это остановка с причиной «среда», а не зелёное.

Записи — как в `run-checks.md` («полный прогон … запущен», «… зелёный — <6 знаков>»), в итоге — обе части. Красное — починка PR в ветку волны, повтор упавшего и задетого. Перед следующей волной (`next-wave.md` п.5) хватает части 1.
