# Статус реализации (агенты обновляют после каждой задачи)

| Модуль | Статус | Реальные данные или снапшот | Кто | Заметки |
|---|---|---|---|---|
| Каркас монорепо | ✅ | — | оркестратор | lint, typecheck, test (86 vitest + 18 pytest), build зелёные |
| packages/contracts | ✅ | — | оркестратор | zod по docs/08 + docs/09 (слоты, `slots`-событие, вопрос с чипсами, `Fact.tag`) |
| packages/places (place-билдер) | ✅ | грид, районы, Overture places, банкоматы, камеры МВД, OLX аренда, население ячеек — из data/ | оркестратор | любой формат / район / адрес-точка, ru/uz, ориентиры в заголовках, факты 500 м, конкуренты 300/500 м, медиана аренды 1 км, метки фактов |
| packages/measure | ✅ | замер — синтетика (`demo: true`) | оркестратор | данные без языка → ru/uz; цены 69/99/158/429 (решение 20.12, вечер); «перемотать» заказ |
| packages/fixtures | ✅ | = живой расчёт places + measure | оркестратор | контроль docs/08 §3 в тесте |
| lib/data (fixtures) | ✅ | data/ | оркестратор | сессии в памяти процесса |
| lib/data (supabase) + REST | ✅ fixtures / ✅ локальный Postgres+PostgREST / ✅ Supabase cloud | места из data/, состояние в БД | оркестратор, be-db | миграция 9 (данные замера, точка паспорта, chat_messages); `scripts/local-supabase/up.sh` — 112 тестов в обоих режимах и e2e чата на prod-сборке; облако: проект `nuqta` (eu-central-1), 127/127 тестов против него, e2e на Vercel-превью (DATA_SOURCE=supabase): шорт-лист, заказ, перемотка, история в chat_messages |
| /api/chat | ✅ правила / ✅ live Claude / ✅ чат места (`threadId`) | живые данные | оркестратор | интервью docs/09: Haiku — слоты, реплики и вывод места; Sonnet — свободные вопросы с инструментами; Opus — `deep`. Проверено вживую локально и на Vercel-превью, ответы 2–4 с. Раздумья для коротких ответов выключены (иначе 5.5 съедает max_tokens) |
| ingest, калибровка, скоринг | ✅ / 🟡 запись в БД | 13 источников живьём, снапшоты в data/raw | be-data | `scripts/ingest/derive.ts` → points.json, `cell_population.py` → население ячеек |
| services/cv | ✅ | синтетика | be-cv-ai | 18 pytest |

## Известные ограничения (говорить пользователю)
- Прод: https://nuqta-backend.vercel.app открыт всем (DATA_SOURCE=supabase, живой Claude, база Supabase `nuqta`, eu-central-1). Deployment Protection — только на превью.
- Вёрстка vs рефы (20.12, `node scripts/design-check.mjs sN`, спеки `docs/screens/`): 6/12 PASS; остаток S4/S5/S6/S8/S10/S12 — длина текстов и число элементов из API, не вёрстка.
- Облачная база без сетки (grid_cells, cell_scores): карта и места считаются из data/; `scripts/cloud-seed.py` — сид для облака. MAP_FROM_DB=1 включает карту из БД, если сетку залить.
- Цифры замера камерой — синтетика (`demo: true`), реальный ролик не прогонялся.
- Население 500 м — дасиметрия по ячейкам грида (EVOS ≈ 9 547); модель по зданиям давала 10 345, полного слоя зданий района в репо нет.
- Скоринг конкуренции по PATCH-01: соседи считаются от центра ячейки, а факты карточки — от точки места; у закреплённых мест (EVOS) цифры могут слегка расходиться. В Overture мало кофеен, поэтому кластер кофеен почти везде слабый.
- Конкуренты считаются по категориям Overture: кофейня = cafe + coffee_shop, фастфуд = fast_food_restaurant + casual_eatery, аптека = pharmacy_and_drug_store, минимаркет = food_and_beverage_store + convenience_store. В Overture мало кофеен: у EVOS 0 в 500 м.
- Аренда: медиана OLX в 1 км (≥ 3 объявлений), координаты объявлений приблизительные, в выборке офисы и коммерция. Ячейки без данных об аренде проходят фильтр «аренда до $» с пометкой «Аренда рядом неизвестна».
- Формат «Салон красоты / Другое» не скорим: бот честно говорит и предлагает 4 формата.
- Карта: 923 из 2 522 ячеек без районной статистики не скорятся и не рисуются. Границы районов — выпуклая оболочка ячеек.
- Геокодер и подсказки адреса (`/api/geocode`) — Nominatim, на живом сервисе не проверены; лимит Nominatim 1 запрос/с, кэш на сервере в памяти процесса; не нашёл адрес — бот переспрашивает, координаты не выдумываются.
- `listPlaces` в supabase-режиме отдаёт заголовки на ru (как сохранены).
- CV: Ultralytics — AGPL (для продакшна RF-DETR, Apache). Весов классификатора марок машин и возраста/пола нет.
- Ingest пишет прогоны в data/raw/ingest_runs.jsonl, не в БД. Не сделаны A10 (гостиницы), A13 (OSM), A20 (праздники).
- Overture places — из CSV, без живой выгрузки S3. SIAT 3377 — республиканская таблица, по районам фолбэк на data/districts_tashkent.csv.
- Камер МВД 807 после дедупа (в docs — 833). Архив Open-Meteo отстаёт на ~5 дней.
- Веса lavash/pharmacy/minimarket — предложение be-data, не калибровались.

