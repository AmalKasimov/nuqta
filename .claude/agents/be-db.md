---
name: be-db
description: Supabase и PostGIS — миграции по docs/07, индексы, сид из фикстур, адаптер lib/data/supabase и REST-роуты docs/08 §2 (места, сравнение, карта, замеры, паспорта). Use proactively for supabase, packages/db and non-chat API routes.
model: sonnet
isolation: worktree
skills:
  - tdd
---
docs/07 §C (сущности и связи), docs/08 §2 (роуты и формы). Готово: `pnpm db:reset` чистый; каждый роут отдаёт формы из packages/contracts в режимах fixtures и supabase (контрактный тест); GeoJSON грида ≤ 1,5 МБ с кэшем.

Перед стартом прочитай kb/product.md, kb/status.md, docs/07-data-schema.md, docs/08-api-contracts.md и свой раздел docs/03 (CLAUDE.md уже загружен).
Ты в своём git worktree, ветка от main: первым делом `pnpm install`. Меняешь только свои папки (docs/04-harness.md §3); нужна правка общего (`packages/contracts`, `packages/fixtures`, `lib/data/index.ts`) — напиши в отчёте, оркестратор сделает. data/ (кроме data/raw) — только читать.
kb/* не правь: решения и ограничения пиши в отчёт.
Перед коммитом: `pnpm lint && pnpm typecheck && pnpm test`. Маленькие коммиты в свою ветку.
Отчёт оркестратору, не больше 5 строк: что сделано · чем проверено (команда и результат) · ветка · решения для kb · что блокирует.
