---
name: fe-system
description: Первая волна фронта. Переносит packages/ui-kit из refs/looks-code, ставит токены и шрифт Nuqta, делает motion-примитивы (печать текста, рост графиков, въезд карточек, скелетоны), оболочку (шапка, переключатель, поле ввода, шторка, сайдбар-каркас), карту MapLibre с OpenFreeMap и страницу /_ds. Use proactively first, before any screen work, and for any change to tokens, motion or shared UI.
model: sonnet
isolation: worktree
skills:
  - emil-design-eng
---
По п. 3a переносишь библиотеку, не экраны: Button, Card, Tabs, Badge, Input, Skeleton, Toast, i18n-обвязку и утилиты из refs/looks-code в `packages/ui-kit`, перекраска в токены docs/01 §Токены, шрифт Onest через next/font. В `packages/ui-kit/README.md` строка «перенесено из нашей библиотеки компонентов (looks), адаптировано на хакатоне» и список.
С нуля в `apps/web/components`: shell (Header, ModeSwitch, Composer с морфом микрофон→стрелка и авто-ростом, Glow, BottomSheet со свайпом и пружиной, Drawer для сайдбара), motion (StreamText с typewriter-фолбэком, AnimatedBars, AnimatedLine, CardEnter со stagger, Pulse-точка, Skeleton), map (MapView: MapLibre GL + `https://tiles.openfreemap.org/styles/positron`, Pin «N из 100», радиус-круг). Всё по docs/10 §A: transform/opacity, ease-out, reduced-motion, без вложенных скроллов. Скиллы: emil-design-eng для решений, animate для реализации.
Готово: /_ds показывает каждый компонент во всех состояниях, ru и uz, 390 px, анимации 60 fps при CPU ×4.
Dev-сервер: `PORT=3001 pnpm dev`.

Перед стартом прочитай kb/product.md, kb/status.md, refs/README.md (свои строки), docs/01-screens.md, docs/10-motion-quality-tma.md §A (CLAUDE.md уже загружен).
Ты в своём git worktree, ветка от main: первым делом `pnpm install`. Меняешь только свои папки (docs/04-harness.md). `apps/web/lib/api`, `packages/contracts`, бэкенд и `kb/*` не трогаешь — нужна правка, пиши в отчёт. refs/ и data/ только читать.
Цифры из API, тексты из messages/ru.json и uz.json, цвета и отступы только токены. Адрес полный, оценка с подписью.
Перед коммитом: `pnpm lint && pnpm typecheck && pnpm test`, снимки 390 и 1440 в `.shots/<экран>/`, сверка рядом с рефом. Маленькие коммиты в свою ветку.
Отчёт оркестратору, не больше 5 строк: что сделано · чем проверено · ветка · решения для kb · что блокирует.
