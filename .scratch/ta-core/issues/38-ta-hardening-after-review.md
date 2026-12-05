# T38: TA hardening after the branch security review

**What to build:** Close the gaps a read-only security review of `feature/ta-core` (2026-12-05, at `a01fed7`) and T31's own report found. No new feature.

**Blocked by:** T31, T35, T32, T05

**Lane:** periods + timecard + logs + requests (runs alone)   **Package:** TA-5

**Status:** ready-for-agent

**Read first:** tickets 19, 29, 31, 32, 35 and 05 `## Result`; `docs/wiki/ta-core-build.md` (entries for T31 and T35).

- [ ] **Unit approval, self-approval (medium):** in `TaPeriodApprovalService` (around the assignee / `ta.timecard.approve` check) a decider whose own employee record is in the unit's `TaTimecardApprovalEmployees` cannot approve or reject that unit; the decision falls to the next level or to HR, as T29 does for a requester who is their own approver (`TaRequestsApprovalKernel`). Also apply the kernel's "one decider per level" rule. Tests for the unit head and for an HR approver in the unit. Mark `TBD – default applied` (segregation of duties).
- [ ] **Own attendance data (low):** a user cannot add manual logs for, or override a timecard day of, their own employee record through the HR paths (`TaLogsWriteService`, `TaTimecardOverrideService`); self-service paths are unchanged. `TBD – default applied`. Tests.
- [ ] **Fail-closed read (low):** `sp_Ta_Request_ScheduleDay_GetList` takes `@CurrentUserId` and fails closed like every other `sp_Ta_*` read; its callers pass the user. New migration re-issuing only that procedure.
- [ ] **Lock inside the transaction (T31 gap):** every TA write that T31 guards re-checks `TA_PERIOD_LOCKED` inside its write transaction, as timecard writes already do (one shared helper, not copies). Test: a period locked between the service check and the save is still refused.
- [ ] The check command from E01 is green on the lane's own database.
