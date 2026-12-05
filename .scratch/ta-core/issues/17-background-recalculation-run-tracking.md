# T17: Background recalculation and run tracking

**What to build:** HR recalculates by employee list, org unit or legal entity over a date range without waiting, and a run list shows queued / running / done / failed with counts and errors. Runs that no person started (events, nightly) have an identity to run under.

**Blocked by:** T11 — Engine walking skeleton: recalculate one employee end to end

**Lane:** timecard   **Package:** TA-3

**Status:** ready-for-agent

**Read first:** spec §4.2, §5.2 · notes 01 §5 (background jobs); notes 02 §B (calc runs); notes 11 §5 (items 1–3, 10), §6 (X4, X22), §7 (A19) · wiki: `docs/wiki/ta-business-decisions.md` (A19), `docs/wiki/working-agreement.md` (Database) · rules `.claude/rules/25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] The request returns immediately with a run id; a background worker processes runs in batches of 200 employees; a run is never picked up twice.
- [ ] Failure of one batch marks the run failed with the error and leaves earlier batches saved.
- [ ] The worker can be disabled by configuration and is safe with two instances (test).
- [ ] A dedicated service user holding the timecard permission exists for system-triggered runs, and the engine stays fail-closed for a missing user (test) — default applied and marked `TBD – default applied` in the spec status section (engine design A19).
- [ ] Starting a run and reading the run list need the timecard manage permission, enforced by the endpoint policy AND a service-level check per legal entity; security tests for both.
- [ ] Measured on a database carrying the dev sample data (a lane database, not the owner's dev database unless the coordinator says so): 500 employees × 31 days; the result is recorded in the spec (target under 60 s).
- [ ] Tests written first: single pick-up, batch failure, disabled worker.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
