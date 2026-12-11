# T-1307 — спека

Зерно — `seed.md`. Один PR в team-plugin, правки текстов навыков и CI.

## Что меняется
0. **Место в бюджете чтения dedal-dev** (`test_t1140_split.mjs`, 73 770 байт — потолок не трогаем). Шапка-комментарий файлов навыка (`<!-- Часть навыка dedal-dev; ядро — … -->`) короче: убран пересказ разделов ядра в скобках, правило «раздел «ниже»/«выше», которого здесь нет, — по таблице ядра» осталось. Правила не теряются.
1. **Общие файлы с открытыми PR** — `take-task/steps.md` п.1 (одно место для обеих линий): до записи «запуск начат» «Затрагивает» зерна (у задачи волны TradeLab — её строки техпроекта) сравнивается с файлами открытых PR в ту же базу (`gh api …/pulls?state=open&base=<база>`, `…/pulls/<N>/files`); общий файл — следующая задача без пересечения или конец запуска. п.2: ветка от свежей базы (`git fetch origin`). Дедал — «Ранний выход» `start.md` п.5 называет эту причину ссылкой на `steps.md` п.1.
2. **Один пуш** — `take-task/steps.md` п.7: ветка уходит в GitHub один раз, когда готовы спека, тесты, код, проверки у себя и итог ревьюера; правки по ревьюеру и проверяющему после PR — одним пушем. п.3 больше не пушит «Спека и тесты» (кроме остановки ТД+XP «правка проверок вне зерна» — Мунину нужна ветка). Ссылки: `dedal-dev/task.md` п.6, п.10; `wave.md` п.9; `fast.md` п.7; агент `dev-executor` не пушит.
3. **Очередь после запуска** — диспетчер уже это делает (`tl-pm-demo` `supabase/functions/dispatcher/dedal.ts`, шаг 4: Дедал свободен — повод `queue` по первой готовой задаче «К разработке», ключ — задача и версия, занятого придерживает и повторит). В `start.md` «Короткий запуск» — одна строка об этом, без своего правила.
4. **Версия plugin.json при слиянии** — Claude Code обновляет плагин, только когда меняется вычисленная версия: `version` из `plugin.json`, затем из записи маркетплейса (code.claude.com/docs/en/plugins/loading, «Versions and updates»; host-marketplace «Release a new version»). Новый `.github/workflows/version.yml`: push в `main` с изменениями `plugins/tdtl-team/**` (кроме самого `plugin.json`), версия в диапазоне push не выросла — +1 к последней цифре, коммит ботом `github-actions[bot]` с `GITHUB_TOKEN` (`contents: write` на задании; `main` не защищён, секрет не нужен). От цикла: коммит с `GITHUB_TOKEN` не запускает workflow; ещё условие на автора. Очередь — `concurrency` без отмены; push с повтором после `pull --rebase`. PR задачи версию не трогает: `CLAUDE.md` («Как править»), README.

## Готово, когда
- AC-1: `take-task/steps.md` п.1 — правило «Общие файлы с открытыми PR» (`pulls?state=open&base=<база>`, `pulls/<N>/files`, следующая без пересечения или конец запуска).
- AC-2: `take-task/steps.md` п.2 — ветка от свежей базы (`git fetch origin`).
- AC-3: `dedal-dev/start.md` «Ранний выход» — общий файл с открытым PR, ссылка на `take-task/steps.md`, п.1.
- AC-4: `take-task/steps.md` п.7 — «Один пуш»; п.3 не пушит «Спека и тесты» (кроме остановки ТД+XP).
- AC-5: `dedal-dev/task.md` п.6, п.10, `wave.md`, `fast.md`, агент `dev-executor` — без отдельных пушей.
- AC-6: `dedal-dev/start.md` «Короткий запуск» — очередь после запуска у диспетчера (повод `queue`), одной строкой.
- AC-7: `.github/workflows/version.yml` поднимает версию при слиянии; `CLAUDE.md` и `README.md` — PR версию не трогает.
- Бюджет `test_t1140_split.mjs` зелёный при прежнем потолке; все тесты плагина зелёные.

## Файлы
`plugins/tdtl-team/skills/take-task/steps.md`; `plugins/tdtl-team/skills/dedal-dev/` (`start.md`, `task.md`, `wave.md`, `fast.md`; шапка в `cost.md`, `create.md`, `merge.md`, `roles.md`, `run-checks.md`, `tracker.md`); `plugins/tdtl-team/agents/dev-executor.md`; `.github/workflows/version.yml`; `CLAUDE.md`; `README.md`.

## Проверки
Новые: `skills/dedal-dev/scripts/test_t1307_skill.mjs` (тексты пп.1–4, файл workflow). Прежние проверки не меняются; бюджет `test_t1140_split.mjs` — тот же потолок.

## Развилки
- п.4: вместо workflow можно убрать `version` из `plugin.json` совсем (тогда версия — SHA коммита), но запись Дедала «tdtl-team <версия>» берёт её из `plugin.json` — оставили номер и подъём ботом.
