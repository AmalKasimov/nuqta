---
name: task-gitleaks-scan
description: "Secret-scan git history with gitleaks: install binary, scan repos, triage real vs example vs masked. Use before opening a repo public, before deploy or making the repo public, or on 'проверь секреты' request."
allowed-tools:
  - Bash
---

# Task: gitleaks secret scan + triage

## When to use
Before making any repo public (R-REPO showcase), after a suspected leak, or
periodic hygiene. Reference run: R0 s112 (4 repos, 128 hits, 1 real).

## Steps
1. Install to scratchpad (not system):
   ```bash
   curl -sL -o gitleaks.tar.gz https://github.com/gitleaks/gitleaks/releases/download/v8.24.3/gitleaks_8.24.3_linux_x64.tar.gz
   tar xzf gitleaks.tar.gz gitleaks && ./gitleaks version
   ```
2. Scan full history per repo:
   ```bash
   ./gitleaks git <repo-path> --report-format json --report-path out.json --exit-code 0
   ```
3. Group findings by (RuleID, File) with python/jq — bulk of hits cluster in
   docs/skills as curl examples.
4. Triage EACH remaining candidate; classification rules:
   - **Fake example**: value contains impossible chars for its format (hex key
     with g-z letters), `YOUR_*_TOKEN`, `.example`/template files with blanks.
   - **Masked**: `sk-proj-V3zy...X_MA` style — partial, not directly usable,
     but check whether prefix matches a CURRENT live key (then note it).
   - **Test fixture**: passwords in tests/conftest — accepted residual.
   - **REAL**: full-format token → check (a) still in HEAD? (b) matches
     current .env / live cred? (c) commit pushed to remote?
     `git branch -a --contains <commit>`; `grep -l "<value>" .env*`.
5. Report table per repo: hits / real / triage. NEVER rewrite history or purge
   without explicit user confirmation — scan mandate is report-only.

## Common mistakes
- Believing "file deleted from HEAD" = safe — history on origin retains it.
- Skipping the live-match check (a token in history that equals current .env
  is a rotation emergency, not an archaeology note).
- Counting doc/skill curl examples as findings in the report headline.
- Quietly cleaning history — rewrite is destructive, needs user sign-off.
