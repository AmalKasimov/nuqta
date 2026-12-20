# Nuqta

Хакатон Open Data, сдача 20.12.2026 13:00. Продукт: малый бизнес проверяет место до аренды. Чат на открытых данных даёт оценку, камера у двери измеряет реальный поток. Всё пишется на хакатоне (п. 3a, 10b): чужой и заранее написанный код — только открытые библиотеки и инструменты; `packages/ui-kit` — свой, написан с нуля. Экраны из `refs/` не копировать, это картинки-цели.

## Что строим (фронт поверх готового бэкенда)
Чат-интервью вместо анкеты → «анализирую» → карточка результата → шторка места на карте → чат места → заказ замера → результат замера → детальная аналитика. Сайдбар = список мест (по диалогу на место). Арендодатель: паспорт помещения. Карта экранов и правки: `refs/README.md`. Поведение: `docs/01-screens.md`, `docs/09-chat-interview.md`. Качество движения: `docs/10-motion-quality-tma.md` §A, обязательно.

## Как проверять
- `pnpm lint` · `pnpm typecheck` · `pnpm test` · контракты `pnpm test contracts`
- Экран: `PORT=300N pnpm dev` → `BASE_URL=http://localhost:300N node scripts/shot.mjs /<route> <screen>` → сравнить рядом с `refs/<sN>/*.png` (скилл `task-design-ref-match`).
- Без ключа Anthropic чат идёт в демо-режиме тем же форматом событий.
- Новый worktree: сначала `pnpm install`.

## Правила
- Цифры только из API (`apps/web/lib/api`, типы `packages/contracts`), один источник: одна величина везде одинакова. Тексты в `apps/web/messages/{ru,uz}.json`. Цвета и отступы из токенов (docs/01 §Токены).
- Адрес всегда полный: «ул. Катартал, 12» + «Чиланзарский р-н, Ташкент». Оценка только с подписью: «Оценка 76 из 100».
- Карта настоящая: MapLibre GL + OpenFreeMap (`https://tiles.openfreemap.org/styles/positron`), без ключей.
- Модели: `claude-haiku-5-5` — всё (слоты, ответы, продажи, фото); `claude-sonnet-5-5` — только глубокий режим `deep` (Opus убран 20.12). Ключи только в env.
- `kb/*` правит только оркестратор. Прод — автодеплой Vercel из `main` (решение 20.12): каждый пуш в main сразу на проде, поэтому в main только то, что прошло lint, typecheck и test. Ручной `vercel --prod` — только с явного «ок» человека.

## Скиллы (подхватываются сами)
Экран по рефу → `screen-workflow` + `task-design-ref-match`. Анимация → `animate` + `emil-design-eng`. Полировка, аудит → `impeccable` (контекст в `PRODUCT.md`). Вкус вёрстки → `design-taste-frontend`. Вёрстка без переполнений → `task-measure-layout-matrix`. Финал → `task-hardcode-sweep`, `task-gitleaks-scan`. Старт фронта → `/kickoff`.

## Бэкенд (правила из архива 1, не терять)
- Схема данных `docs/07-data-schema.md` (главнее docs/03 §1). Контракты `docs/08` + `packages/contracts`, меняет только оркестратор.
- Каждое число наружу = `Fact` с источником и датой. Claude цифры не придумывает, карточки собирает бэкенд. Промпты в `apps/web/lib/chat/prompts/`.
- `DATA_SOURCE=fixtures|supabase` отдают одинаковые формы. БД `pnpm db:reset`, слои `pnpm ingest:all`, CV `pytest services/cv`.
- Население: дасиметрия по районам; 500 м у EVOS Chilanzar = тысячи, ~600 = старая ошибка.
- Камера: видео на диск не пишется, лица и номера не хранятся, только агрегаты по 15 мин (docs/07 §B).
- Источник лёг: снапшот из `data/` + строка в «Известные ограничения» kb/status.md.
- Claude API: `claude-haiku-5-5` (слоты, вердикт, свободные вопросы, продажи, фото), `claude-sonnet-5-5` (`deep`, вместо Opus с 20.12). Промпты — `apps/web/lib/chat/prompts/`.
- Роут чата руками: `pnpm dev` → `curl -N -X POST localhost:3000/api/chat -H 'content-type: application/json' -d '{"sessionId":"<uuid>","message":"кофейня на Чиланзаре до $10k"}'`.
- Прод, Supabase, ключи, лимиты чата, тесты против облака — памятка в конце `kb/status.md`. Фронт кладём в тот же `apps/web` (один домен: cookie `nuqta_sid` и /api без CORS).
- Правила с числами → `tdd`, сломалось → `diagnosing-bugs`, большая задача → `implement`. Перед публичным репо → `task-gitleaks-scan`.
