# T-1594: факты и замечания проверяющего (шагу «спека и тесты» и исполнителю)

## Астерион «к сведению» (версии 3 и 4) — готовый текст главнее спорной строки зерна
1. AC-6: «лишняя» строка — та, что по AC-3 печататься не должна. Подпавшие под AC-2, но не названные в таблице, перечислить отдельно с причиной.
2. Замок коммитит агент `spec-tests`: ссылку на команду в `agents/spec-tests.md` поставить рядом с «Типы — до замка».
3. Запрос читать из самого файла; дифф — только чтобы знать, какие строки добавлены.
4. Ожидание не искать только в той же строке: иначе пропадут T-1802 и T-1769.
5. AC-3 и AC-5: сравнение до и после команда не печатает; условие «в одной сделке, без параллельных тестов» смотрит ревьюер.
6. Файл из замка, которого нет, — ненулевой код. Сколько просмотрено и что не разобрано — в выводе.
7. `own-rows.mjs` не зовёт внешних команд, сети и не удаляет: вход — файлами, как у `gate.mjs`.
8. `spec-tests.md`, `reviewer.md`, `short-checks.md` читают прежние тесты плагина: дописывать, прежние слова не менять.

## Случаи до исправления — настоящие строки (сверены с кодом на коммитах «До»)
- T-1653, `db/process/matrix.stop.sql:21`: `select is((select array[count(*), count(*) filter (where …)] from public.outbox where kind = 'case.stopped'), array[3, 0]::bigint[], '…')`.
- T-1657, `db/order/matrix.sql:159`: `array_agg(…) from public.operations where operation ~ '^order[_.]' or operation = 'fact.confirm'`, сверка с `array[…]`. Поимённое имя через `or` с началом имени отбор своим не делает.
- T-1651, `db/document/matrix.sql:55`: `array(select … from public.operations where operation ~ '^(document|share_list)' or operation in (…) order by …)`, сверка с `array[…]`.
- T-1659, `db/invite/matrix.claims.sql:24`: `array(select operation from public.operations where without_company and handler_fn !~ '[0-9]' order by operation)`.
- T-1665, `db/money/matrix.strangers.sql:44`: `(select count(*)::text from public.operations where operation ~ '^(invoice|…)\.' or operation in (…))` внутри длинного `select is(array(…) || (…), …)`; ожидание — `array_fill(…) || array['12']`.
- T-1802, `e2e/documents/any-documents-rebuild.spec.ts`: SQL в шаблонной строке TypeScript в начале файла, `string_agg(…) from pg_policies where schemaname = 'storage'` и `… from pg_trigger where tgrelid = 'storage.objects'::regclass and tgname like 'tl%'`; ожидание — в `toEqual([...])` тридцатью строками ниже.
- T-1585, `supabase/functions/mcp/t1585_kinds_2.test.ts`, T-1769, `scripts/t1769_gate_fields.test.ts` — чистый TypeScript, запроса нет: список берётся из модуля или файла.
- T-1645 — сравнение до и после, не печатать. T-1670 — счёт внутри функции, по тексту не видно.

## Папка опыта AC-6 (вне репозитория, только у этого запуска)
`$EXP` — `/tmp/claude-0/-home-user/5a9a61dc-051c-584a-b753-d03e01c44820/scratchpad/exp`; по каждой задаче `T-xxxx/`: `root/` — дерево репозитория на коммите «До», `diff` — `git diff --no-renames <база> <До>`, `locks` — пути замков задачи (от `root/`). Чужие репозитории закрыты для CI, поэтому числа опыта — прогон у себя, в описание PR и в спеку; в тест плагина идут строки случаев, без чужих файлов целиком.
