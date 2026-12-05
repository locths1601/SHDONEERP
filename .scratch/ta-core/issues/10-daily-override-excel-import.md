# T10: Daily-override Excel import

**What to build:** HR imports "employee × date × day pattern" rows to change shifts in bulk, with preview and commit, and sees the imported shifts on the roster.

**Blocked by:** T01 — Prefactor: backend TA composition seams; T02 — Prefactor: frontend TA composition seams; E01 — Test and lane isolation with one check command; E02 — SPA token refresh and dev-only agent account

**Lane:** schedule   **Package:** TA-2

**Status:** ready-for-agent

**Read first:** notes 01 §1 (import pattern), §12 · spec §7 (Lịch), §9.2 (last bullet), §9.3 · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] The import needs the schedule import permission only — edit permission alone cannot import — enforced by the endpoint policy AND a service-level check per legal entity (security test for "edit but no import").
- [ ] Rows are validated for employee scope, an active pattern usable by the employee's legal entity and the date limits; an existing override for the same day is updated and its source becomes the import source.
- [ ] Preview writes nothing; commit is all-or-nothing per file with the same limits as the existing bulk action.
- [ ] The roster and the resolved schedule show the imported shifts.
- [ ] Tests written first: row validation, all-or-nothing commit, update of an existing override.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
