# T38: TA hardening after the branch security review

**What to build:** Close the gaps a read-only security review of `feature/ta-core` (2026-12-05, at `a01fed7`) and T31's own report found. No new feature.

**Blocked by:** T31, T35, T32, T05

**Lane:** periods + timecard + logs + requests (runs alone)   **Package:** TA-5

**Status:** done — `b538bc3` (2026-12-05)

**Read first:** tickets 19, 29, 31, 32, 35 and 05 `## Result`; `docs/wiki/ta-core-build.md` (entries for T31 and T35).

- [x] **Unit approval, self-approval (medium):** in `TaPeriodApprovalService` (around the assignee / `ta.timecard.approve` check) a decider whose own employee record is in the unit's `TaTimecardApprovalEmployees` cannot approve or reject that unit; the decision falls to the next level or to HR, as T29 does for a requester who is their own approver (`TaRequestsApprovalKernel`). Also apply the kernel's "one decider per level" rule. Tests for the unit head and for an HR approver in the unit. Mark `TBD – default applied` (segregation of duties).
- [x] **Own attendance data (low):** a user cannot add manual logs for, or override a timecard day of, their own employee record through the HR paths (`TaLogsWriteService`, `TaTimecardOverrideService`); self-service paths are unchanged. `TBD – default applied`. Tests.
- [x] **Fail-closed read (low):** `sp_Ta_Request_ScheduleDay_GetList` takes `@CurrentUserId` and fails closed like every other `sp_Ta_*` read; its callers pass the user. New migration re-issuing only that procedure.
- [x] **Lock inside the transaction (T31 gap):** every TA write that T31 guards re-checks `TA_PERIOD_LOCKED` inside its write transaction, as timecard writes already do (one shared helper, not copies). Test: a period locked between the service check and the save is still refused.
- [x] The check command from E01 is green on the lane's own database.

## Result

- Lock inside the transaction: `ITaPeriodLockGuard.WriteAsync` / `SaveChangesUnlessLockedAsync` (`Services/TaPeriodLockGuard.cs`) run the re-check + save in one transaction holding a shared app lock per legal entity (`IShdOneErpDbContext.HoldTaPeriodLockStateAsync`); the `Locked` transition (`TaPeriodWriteService`) takes it exclusively. Used by logs add/void, check-in, import commit, device push, `TaRequestsApprovalKernel.SaveAsync`, period approvals and confirmations. New lane writes: call one of the two. Tests: `TaPeriodLockEnforcementTests` (mid-write theory, exemptions with reasons), `Integration/TaPeriodLockStateSqlIntegrationTests`.
- Unit approval: `TaPeriodApprovalService.AssignableApproverAsync` skips users whose days are in the unit (next head up, else HR); deciding is refused (`FORBIDDEN`) for members and for whoever decided an earlier level of the round (`DecidersOfThisRoundAsync`).
- Own data: `TaLogsWriteService.AddManualAsync` and `TaTimecardOverrideService` (set/remove) refuse the user's own employee record (`FORBIDDEN`).
- Migration `20261205_0175_TaRequestScheduleDayFailClosed.sql`: `sp_Ta_Request_ScheduleDay_GetList(@CurrentUserId, ...)` returns rows only to the owner or a holder of `ta.leave_request.create` / `ta.mission_request.create` at the employee's legal entity; `TaRequestsReadService.GetDaysAsync` passes the user.
- TBD – default applied: segregation of duties for unit approval (member or earlier-level decider cannot decide) and for HR log add / timecard override of oneself; schedule read allowed to owner + leave/mission create holders.
- Deviations: schedule-lane writes and comp-off `Adjust` still re-check only before saving (outside T38's lanes; exempted in the table, follow-up ticket). Voiding one's own log is not blocked (criterion names adding). The unit inbox may still list a unit to an HR approver who is a member; deciding it is refused.
- Unverified: a real lock-vs-write race end to end on SQL Server (covered by the InMemory mid-write theory plus the app-lock contention test). Migration 0176 unused.