## Памятка для новой сессии (20.12.2026)
- Репо: https://github.com/AmalKasimov/nuqta-backend (private), ветка `main`.
- Прод: https://nuqta-backend.vercel.app — Vercel-проект `nuqta-backend` (root `apps/web`). Деплой: `vercel deploy --prod --yes` из корня (прод — только с «да» пользователя). Превью защищены, читать их: `vercel curl <url> --deployment <url>`.
- Supabase: проект `nuqta` (id `pibuqrlcewlrrosxqlzg`), миграции 1–13 применены через коннектор Supabase. Проект trustloop на паузе, не удалять. Облачный сид — `supabase/seed-cloud.sql` (без сетки).
- Ключи: локально в `.env.local` (не читать, только `set -a && . ./.env.local`), в Vercel — Production и Preview: `ANTHROPIC_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DATA_SOURCE=supabase`.
- Тесты: `pnpm test` (fixtures, 108), с облаком — `set -a && . ./.env.local && set +a && ANTHROPIC_API_KEY= pnpm test` (139), локальная БД — `eval "$(scripts/local-supabase/up.sh env)" && pnpm test` (134).
- Защита /api/chat: 1000 символов; 20 запросов/10 мин на cookie `nuqta_sid`, 300/10 мин на IP; дневной бюджет токенов `CHAT_DAILY_TOKEN_BUDGET` (3M) в `llm_usage_daily`, дальше — правила. RLS на всех таблицах, anon читает только открытые справочники.
- Лимит трат Anthropic: пользователь поставил месячный лимит в Claude Console (platform.claude.com/spending/spend-limits; дневного лимита там нет). Дневной лимит — наш `CHAT_DAILY_TOKEN_BUDGET` (меняется в env Vercel без правки кода).
- Фронт: CORS в API не настроен. Проще всего фронт класть в тот же Next-проект `apps/web` (один домен — cookie `nuqta_sid` и /api работают без CORS). Если фронт на другом домене — нужен CORS с конкретным origin и `Access-Control-Allow-Credentials`, а на фронте `credentials: "include"`.
- Бэкенд-сессия закрыта 20.12.2026. Дальше: архив 2 — фронт под docs/08, в новой сессии; стартовать с этой памятки и docs/08.

## Фронт: архив 2 накатан (20.12.2026)
Архив `nuqta-frontend-v2.zip` разложен в репо: `START-HERE.md`, `PRODUCT.md`, `PATCH-01-scoring.md`, docs/01, 06, 10, новые docs/04 и 09, `refs/` (S1–S12, looks-code для ui-kit), агенты fe-system, fe-a, fe-b, fe-c, reviewer-ui, UI-скиллы, `scripts/{shot,design-check,check-tokens}.mjs`. Бэкенд-правила из старых CLAUDE.md и docs/04 перенесены в новые версии (CLAUDE.md внизу, docs/04 раздел «Бэкенд-харнесс»). Старт — `/kickoff`.

Решено Амалем 20.12 (подробно kb/product.md «Решения»):
- PATCH-01 главнее: агломерация, старое «конкуренты всегда минус» отменено. Контрольные значения пересчитать и зафиксировать без подгонки (старые в PATCH-01 — C01530 76 / C01400 76 / C01466 75 / C01395 71 — и в репо — 72/72/71/70 — оба устареют). «Катартал, 12» — выдуманный адрес паспорта, лучшим не подгоняем.
- Режим по умолчанию — «Подобрать место».
- Шаги S4 «анализирую» — на фронте, без события `step`.

План /kickoff: 0 проверка ✅ → 1 PATCH-01 ✅ (итог — kb/product.md «Решения», EVOS 72 → 68) → 2 чат места + `GET /api/geocode` + «Мой адрес» ✅ (миграция 14 в облаке, 147 тестов против облака) → 3 клиент `lib/api` ✅ (`createApi`, SSE-парсер) → 4 fe-system ✅ → 5 fe-a/b/c ✅ (смержены, по две итерации) → приёмка оркестратором в браузере ✅ (S1→S5→S6→S9→S10→S8→S7, 390 и 1440) → hardcode-sweep ✅ → preview ✅ → прод ✅ 20.12 по «да» пользователя: https://nuqta-backend.vercel.app (фронт + API, облако + живой Claude).

Добавлено в API под экраны: `MeasurementDetail.placeId/verdict/incomeText`, `items[].placeId`, `areaLine` у места, тизера и паспорта, место демо-паспорта `katortol-12`. Бот говорит «оценка N из 100». Фронт: голосовой ввод браузера в Composer, «+» скрыт (нет действия), «Новая проверка» пересоздаёт экран.

Открыто по фронту: формат места в сайдбаре не показан (в тредах и тизерах нет формата); радиус на карте не рисуется (в API нет радиуса); `design-check` с таблицей Δ к рефам не прогонялся — сверка глазами; 60 fps под CPU ×4 не мерили.

Фронт, решения fe-system: `motion@15`; язык в cookie `nq_lang` (layout читает); воркер MapLibre 6 копируется в `public/maplibre` (`predev`/`prebuild`) и подключается `setWorkerUrl` — в Turbopack иначе падает; свои стили в `globals.css` только в `@layer`, иначе перебивают утилиты Tailwind; `/_ds` — rewrite на `app/ds`. Каркас экранов: группа `app/(app)` (ApiProvider, сессия `nq_sid` в localStorage, Drawer + Sidebar), URL только через `lib/app/routes.ts`, тексты по зонам `messages/{ru,uz}/{chat,place,measure}.json`.

Ещё открыто:
- Демо-замер в docs/01 (51 % женщин, 1 060/ч в пик, Cobalt 31 %, Spark 22 %, Nexia 12 %) — сверить с синтетикой бэкенда, правда за API.
- `refs/looks-code` — код до хакатона (looks): в `packages/ui-kit` только примитивы, с пометкой в README (п. 3a).
