# Харнесс бэкенда: Opus оркестрирует, 3 Sonnet-агента параллельно

Машина: MacBook Pro M4, 16 ГБ. Главная сессия — **Opus** (оркестратор: каркас, контракты, раздача задач, мерж, приёмка). Рабочие агенты — **Sonnet**, каждый в своём worktree (`isolation: worktree`, ветка от main). Поиск — `scout` (Haiku). Приёмка — `reviewer` (только чтение, сверка со спекой).

## 1. Подготовка (Амаль, 10 мин)
1. Распаковать, папку `nuqta/` сделать корнем нового репо: `git init`, первый коммит — docs/kb/.claude/data (без кода).
2. Supabase: проект, расширения `postgis`, `pg_trgm` (h3-pg если есть). `.env.local` по `.env.example` (ключи Supabase и Anthropic).
3. Python 3.11: `uv venv && uv pip install ultralytics duckdb pyarrow shapely h3 supabase osmium` (оркестратор сделает сам).
4. Снять демо-ролик у входа (10–20 мин, телефон на штативе) → `services/cv/samples/demo.mp4`. Нет ролика — замер на синтетике с флагом `demo: true`.
5. `claude --model opus` → `/kickoff`.

## 2. Фазы
| Время | Оркестратор | be-db | be-data | be-cv-ai |
|---|---|---|---|---|
| 0:00–0:20 | Каркас монорепо, `packages/contracts` (zod по docs/08), фикстуры, `lib/data` с двумя адаптерами, коммит в main | — | — | — |
| 0:20–1:30 | Мерж, ревью | миграции по docs/07 §C, PostGIS-индексы, RLS-заготовка, сид из фикстур, адаптер supabase, роуты REST docs/08 §2 | ingest A1–A20 (снапшоты в data/raw), калибровка населения, грид и `address_context`, скоринг под 4 формата | `/api/chat`: инструменты, сборка карточек, SSE, `scripted.ts`; затем `services/cv` |
| 1:30–3:00 | Переключение `DATA_SOURCE=supabase`, контрактный тест, reviewer | роуты карты (GeoJSON, кэш), паспорт | контрольные значения docs/08 §3, предупреждения калибровки | CV: люди, зоны, машины по моделям, грубая аудитория, калибровка → `agg_15m` |
| 3:00+ | Деплой API на Vercel (preview), kb/status.md, ссылка человеку | — | — | — |

## 3. Агенты и зоны
| Агент | Модель | Папки | Готово, когда |
|---|---|---|---|
| `be-db` | Sonnet | `supabase/**`, `packages/db/**`, `apps/web/lib/data/supabase.ts`, `apps/web/app/api/{places,compare,map,measurements,passports,p,requests,shortlists}/**` | `pnpm db:reset` чистый, все REST-роуты docs/08 §2 проходят контрактный тест в обоих режимах |
| `be-data` | Sonnet | `scripts/ingest/**`, `packages/score/**`, `data/raw/**` | ingest_runs по всем доступным источникам, тест EVOS (тысячи), шорт-лист «кофейня, Чиланзар» = контрольные значения |
| `be-cv-ai` | Sonnet | `apps/web/app/api/chat/**`, `apps/web/lib/chat/**`, `services/cv/**` | чат проходит сценарий v7 на 5 запросах без выдуманных цифр; count.py пишет агрегаты по docs/07 §B3 |
| `scout` | Haiku | только чтение | поиск |
| `reviewer` | Sonnet | только чтение + запуск проверок | сверка с docs/03, 07, 08 после каждого мержа |
`packages/contracts`, `packages/fixtures`, `apps/web/lib/data/index.ts` создаёт и меняет только оркестратор.

## 4. Протокол
- Всё общее (каркас, контракты, фикстуры) — в main до запуска агентов: их worktree ответвляются от main.
- Бриф агенту одним сообщением: цель, раздел спеки, проверяемый критерий, зоны.
- Агент: lint + typecheck + test, коммиты в свою ветку, отчёт ≤ 5 строк. Хуки работают и у субагентов (guard-bash, guard-commit, typecheck на SubagentStop).
- Оркестратор: мерж → `reviewer` → расхождения обратно агенту. `kb/*` правит только он.
- Фронт-агентов в этом архиве нет. Фронт придёт вторым архивом и подключится к `docs/08` без изменений бэкенда.

## 5. Риски и запасные ходы
- Здания Overture не скачались → калибровка по `data/grid_500m_tashkent` (built_area), строка в status.
- YOLO медленный на CPU → обработать ролик заранее, хранить агрегаты.
- Claude медленный или без ключа → `scripted.ts`, флаг `scripted: true`.
- Источник лёг → снапшот из `data/`.
