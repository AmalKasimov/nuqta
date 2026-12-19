---
name: task-hardcode-sweep
description: "Hardcode hunt+fix sweep over changed code. Run ONCE on the final diff of a session or build, before the report (orchestrator, on the main diff before deploy; per-edit checks are done by the guard-hardcode hook): scans the diff for colors, untranslated strings, secrets, urls/ports, magic numbers, locale-placeholder copy; triages must-fix vs accepted-residual; fixes the fixable; re-verifies."
allowed-tools:
  - Bash
  - Grep
  - Read
  - Edit
---

# Task: Hardcode Sweep (hunt + fix)

## When to use
Once on the final diff of a session or build, before saying "готово" (CLAUDE.md
«Проверка перед готово»), and on explicit "проверь на хардкод". In an autopilot build the
orchestrator runs it in Phase 8 over the whole build diff; executors do not (audit 2026-09:
80 runs inside subagents, 10–25k tokens each, while colour is already gated by `pnpm test:unit`). This is the umbrella check; the per-class
`prevent-*` skills are its detail references — read them when a class hits.

## Scope
Default = **the diff only** (changed files), not the whole repo. Fast, surgical.
```bash
# changed vs main (or staged/unstaged if mid-task)
FILES=$(git diff --name-only main...HEAD; git diff --name-only; git diff --cached --name-only)
FILES=$(echo "$FILES" | sort -u | grep -vE '^(knowledge/|graphify-out/|docs/|.*\.(md|json|lock)$)')
echo "$FILES"
# GUARD 0 (s171): `git diff` НЕ ПОКАЗЫВАЕТ НОВЫЕ ФАЙЛЫ. Таск, заведший новый роутер,
# новую миграцию и три тестовых файла, при свипе по одному `git diff` даёт корпус
# ВДВОЕ меньше настоящего (1433 строки вместо 3231) и читается ложно-чистым.
# Untracked добавляй руками:
#   { git diff -- <dirs> | grep -E '^\+' | grep -v '^+++';
#     for f in $(git ls-files --others --exclude-standard | grep -E '^<dir>/'); do
#       sed 's/^/+/' "$f"; done; } > /tmp/sweep-added.txt
# Сверь число строк с масштабом работы: не сходится — корпус неполон.
# GUARD: empty corpus = vacuous sweep. If $FILES (or a diff dump you grep over)
# is empty, every class reads "0 hits" while checking NOTHING (s120: wrong git
# pathspec → empty dump → false-clean). Verify non-empty BEFORE counting:
[ -n "$FILES" ] || { echo "SWEEP ABORT: file list empty — fix the diff command"; }
# Deleted files stay in the diff name list → filter to what exists, else grep errors.
# zsh does NOT word-split unquoted $FILES (bash does). `grep -nE pat $FILES` in zsh
# passes the whole newline-joined list as ONE path → "No such file or directory"
# on a name that looks like every file concatenated (s123). Write the corpus to a
# file and feed it with xargs — works in both shells:
printf '%s\n' "$FILES" | while read f; do [ -f "$f" ] && echo "$f"; done > /tmp/sweep-files.txt
wc -l < /tmp/sweep-files.txt   # non-empty guard, again
# then per class:  xargs -a /tmp/sweep-files.txt grep -nE '<pattern>'
```
Full-tree sweep only on explicit request (then see `task-color-sweep` for colors).

## Grep ADDED LINES, not whole files
Grepping whole changed files reports **pre-existing** hardcode as if the diff
introduced it (s123: `App.tsx:1082 #13131f` flagged, but that line predates the
branch by months → wasted triage, and worse, invites "fixing" untouched code and
breaking rule 3 surgical-changes). Scope each class to added lines:
```bash
git diff main...HEAD -- <dirs> | grep -E '^\+' | grep -v '^+++' > /tmp/sweep-added.txt
grep -nE '<pattern>' /tmp/sweep-added.txt
```
Use the whole-file corpus only to answer "does this file already have the
discipline?" during triage (that's what decides must-fix vs accepted-residual).

## The 6 classes — grep each over $FILES

Run each; a hit is a candidate, not an automatic defect — triage in next step.

1. **Colors** (UI) → ref `prevent-hardcoded-colors`
   ```bash
   grep -nE '#[0-9a-fA-F]{3,8}\b|rgba?\(|(bg|text|border|from|to|via)-\[#' $FILES
   ```
   Allowed: `var(--theme-*)`, `var(--bg-*)`, neutral `#fff/#000`, font-size/spacing `text-[13px]`. Hex/rgba color value → fix.

