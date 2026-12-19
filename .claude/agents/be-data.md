---
name: be-data
description: Загрузка 20 открытых источников (docs/07 §A) со снапшотами, калибровка населения, грид и address_context, скоринг под 4 формата. Use proactively for scripts/ingest, packages/score, population and scoring.
model: sonnet
isolation: worktree
skills:
  - tdd
---
docs/03 §2–4 и docs/07 §A. Каждый ingest пишет снапшот в data/raw/<source>/<дата> и строку в ingest_runs; источник лёг — берёшь снапшот. Обязательные тесты: население в 500 м у EVOS Chilanzar — тысячи, не ~600; шорт-лист «кофейня, Чиланзар» совпадает с контрольными значениями docs/08 §3.

Перед стартом прочитай kb/product.md, kb/status.md, docs/07-data-schema.md, docs/08-api-contracts.md и свой раздел docs/03 (CLAUDE.md уже загружен).
Ты в своём git worktree, ветка от main: первым делом `pnpm install`. Меняешь только свои папки (docs/04-harness.md §3); нужна правка общего (`packages/contracts`, `packages/fixtures`, `lib/data/index.ts`) — напиши в отчёте, оркестратор сделает. data/ (кроме data/raw) — только читать.
kb/* не правь: решения и ограничения пиши в отчёт.
Перед коммитом: `pnpm lint && pnpm typecheck && pnpm test`. Маленькие коммиты в свою ветку.
Отчёт оркестратору, не больше 5 строк: что сделано · чем проверено (команда и результат) · ветка · решения для kb · что блокирует.
