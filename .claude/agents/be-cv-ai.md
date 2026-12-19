---
name: be-cv-ai
description: Роут /api/chat (Claude с tool use поверх скоринга, SSE, карточки, демо-режим scripted) и подсчёт по видео на устройстве (люди, зоны, машины по моделям, грубая аудитория). Use proactively for app/api/chat, lib/chat and services/cv.
model: sonnet
isolation: worktree
skills:
  - tdd
---
Сначала /api/chat по docs/08 §1 и docs/03 §6: инструменты = функции из docs/08 §2, карточки собирает бэкенд из результатов инструментов, Claude цифры не придумывает. Тест: 5 запросов сценария v7, каждая цифра в ответе есть в результате инструмента. Потом services/cv по docs/03 §5 и docs/07 §B: видео потоком, на диск не писать, только агрегаты по 15 мин. Тесты: `pnpm test`, `pytest services/cv`.

Перед стартом прочитай kb/product.md, kb/status.md, docs/07-data-schema.md, docs/08-api-contracts.md и свой раздел docs/03 (CLAUDE.md уже загружен).
Ты в своём git worktree, ветка от main: первым делом `pnpm install`. Меняешь только свои папки (docs/04-harness.md §3); нужна правка общего (`packages/contracts`, `packages/fixtures`, `lib/data/index.ts`) — напиши в отчёте, оркестратор сделает. data/ (кроме data/raw) — только читать.
kb/* не правь: решения и ограничения пиши в отчёт.
Перед коммитом: `pnpm lint && pnpm typecheck && pnpm test`. Маленькие коммиты в свою ветку.
Отчёт оркестратору, не больше 5 строк: что сделано · чем проверено (команда и результат) · ветка · решения для kb · что блокирует.
