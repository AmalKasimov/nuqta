---
name: implement
description: "Implement a substantial piece of work that already has a written spec, a plan file, or a set of tickets behind it. Use when the work spans several files or needs its own commits and tests — a feature, a migration, a refactor across modules, or the next ticket in an agreed plan. Triggers: «реализуй спеку», «возьми тикет», «сделай по плану», «implement the spec», or picking up work from docs/ or the orchestrator's brief. Do NOT use for small changes: a one-file fix, a typo, a copy edit, a config tweak, answering a question, or reviewing code — those are done directly."
---

Implement the work described by the user in the spec or tickets.

Use /tdd where possible, at pre-agreed seams.

Run typechecking regularly, single test files regularly, and the full test suite once at the end.

Once done, report back; the orchestrator runs the `reviewer` subagent.

Commit your work to the current branch (your worktree branch).
