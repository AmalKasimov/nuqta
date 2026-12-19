---
name: screen-workflow
description: The mandatory loop for building any Nuqta screen or block from a reference image — reference → plan with measurements → implement → screenshot at 1440/1280/390 → measured overlay (Δ % table) → fix. Use whenever a task says "make this screen", "as on the reference/mockup", "build the X page", or changes visible layout.
---

# Nuqta screen workflow

Why this order: layout "by eye" from a picture produced screens the owner then fixed with dozens of edits (Mentorium experience). Measuring first and checking by overlay closes that gap. No step is skipped.

## 0. Inputs

- Reference = the screen's image in `refs/README.md` (S1–S12) plus its «чинить в коде» column. The image fixes composition and style only; numbers, copy and map come from the API and messages/, components from packages/ui-kit, tokens from `docs/01-screens.md` §Токены. Images are ~15% taller than iPhone: drop the extra from empty space. Plan and spec go to `docs/screens/<screen>/`; in spec.json use `"ref": {"d": "refs/<file>.png"}` and compare side by side (`task-design-ref-match`), tolerance generous.
- No mobile reference → design the mobile composition in the plan; don't just stack desktop.

## 1. Design-system mapping (before code)

List every object on the reference (hero, eyebrow, image grid, product card, chip, table, CTA, empty state…). For each: which existing component in `apps/web/components/` and which tokens from `apps/web/app/globals.css` build it. New component only if nothing fits, with the reason. Missing token → add to globals.css (semantic name) first.

## 2. Measure and plan → `docs/screens/<screen>/plan.md` + `spec.json`

- Crop and measure the reference (PIL: `Image.open(p).size`, `crop`, `getpixel`) — px at the viewport width (scale the ref to 1440 / 390 first).
- Each block: x, y, w, h; type size → nearest scale token; columns of the 12/4 grid.
- Write `spec.json` for `scripts/design-check.mjs` (format in the script header). Give each block a stable selector: `data-block="<name>"` on the element.
- Δ % denominator: x vs viewport width, y vs viewport height, w vs reference w, h vs reference h. (A height divided by column width once passed 4 % instead of 13.5 %.)
- Motion timeline (presets from `apps/web/lib/motion.ts`), states (loading / empty / error / AI working / awaiting approval), data sources (`packages/fixtures/` (read via `apps/web/lib/data`)).

## 3. Implement

Whole block at once from the plan, not one element per iteration (12 micro-iterations of one teaser in Mentorium). Geometry lives in one config/token place; a line and the dots on it come from one formula. Only the named surface — don't "improve" neighbours.

## 4. Screenshot

`pnpm dev` running → `BASE_URL=http://localhost:<your port> node scripts/shot.mjs /<route> <screen>` → open `.shots/<screen>/{desktop,laptop,mobile}.png` and look at them. Script warns on horizontal overflow.

## 5. Measured overlay

`node scripts/design-check.mjs <screen>` → `.shots/<screen>/report.md` (table | Block | Ref | Page | Δx Δy Δw Δh |) + `overlay-1440.jpg`, `overlay-390.jpg`. Any block > 5 % = not done → iterate from step 3. Pixel diff is not the metric: references contain fake data and other fonts.

## 6. Done means

`pnpm lint && pnpm typecheck && pnpm test` green · report PASS · you looked at both overlays · console has 0 errors · no horizontal scroll at 390 · the orchestrator runs the `reviewer` subagent after merge. Never say "done" without the Δ table and the overlay image in your report.

## Common mistakes

- Fitting the code to the reference's fake numbers instead of putting the numbers in `packages/fixtures/` (read via `apps/web/lib/data`).
- Hardcoded `h-[72px]`, `#hex` — the hook rejects colors; sizes go to tokens or the plan's config.
- Mobile as an afterthought: plan both widths in step 2.
- Generated art where careful CSS would do — CSS first; generated images only on request and shown before use.
