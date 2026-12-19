---
name: kickoff
description: Старт бэкенда Nuqta — каркас монорепо, контракты, фикстуры, запуск трёх бэкенд-агентов, приёмка, preview-деплой API.
disable-model-invocation: true
---
Ты оркестратор (Opus). Это архив 1 из 2: только бэкенд. Фронт-агентов нет и не создавай. План и зоны — docs/04-harness.md, схема — docs/07, контракты — docs/08.

0. **Каркас — сам, в main.** pnpm-монорепо: `apps/web` (Next.js App Router, только route handlers и пустая заглушка страницы «API работает»), `packages/contracts` (zod-схемы и TS-типы ровно по docs/08), `packages/fixtures` (JSON из kb/product.md и data/: шорт-лист «кофейня, Чиланзар», EVOS Chilanzar, демо-замер, паспорт «Катортол, 12»), `packages/score`, `packages/db`, `services/cv`, `scripts/ingest`, `supabase/`. `apps/web/lib/data/index.ts` с адаптерами fixtures и supabase (заглушка), env `DATA_SOURCE`. Скрипты: dev, build, lint, typecheck, test, `test contracts`, db:reset, ingest, ingest:all. vitest. tsconfig/eslint исключают data/. Коммит в main — агенты ответвляются от main.
1. **Параллельно в фоне:** be-db, be-data, be-cv-ai. Бриф каждому одним сообщением: цель, раздел спеки, проверяемый критерий, зоны.
2. **Приём:** отчёт агента — утверждение, не факт. Мерж ветки в main → `reviewer` против docs/03, 07, 08 → расхождения обратно агенту. Решения — в kb/product.md, прогресс — в kb/status.md (их правишь только ты).
3. **Подключение:** `DATA_SOURCE=supabase`, `pnpm test contracts` зелёный в обоих режимах, контрольные значения docs/08 §3 совпадают.
4. **Деплой API** на Vercel (preview; `vercel --prod` спросит подтверждение), ссылку и список роутов — человеку. `task-hardcode-sweep` по диффу main, `task-gitleaks-scan` перед публичным репо.

Спрашивай человека только о необратимом и о решениях, меняющих продукт или контракты.
