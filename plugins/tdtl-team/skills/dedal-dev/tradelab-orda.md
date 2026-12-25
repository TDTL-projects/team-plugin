<!-- dedal-dev, файл по случаю: ядро и таблица «случай → файл» — SKILL.md. -->

# Задача Орды (tradelab-orda, T-1639)
Правила — `CLAUDE.md`, `docs/stop-list-rules.md` и `docs/guards.md` репозитория; архитектура — `docs/architecture/` в tl-pm-demo. Здесь — чем отличается от tradelab-app.
- **Режим** — «задача» или «волна». Быстрого нет: `fast-mode.mjs` здесь нет, ветку `claude/fast-…` CI не пропустит. Поэтому `lane.mjs` даёт полосу не ниже 2: вход, доступ и деньги в `src/` скрипт не видит, их называет ревьюер.
- **Метка** «автослияние» — после ревьюера без блокеров и зелёного CI на последнем коммите. `label-gate.mjs` здесь нет: сверь голову PR с коммитом ревьюера; метка — `gh api -X POST repos/TDTL-projects/tradelab-orda/issues/<N>/labels -f 'labels[]=автослияние' --jq '.[].name'`. Ожидание и «Не слил» — `merge.md`, «Слияние — меткой», с `repos/TDTL-projects/tradelab-orda`; `start.md` 4а — как для tradelab-app.
- **Вердикт** — когда его называет стоп-список: просьба — комментарий «Астерион, …» в задаче или `open_review` с `repo: tradelab-orda`; до метки.
- **Кнопка** — только секреты (Ф5). `request_approval`: `object_id` — «tradelab-orda PR N»: «PR N» без имени Studio читает как PR трекера; `object_version` — полный SHA головы.
- **Допуск** пересчитать — `gh api -X POST repos/TDTL-projects/tradelab-orda/actions/workflows/merge-gate.yml/dispatches -f ref=main -f 'inputs[pr]=<N>'`; после кнопки и вердикта Studio делает это сама.
- **PR волны** с правкой `db/` сценарий не сливает: после вердикта и допуска — «Слить не дали» (`merge.md`).
- Выкатки, о которой сообщают Studio, нет: «На приёмке» — при слиянии в `main`.
