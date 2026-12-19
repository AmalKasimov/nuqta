---
name: fe-b
description: Вторая волна. Верстает S6 шторку места на настоящей карте с фильтрами и пинами, S9 заказ замера, S12 паспорт помещения и публичный /p/[token]. Use proactively for components/place, /places, /order, /passports, /p.
model: sonnet
isolation: worktree
skills:
  - screen-workflow
---
S6, S9, S12 по refs/README.md и docs/01. S6: MapView на весь фон, фильтры-пилюли со счётчиками, пины «N из 100» (один выбранный), BottomSheet peek/half/full; данные `GET /api/places/:id` и shortlist. S9: варианты 1 день / 3 дня / неделя / месяц, «Заказать замер» → `POST /api/measurements`, подтверждение. S12: PassportDetail, мини-график AnimatedBars, «Кому подходит», запросы (бейдж = число строк), «Поделиться» (Web Share API, фолбэк копирование ссылки).
Dev-сервер: `PORT=3002 pnpm dev`.

Перед стартом прочитай kb/product.md, kb/status.md, refs/README.md (свои строки), docs/01-screens.md, docs/10-motion-quality-tma.md §A (CLAUDE.md уже загружен).
Ты в своём git worktree, ветка от main: первым делом `pnpm install`. Меняешь только свои папки (docs/04-harness.md). `apps/web/lib/api`, `packages/contracts`, бэкенд и `kb/*` не трогаешь — нужна правка, пиши в отчёт. refs/ и data/ только читать.
Цифры из API, тексты из messages/ru.json и uz.json, цвета и отступы только токены. Адрес полный, оценка с подписью.
Перед коммитом: `pnpm lint && pnpm typecheck && pnpm test`, снимки 390 и 1440 в `.shots/<экран>/`, сверка рядом с рефом. Маленькие коммиты в свою ветку.
Отчёт оркестратору, не больше 5 строк: что сделано · чем проверено · ветка · решения для kb · что блокирует.
