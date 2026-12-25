<!-- dedal-dev, файл по случаю: ядро и таблица «случай → файл» — SKILL.md. -->

# Задача Орды (tradelab-orda, T-1639)
Правила — `CLAUDE.md`, `docs/stop-list-rules.md` и `docs/guards.md` репозитория; архитектура — `docs/architecture/` в tl-pm-demo. Здесь — чем отличается от tradelab-app.
- **Режим** — «задача» или «волна». Быстрого нет: `fast-mode.mjs` здесь нет, ветку `claude/fast-…` CI не пропустит. Поэтому `lane.mjs` даёт полосу не ниже 2: вход, доступ и деньги в `src/` скрипт не видит, их называет ревьюер.
- **База проверок.** PR в `main` — `bash scripts/stop-list.sh`; задача волны — `bash scripts/stop-list.sh origin/wave/<N>`, и дифф для `gate.mjs` от той же базы: против `main` новая таблица просит лишний вердикт.
- **Метка** «автослияние» — после ревьюера без блокеров и зелёного CI на последнем коммите. `label-gate.mjs` здесь нет: сверь голову PR с коммитом ревьюера; метка — `gh api -X POST repos/TDTL-projects/tradelab-orda/issues/<N>/labels -f 'labels[]=автослияние' --jq '.[].name'`. Ожидание и «Не слил» — `merge.md`, «Слияние — меткой», с `repos/TDTL-projects/tradelab-orda`; `start.md` 4а — как для tradelab-app.
- **Ветка отстала**: метку снимает сценарий. `gh api -X PUT repos/TDTL-projects/tradelab-orda/pulls/<N>/update-branch` (конфликт — исполнителю), конец CI, метка снова. Голова — merge-коммит GitHub, его первый родитель — коммит ревьюера: ревьюер второй раз не нужен. Вердикт, если он требовался, нужен на новую голову: переноса, как в tl-pm-demo, у допуска Орды нет.
- **Вердикт** — когда его называет стоп-список. Проверку Астериона заводит сам допуск, на каждую новую голову открытого PR, поэтому PR открываешь готовым; не завёл — `open_review` с `repo: tradelab-orda` (полный SHA головы). Комментарий в задаче допуску не подходит: ему нужен `review_verdict` на этот коммит. Метка — после вердикта.
- **Кнопка** — сама программа называет только секреты (Ф5); Ф1 или Ф7 может попросить Астерион, и допуск её ждёт. `request_approval`: `object_id` — «tradelab-orda PR N»: «PR N» без имени Studio читает как PR трекера; `object_version` — полный SHA головы.
- **Допуск** пересчитать — `gh api -X POST repos/TDTL-projects/tradelab-orda/actions/workflows/merge-gate.yml/dispatches -f ref=main -f 'inputs[pr]=<N>'`; после кнопки и вердикта Studio делает это сама.
- **Сценарий не сливает** — после вердикта и допуска «Слить не дали» (`merge.md`): PR волны в `main` с замками задач, правками проверок или `db/` (то есть почти любой); PR с `.github/workflows/`; секреты.
- Выкатки, о которой сообщают Studio, нет: «На приёмке» — при слиянии в `main`.
