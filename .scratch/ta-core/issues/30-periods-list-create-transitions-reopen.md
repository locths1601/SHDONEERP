# T30: Periods: list, create, transitions, reopen

**What to build:** HR opens the period screen of a legal entity, creates a period (dates proposed from the period start day), moves it Open → EmployeeConfirming → ManagerApproving → Locked and reopens it with a reason; the timecard screen can be filtered by period.

**Blocked by:** T16 — Monthly timecard grid and day drawer

**Lane:** periods   **Package:** TA-5

**Status:** ready-for-agent

**Read first:** notes 02 §D (periods), §E (S11, S17); notes 11 §5 (item 3); notes 04 (Q-PERIOD-1, Q-PERM-1, Q-UNIT-2) · spec `docs/hrm/TA_CORE_SPEC_V1.md` §5.1 · rules `.claude/rules/15-…`, `20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] Overlapping periods in a legal entity and ranges over 62 days are rejected.
- [ ] Only the allowed transitions succeed; reopening requires a reason and is audited.
- [ ] Day rows get their period when the period is created and on every later upsert.
- [ ] A single "is this date locked for this legal entity" check is exposed for the other lanes (used by T31).
- [ ] Locking is refused while any unit approval is not approved (trivially true until T35) or any dispute is open (until T34).
- [ ] HR creates periods (dates pre-filled from the start day); calculation does not require a period, and days outside any period are unlocked and linked when the period is created — default applied and marked `TBD – default applied` in the spec status section (Q-PERIOD-1).
- [ ] The period list is readable with the timecard view permission — default applied and marked `TBD – default applied` in the spec status section (Q-PERM-1).
- [ ] After a reopen, employee confirmations are kept and unit approvals are reset only for units whose data changes — default applied and marked `TBD – default applied` in the spec status section (Q-UNIT-2).
- [ ] Creating, transitions, lock and reopen need the period manage permission; reading needs the timecard view permission; each enforced by the endpoint policy AND a service-level check per legal entity. Security tests for both.
- [ ] Tests written first: overlap, transition matrix, period assignment of day rows, the lock check.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