2. **User-facing strings not via i18n**
   - Frontend: literal JSX text / `placeholder=`/`title=`/`defaultValue` with letters not wrapped in `t()`.
     ```bash
     grep -nE '>[^<>{}]*[A-Za-zА-Яа-я]{3,}[^<>{}]*<|defaultValue=|placeholder="[^"{]' $FILES
     ```
   - Backend: f-strings/literals with human text returned to a user (`detail=`, message bodies, labels sent to bot/email). RU literal that reaches a user → flag.

3. **Secrets / credentials** → ref `prevent-hardcoded-credentials`, `prevent-timing-unsafe-secret-compare`
   ```bash
   grep -nE '(password|secret|token|api[_-]?key|admin[_-]?key)\s*[:=]\s*["'\'']' $FILES
   ```
   Any literal secret value (not read from settings/env) → fix immediately (security).

4. **URLs / hosts / ports**
   ```bash
   grep -nE 'https?://[^"'\'' ]+|localhost|127\.0\.0\.1|:[0-9]{4,5}\b' $FILES
   ```
   Hardcoded base URL/host/port that should come from config → fix.

5. **Magic numbers** (limits/thresholds duplicated)
   ```bash
   # Trailing \b DROPS every number glued to a unit: `1600px`, `30s`, `64kb`,
   # `1024px` (s183 — a real duplicated `16 / 9` went unreported because the
   # sweep never printed the line holding `1600px`; caught by hand, and a
   # by-the-book sweep would have shipped it). CSS and Tailwind are made of
   # such numbers, so a frontend diff is exactly where the hole opens.
   grep -nE '(^|[^0-9A-Za-z_.])[0-9]{3,}' $FILES
   ```
   Same literal limit in ≥2 places (e.g. content-length `4000`) → extract a named
   constant. One-off declarative `Field(max_length=N)` is OK to inline.

   **Ratios and pairs count as one number.** `aspect-ratio: 16 / 9` in CSS and
   `calc(... * 16 / 9)` in a component are two copies of one fact, and neither
   digit trips a `{3,}` threshold. When a diff computes a layout against a value
   the stylesheet also declares, look for the declaration by name, not by regex:
   ```bash
   grep -rnE 'aspect-ratio|--[a-z-]*ratio' <style files>
   ```
   Fix by pointing both at one token (`var(--lp-hero-ratio)`), not by matching
   the numbers.

6. **Locale placeholder copy** → ref `prevent-untranslated-locale-copy`
   ```bash
   # for each new i18n namespace touched, compare uz/en subtree to ru
   ```
   uz/en value == ru verbatim → it's a stub. Track in backlog (do NOT machine-
   translate uz per project policy); never claim it as "translated".

7. **Invented fallback data** → ref `prevent-invented-fallback-data`
   ```bash
   grep -nE '\?\?\s*t\(|\?\?\s*["'\''`][^"'\''`]+["'\''`]|\|\|\s*[0-9]+\b|or [0-9]+\b' $FILES
   ```
   User-visible value fabricated when data is missing (fake default entity in i18n,
   made-up minutes/XP estimate, `or 10` inside a quantity aggregation, same fact
   rendered from two sources). Users call this "хардкод" too — a literal-only sweep
   misses it (session 94: 4 such instances survived a "0 must-fix" sweep). If data is
   absent → honest empty state, not a plausible sample.

## Triage (must-fix vs accepted-residual)
- **Must-fix now:** secrets (class 3); color/string hardcode in a surface that
  already has the discipline (the rest of that file/dir uses tokens/i18n);
  duplicated magic number; hardcoded url/port.
- **Accepted residual** (flag → backlog, don't fix): hardcode that is *consistent
  with an existing project decision* — e.g. the parent bot is entirely RU (no i18n
  framework), so a RU `sender_label` feeding it matches; uz stubs by policy.
  State the residual explicitly with WHY; silence = lying about coverage.

## Fix, then re-verify
- Colors → `var(--theme-*)`; strings → `t()` / config; secret → settings; magic
  → named constant. Match the file's existing idiom (rule 3, surgical).
- After fixing, re-run the relevant greps over $FILES — expect zero must-fix hits.
- Build gate: frontend `cd frontend && pnpm build`; backend `ast.parse` / pytest.

## Output
Report a table: class | hit count | fixed / accepted-residual(why) / backlog-ref.
Never report "clean" without having actually run the greps.

## Common mistakes
- Sweeping the whole repo when only a diff changed (slow, noise) — scope to $FILES.
- "Fixing" a neutral `#fff` or a `text-[13px]` size — those aren't color/string hardcode.
- Auto-translating uz placeholders — project policy is manual; backlog it.
- Calling RU-bot strings a bug without noting the bot has no i18n framework — say residual+WHY.
