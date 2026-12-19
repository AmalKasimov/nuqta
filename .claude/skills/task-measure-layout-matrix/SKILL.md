---
name: task-measure-layout-matrix
description: "Verify Platform layout alignment/overflow with a headless DOM-measure matrix (viewports × UI states) instead of eyeballing screenshots. Use for one-screen fit, bottom alignment, unexpected scrollbars."
allowed-tools:
  - Bash
  - Write
  - Read
---

# Task: Layout Measure Matrix (Platform frontend)

## When to use
Any "не ровно / вылезает / появился скролл" layout claim on Platform frontend.
Numbers beat screenshots: measure `getBoundingClientRect` bottoms + `scrollHeight`
across a viewport matrix and UI states (panel open/closed), then screenshot only
to confirm visually.

## Steps
1. Stack must be up: vite :3200, backend :8000 (`curl localhost:3200`, `curl localhost:8000/health`).
2. Write the script INTO `frontend/` (module resolution: `@playwright/test` resolves
   from frontend/node_modules — a scratchpad path fails with ERR_MODULE_NOT_FOUND).
   Name it `measure-tmp.mjs`, DELETE after (never commit).
3. Reuse the login from `frontend/scripts/ui-check.mjs` (API login with the e2e account from
   `frontend/e2e/fixtures/accounts.ts`, tokens into localStorage, consent pre-set).
4. Snap per viewport per state:
   ```js
   const r = el => el.getBoundingClientRect();
   // innerH vs document.documentElement.scrollHeight  → scroll present?
   // wrapper: bento.parentElement → style.zoom/height, rect.bottom, scrollHeight (local units!)
   // cards: [...bento.children].map(c => r(c).bottom)  → real card bottoms (section box can hide child overflow)
   // panel: document.getElementById("home-assistant-panel") — it is NOT a div (querySelectorAll("div") misses it)
   ```
5. Квадратные мониторы класса (PB-198): добавь `1024x768 1280x1024 1280x960` (в `ui-check` — `--viewports sq1024,sq1280,sq1280-960`,
   мышь без касаний). На 1024 колонка Дома/Профиля без острова наставника, от 1280 — с островом: это разные раскладки, мерь обе.
   Экраны ребёнка: `/`, `/projects/map`, `/homework`, `/profile`, `/chat`, `/notifications`, `/lesson/player?projectId=…&lessonId=…`.
   Мерь: `scrollWidth - innerWidth` (гориз. оверфлоу), `scrollHeight` документа, кнопки за краем окна, наложение кнопок, текст с `overflow:hidden`, у которого `scrollWidth > clientWidth`.
   Пустота: для карточки собери листья содержимого (текст, кнопки, значки; фон больше половины карточки не в счёт) и посчитай
   самую длинную вертикальную полосу без них; ≥ 30 % высоты и ≥ 100 px — «пустота» (PB-198: карта 32 %, остров наставника 142 px).
   Масштаб детского интерфейса (`--kid-z`, `data-kid-zoom` на `<html>`): `getBoundingClientRect` отдаёт экранные px, `clientHeight` — CSS px.
5b. Matrix: at least `1366x768 1405x753 1672x941 1873x920 2247x1104 2809x1507`
   × panel open/closed. Toggle close via lucide-x button inside panel; reopen via
   pill button (text match case-insensitively, CSS uppercases it).
6. Pass criteria: `panelBottom == max(cardBottoms) == wrapperBottom` and
   `scrollHeight == innerHeight` at every cell.
7. Cleanup: `rm frontend/measure-tmp.mjs`; screenshots + console check via `node frontend/scripts/ui-check.mjs /path`.

## Common mistakes
- Measuring only the section box: children overflow the box without moving it —
  always measure the deepest visible cards.
- Trusting one viewport: bugs appear only at narrow×short (zoom<1) or with the
  panel closed (wider column).
- Running from scratchpad dir (module resolution) or leaving the tmp script in git.
- Browser zoom stored per host in the Playwright profile (s242: `localhost` sat at 110 %,
  `innerWidth` 1309 for a 1440 viewport). Before every measurement assert
  `innerWidth === viewport width && devicePixelRatio === 1`; if not, open the same stand via
  `127.0.0.1` (default zoom) — but media and cookies are per host, so check playback on `localhost`.
- 401 console errors after many rapid runs = session churn, not a regression;
  re-run once before blaming the change.
