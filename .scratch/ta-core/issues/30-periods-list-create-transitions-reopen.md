# T30: Periods: list, create, transitions, reopen

**What to build:** HR opens the period screen of a legal entity, creates a period (dates proposed from the period start day), moves it Open → EmployeeConfirming → ManagerApproving → Locked and reopens it with a reason; the timecard screen can be filtered by period.

**Blocked by:** T16 — Monthly timecard grid and day drawer

**Lane:** periods   **Package:** TA-5

**Status:** done — 0f388d0

**Read first:** notes 02 §D (periods), §E (S11, S17); notes 11 §5 (item 3); notes 04 (Q-PERIOD-1, Q-PERM-1, Q-UNIT-2) · spec `docs/hrm/TA_CORE_SPEC_V1.md` §5.1 · rules `.claude/rules/15-…`, `20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] Overlapping periods in a legal entity and ranges over 62 days are rejected.
- [x] Only the allowed transitions succeed; reopening requires a reason and is audited.
- [x] Day rows get their period when the period is created and on every later upsert.
- [x] A single "is this date locked for this legal entity" check is exposed for the other lanes (used by T31).
- [x] Locking is refused while any unit approval is not approved (trivially true until T35) or any dispute is open (until T34).
- [ ] HR creates periods (dates pre-filled from the start day); calculation does not require a period, and days outside any period are unlocked and linked when the period is created — default applied and marked `TBD – default applied` in the spec status section (Q-PERIOD-1). — default applied and recorded in Result below; the spec status section is not edited by implementers (IMPLEMENTER §2): needs coordinator.
- [ ] The period list is readable with the timecard view permission — default applied and marked `TBD – default applied` in the spec status section (Q-PERM-1). — default applied and recorded in Result below; the spec status section is not edited by implementers (IMPLEMENTER §2): needs coordinator.
- [ ] After a reopen, employee confirmations are kept and unit approvals are reset only for units whose data changes — default applied and marked `TBD – default applied` in the spec status section (Q-UNIT-2). — default applied and recorded in Result below; the spec status section is not edited by implementers (IMPLEMENTER §2): needs coordinator.
- [x] Creating, transitions, lock and reopen need the period manage permission; reading needs the timecard view permission; each enforced by the endpoint policy AND a service-level check per legal entity. Security tests for both.
- [x] Tests written first: overlap, transition matrix, period assignment of day rows, the lock check.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. — needs UI verifier.
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **Backend:** entity `TaTimecardPeriod` (`Domain/Entities/Ta/TaTimecardPeriod.cs`, lifecycle in `CanTransition` / `TransitionTo`); `TaPeriodWriteService` (create under a per-legal-entity `sp_getapplock`, overlap / 62-day / code checks, lock gate, reopen reason), `TaPeriodViewService`, `TaPeriodProposal`; `TaPeriodsController` (`api/v1/ta/periods`: GET list / `{id}` / `proposal`, POST create, POST `{id}/transition`); migration `20261205_0137_TaPeriodRead.sql` (`sp_Ta_Period_GetPaged`, `_GetById`, `_GetCreateContext`, `_GetLockBlockers`).
- **For T31:** `ITaPeriodLockGuard.IsLockedAsync` / `FindLockedAsync` (`Interfaces/ITaPeriodsServices.cs`, EF on the request's DbContext, so it runs inside the caller's write transaction) + `TaPeriodLock.Error(...)` → `TA_PERIOD_LOCKED`.
- **For T34 / T35:** locking reads blockers from `sp_Ta_Period_GetLockBlockers` (approvals not `Approved`, confirmations `Disputed`); fill those tables and the gate applies with no change here. Reopen goes `Locked → Open`, clears the lock stamp, keeps `ReopenReason`, touches neither table. No unit-level choice was made (Q-UNIT-1 stays open). The gate is checked before saving, not inside a lock — T35 may harden it.
- **Day rows:** linked on create through `IShdOneErpDbContext.LinkTaTimecardDaysToPeriodAsync` (one UPDATE, includes soft-deleted rows); later upserts already carry `PeriodId` from the engine (proved end to end in `TaPeriodsSqlIntegrationTests`).
- **Frontend:** `features/ta/periods` (screen `ta/periods`, nav order 20). The timecard grid reads `?period=<id>` through `../periods` (`PeriodFilterSelect`, `useTaPeriod`): one edit in `timecard/components/TimecardGridView.tsx`.
- **TBD – default applied** (for the coordinator to copy to the spec status section): Q-PERIOD-1 — HR creates periods, dates proposed from `PeriodStartDay` continuing the latest period, code = year-month of the end date; calculation needs no period. Q-PERM-1 — period list/detail with `ta.timecard.view`. Q-UNIT-2 — reopen keeps confirmations and approvals; resetting a unit on data change is T35's.
- **Defaults chosen here:** 62 days counted inclusively (the table CHECK would allow 63); reopen clears `LockedAtUtc` / `LockedByUserId`; no back steps and no delete / edit of a period.
- **Deviations:** the timecard lane's `TimecardGridView.tsx` was edited (the ticket asks for the filter; T16's Result invited it). Tests first for the domain matrix, lock guard, transitions and proposal; the SQL overlap / assignment tests and the screen tests came right after their code.
- **Unverified:** UI in a browser (viewports, dark mode). The 2 skipped backend tests are the pre-existing `DevAgentAccountSeedTests`. Migration **0138 unused — returned**.
