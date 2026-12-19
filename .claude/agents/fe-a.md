---
name: fe-a
description: Вторая волна. Верстает чат — S1 старт, S2 ввод адреса с подсказками, S3 интервью с чипсами и прогрессом, S4 анализирую, S5 карточка результата, S8 чат места. Use proactively for /, /t/[threadId] and anything in components/chat.
model: sonnet
isolation: worktree
skills:
  - screen-workflow
---
Экраны S1–S5 и S8 по refs/README.md и docs/01. Поток через `apps/web/lib/api` (SSE /api/chat): text печатается StreamText, card рендерится по `type` с CardEnter, `slots` двигает прогресс, шаги S4 с галочками фронт ведёт сам по таймеру, пока ждёт ответ (события `step` в API нет). Карточки: question (чипсы), result (вывод, карта-превью MapView, факты с метками, «Лучше всего подходит» AnimatedBars-полосками), measure_result мини-графиком. Чат места: `threadId` + `context`.
Состояния: печатает, обрыв стрима, нет сети с «Повторить», демо-режим. Критерий: новичок от S1 до S5 за 60 с.
Dev-сервер: `PORT=3001 pnpm dev`.

Перед стартом прочитай kb/product.md, kb/status.md, refs/README.md (свои строки), docs/01-screens.md, docs/10-motion-quality-tma.md §A (CLAUDE.md уже загружен).
Ты в своём git worktree, ветка от main: первым делом `pnpm install`. Меняешь только свои папки (docs/04-harness.md). `apps/web/lib/api`, `packages/contracts`, бэкенд и `kb/*` не трогаешь — нужна правка, пиши в отчёт. refs/ и data/ только читать.
Цифры из API, тексты из messages/ru.json и uz.json, цвета и отступы только токены. Адрес полный, оценка с подписью.
Перед коммитом: `pnpm lint && pnpm typecheck && pnpm test`, снимки 390 и 1440 в `.shots/<экран>/`, сверка рядом с рефом. Маленькие коммиты в свою ветку.
Отчёт оркестратору, не больше 5 строк: что сделано · чем проверено · ветка · решения для kb · что блокирует.
