# T05: Log list, manual add, void

**What to build:** HR browses attendance logs (filters: legal entity, employee, date range, source, status, out-of-zone), adds a log by hand and voids a log with a reason.

**Blocked by:** T04 — Attendance profiles

**Lane:** logs   **Package:** TA-2

**Status:** ready-for-agent

**Read first:** notes 02 §A (attendance logs), §E (S5); notes 01 §10; notes 04 (Q-LOGSRC, Q-PERM-2) · spec §3.3 · wiki: `docs/wiki/migration-ledger.md` · rules `.claude/rules/10-…`, `15-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] Logs are never edited or deleted. Voiding requires a reason and its own permission and is audited; voided rows stay visible with their status.
- [ ] A manual log stores local time truncated to the minute with a distinguishable source; an exact duplicate (same employee, same minute, active) is rejected.
- [ ] A manual source value is added by a new migration and shown as "HR nhập tay" — default applied and marked `TBD – default applied` in the spec status section (Q-LOGSRC).
- [ ] TA HR roles also receive the HR employee view permission so the employee picker works; no new lookup endpoint — default applied and marked `TBD – default applied` in the spec status section (Q-PERM-2).
- [ ] The list is a paged procedure with whitelist sorting and a total count; a user without scope on the legal entity gets no rows.
- [ ] View, create and void permissions are each enforced by the endpoint policy AND by a service-level check per legal entity; security tests: no create permission → 403 on add, no delete permission → 403 on void.
- [ ] Every add and void raises a "log changed" domain event carrying employee and date (consumed later by T18); a test asserts the event.
- [ ] Tests written first for the write service and the list procedure.
- [ ] Database changes arrive in new idempotent migrations whose numbers are handed out by the coordinator (migration ledger); no applied migration is edited.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
