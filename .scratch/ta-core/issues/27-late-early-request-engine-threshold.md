# T27: Late/early request + threshold shift in engine

**What to build:** Employees register permitted late-in / early-out minutes for a date range; once approved, the calculated late/early on the timecard uses the extended allowance.

**Blocked by:** T19 — Approval kernel + leave request; T20 — Engine: leave phase + recalculation on decision

**Lane:** requests + engine-sql   **Package:** TA-4

**Status:** ready-for-agent

**Read first:** notes 02 §C (late/early requests); notes 11 §3 (P2 allowance, P6); notes 12 case G3; notes 04 (Q-LEAVE-1) · spec §2.1 (D4), §4.1 (ShiftAllowTimeRule) · wiki: `docs/wiki/migration-ledger.md` · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] **G3**: log 08:12 with an approved 30-minute late-in → CalcLate 0 (RealLate still 12).
- [ ] The allowance applies only inside the request's date range and only when the request is approved (tests on both edges).
- [ ] Request validation mirrors the minute limits; the type uses the same flow, inbox and lists as the other requests.
- [ ] A decision triggers recalculation of the covered days, idempotently.
- [ ] Cancellation and past-date rules are the same as for leave — default applied and marked `TBD – default applied` in the spec status section (Q-LEAVE-1).
- [ ] The type's view, create and approve permissions are each enforced by the endpoint policy AND a service-level check per legal entity; self-service calls never accept an employee id. Security tests for both paths. The engine's own fail-closed scope is unchanged (G19 still passes).
- [ ] Only this ticket's phase procedures are re-issued, in a new migration whose number comes from the coordinator (migration ledger); the orchestrator-plus-phase structure from T11 is kept.
- [ ] All goldens owned by earlier engine tickets still pass. A golden whose expected value looks wrong is reported to the coordinator, never edited to fit: the values were derived by hand and had not been run.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
