# T35: Unit approval of the period

**What to build:** While a period is in ManagerApproving, each org unit's timecard is approved through the configured chain; the approvals inbox shows the pending unit timecards; a change to the unit's data resets its approval.

**Blocked by:** T30 — Periods: list, create, transitions, reopen; T19 — Approval kernel + leave request; T17 — Background recalculation and run tracking

**Lane:** periods   **Package:** TA-5

**Status:** ready-for-agent

**Read first:** notes 02 §D (approvals), §E (S13); notes 11 §5 (item 7); notes 04 (Q-UNIT-1, Q-UNIT-2) · spec §3.5, §5.1, TA-DEC-03 · wiki: `docs/wiki/ta-business-decisions.md` (Still open: Q-UNIT-1) · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] Entering ManagerApproving creates one approval per org unit that has day rows in the period.
- [ ] Approve and reject are allowed for the assigned approver or a holder of the timecard approve permission; a rejection requires a comment.
- [ ] Any recalculated change or override in an approved unit resets it to pending and increments the reset counter (test).
- [ ] Locking is possible only when every unit is approved.
- [ ] Q-UNIT-1 is still open with the owner and shapes the process: the note-04 default (the employee's primary unit on the last day of the period; approver = unit head, then the parent unit's head, then HR) is applied behind configuration and marked `TBD – default applied` in the spec status section. The ticket is not set to done until the owner's answer is recorded; notes 02 (S13) suggests a different default, which the report mentions.
- [ ] After a reopen, unit approvals are reset only for units whose data changes — default applied and marked `TBD – default applied` in the spec status section (Q-UNIT-2).
- [ ] Deciding is enforced by the endpoint policy AND in the service (assignee or approve permission, per legal entity); security tests: neither assignee nor permission → 403, other legal entity → 403.
- [ ] Tests written first: approval creation per unit, reset on change, lock gate.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
