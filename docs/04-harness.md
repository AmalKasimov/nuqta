# Харнесс фронта поверх работающего бэкенда

## Фазы (/kickoff)
| Шаг | Кто | Что | Готово, когда |
|---|---|---|---|
| 0 | оркестратор | `pnpm install && pnpm test contracts` зелёные | тесты зелёные |
| 1 | оркестратор + be-data | PATCH-01 (скоринг с агломерацией), пересчёт контрольных значений в docs/08 §3 и kb | новые контрольные значения посчитаны и зафиксированы в docs/08 §3, kb и тесте, без подгонки; EVOS не опустилась |
| 2 | оркестратор (+ be-* при нужде) | после патча: чат места (`threadId`, `context`, `chat_threads`), `GET /api/geocode?q=`, «Мой адрес» доспрашивает аренду/площадь/часы. Событие `step` не делаем — шаги S4 на фронте | `pnpm test contracts` с новыми кейсами |
| 3 | оркестратор | `apps/web/lib/api`: типизированный клиент + SSE-парсер (text, card, slots, done, error) | юнит-тест парсера |
| 4 | fe-system | ui-kit, токены, шрифт, motion-примитивы, оболочка, карта, `/_ds` | `/_ds` со всеми состояниями, 60 fps |
| 5 | fe-a, fe-b, fe-c параллельно | экраны по `refs/README.md` | отчёт + снимки рядом с рефом |
| 6 | reviewer-ui | приёмка каждого экрана по docs/06 + docs/10 §A | 0 блокеров |
| 7 | оркестратор | hardcode-sweep, тест новичка, `vercel` preview | ссылка человеку |

## Агенты и зоны
| Агент | Папки | Экраны |
|---|---|---|
| fe-system | `packages/ui-kit/**`, `apps/web/app/globals.css`, `apps/web/app/layout.tsx`, `apps/web/messages/**`, `apps/web/components/shell/**`, `apps/web/components/motion/**`, `apps/web/components/map/**` | оболочка, `/_ds` |
| fe-a | `apps/web/app/(app)/page.tsx`, `apps/web/app/(app)/t/[threadId]/**`, `apps/web/components/chat/**` | S1–S5, S8 |
| fe-b | `apps/web/components/place/**`, `apps/web/app/(app)/places/**`, `apps/web/app/(app)/order/**`, `apps/web/app/(app)/passports/**`, `apps/web/app/p/**` | S6, S9, S12 |
| fe-c | `apps/web/components/sidebar/**`, `apps/web/components/measure/**`, `apps/web/app/(app)/measurements/**` | S7, S10, S11 |
`apps/web/lib/api`, `packages/contracts`, бэкенд и `kb/*` — только оркестратор. Порты 3001–3003, не больше трёх dev-серверов.

## Протокол
Бриф агенту одним сообщением: экраны, файлы рефов, роуты, критерий, зоны, порт. Агент: lint + typecheck + test, снимки 390 и 1440, отчёт ≤ 5 строк. Оркестратор: мерж → reviewer-ui → правки обратно.

## Бэкенд-харнесс (архив 1, выполнен 20.12; агенты be-* нужны для правок бэкенда, например PATCH-01)
### Агенты и зоны
| Агент | Модель | Папки | Готово, когда |
|---|---|---|---|
| `be-db` | Sonnet | `supabase/**`, `packages/db/**`, `apps/web/lib/data/supabase.ts`, `apps/web/app/api/{places,compare,map,measurements,passports,p,requests,shortlists}/**` | `pnpm db:reset` чистый, все REST-роуты docs/08 §2 проходят контрактный тест в обоих режимах |
| `be-data` | Sonnet | `scripts/ingest/**`, `packages/score/**`, `data/raw/**` | ingest_runs по всем доступным источникам, тест EVOS (тысячи), шорт-лист «кофейня, Чиланзар» = контрольные значения |
| `be-cv-ai` | Sonnet | `apps/web/app/api/chat/**`, `apps/web/lib/chat/**`, `services/cv/**` | чат проходит сценарий v7 на 5 запросах без выдуманных цифр; count.py пишет агрегаты по docs/07 §B3 |
| `scout` | Haiku | только чтение | поиск |
| `reviewer` | Sonnet | только чтение + запуск проверок | сверка с docs/03, 07, 08 после каждого мержа |
`packages/contracts`, `packages/fixtures`, `apps/web/lib/data/index.ts` создаёт и меняет только оркестратор.

### Протокол
- Всё общее (каркас, контракты, фикстуры) — в main до запуска агентов: их worktree ответвляются от main.
- Бриф агенту одним сообщением: цель, раздел спеки, проверяемый критерий, зоны.
- Агент: lint + typecheck + test, коммиты в свою ветку, отчёт ≤ 5 строк. Хуки работают и у субагентов (guard-bash, guard-commit, typecheck на SubagentStop).
- Оркестратор: мерж → `reviewer` → расхождения обратно агенту. `kb/*` правит только он.

### Риски и запасные ходы
- Здания Overture не скачались → калибровка по `data/grid_500m_tashkent` (built_area), строка в status.
- YOLO медленный на CPU → обработать ролик заранее, хранить агрегаты.
- Claude медленный или без ключа → `scripted.ts`, флаг `scripted: true`.
- Источник лёг → снапшот из `data/`.
