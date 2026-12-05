# T28: Attendance explanation → logs

**What to build:** An employee explains a missing punch (in, out or both) with proposed times; approval creates the logs, cancelling voids them, and the timecard updates by itself.

**Blocked by:** T19 — Approval kernel + leave request; T18 — Recalculate when logs change

**Lane:** requests   **Package:** TA-4

**Status:** ready-for-agent

**Read first:** notes 02 §C (explanations), §A (logs); notes 03 §0 (this ticket calls the logs lane's write service and must not edit its files) · spec §3.4 · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] Approval creates one log per proposed time with the explanation source, linked to the request, in the same transaction as the status change.
- [ ] Cancelling an approved explanation voids exactly those logs with an automatic reason.
- [ ] Days flagged as needing explanation link to a pre-filled request from the personal page and from the HR drawer.
- [ ] Created and voided logs go through the same log-changed path as T05, so recalculation follows (test).
- [ ] The logs lane's files are not edited; its write service is called.
- [ ] The type's view, create and approve permissions are each enforced by the endpoint policy AND a service-level check per legal entity; self-service calls never accept an employee id. Security tests for both paths.
- [ ] Tests written first: log creation on approval, voiding on cancel, one-transaction save.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
