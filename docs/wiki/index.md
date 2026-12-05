# Wiki — SHD OneERP (agent memory)

A historical record kept by the coordinating agent ("chief of staff") so knowledge survives between sessions.
Every claim is dated and, when it concerns code, cites a commit of `locths1601/SHDONEERP`. Pages never say how
things "are now" without a date. When something changes, add a new dated line and mark the old one superseded.

Sources (spec, notes, transcripts, subagent reports) are cited, never copied.

## How we work

- [working-agreement.md](working-agreement.md) — what the owner allowed and forbade (git, DB, browser, credentials), with dates.
- [user-preferences.md](user-preferences.md) — how the owner likes to be answered and what he corrected.
- [agent-playbook.md](agent-playbook.md) — commands, databases, worktree bootstrap, UI verification, known traps.

## Time & Attendance core (TA)

- [ta-core-build.md](ta-core-build.md) — the build: spec, notes, tickets, lanes, status history.
- [ta-business-decisions.md](ta-business-decisions.md) — dated Product Owner decisions on attendance rules.
- [migration-ledger.md](migration-ledger.md) — which migration number was handed to which ticket.

## Environment

- [environment-gaps.md](environment-gaps.md) — audit findings of 2026-12-05 and what happened to each.

## Sources

- Spec: `docs/hrm/TA_CORE_SPEC_V1.md` (status sections §9.1–9.3 are the per-package record).
- Legacy survey: `docs/hrm/ATTENDANCE_CORE_INHERITANCE_SURVEY.md`. ADR-013 in `docs/10_ADR.md`.
- Exploration notes (outside the repo): `C:\Users\LOCLE\.claude\projects\E--MyProject-SHDONEERP\ta-core\notes\`.
- Tickets: `.scratch/ta-core/issues/`.
- Binding rules: `.claude/rules/*.md` (named `*.mdc` until E03, `f80cf77`, 2026-12-05). Root pointers: `AGENTS.md`, `CODING_STANDARDS.md`.
