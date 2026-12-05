# T35: Unit approval of the period

**What to build:** While a period is in ManagerApproving, each org unit's timecard is approved through the configured chain; the approvals inbox shows the pending unit timecards; a change to the unit's data resets its approval.

**Blocked by:** T30 — Periods: list, create, transitions, reopen; T19 — Approval kernel + leave request; T17 — Background recalculation and run tracking

**Lane:** periods   **Package:** TA-5

**Status:** implemented — 659686b; not done until the owner answers Q-UNIT-1 (see Result)

**Read first:** notes 02 §D (approvals), §E (S13); notes 11 §5 (item 7); notes 04 (Q-UNIT-1, Q-UNIT-2) · spec §3.5, §5.1, TA-DEC-03 · wiki: `docs/wiki/ta-business-decisions.md` (Still open: Q-UNIT-1) · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] Entering ManagerApproving creates one approval per org unit that has day rows in the period.
- [x] Approve and reject are allowed for the assigned approver or a holder of the timecard approve permission; a rejection requires a comment.
- [x] Any recalculated change or override in an approved unit resets it to pending and increments the reset counter (test).
- [x] Locking is possible only when every unit is approved.
- [ ] (default applied, awaiting owner) Q-UNIT-1 is still open with the owner and shapes the process: the note-04 default (the employee's primary unit on the last day of the period; approver = unit head, then the parent unit's head, then HR) is applied behind configuration and marked `TBD – default applied` in the spec status section. The ticket is not set to done until the owner's answer is recorded; notes 02 (S13) suggests a different default, which the report mentions.
- [x] After a reopen, unit approvals are reset only for units whose data changes — default applied and marked `TBD – default applied` in the spec status section (Q-UNIT-2).
- [x] Deciding is enforced by the endpoint policy AND in the service (assignee or approve permission, per legal entity); security tests: neither assignee nor permission → 403, other legal entity → 403.
- [x] Tests written first: approval creation per unit, reset on change, lock gate.
- [ ] (needs UI verifier) UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist.
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **Backend:** `TaTimecardApproval` + `TaTimecardApprovalEmployee` (`Domain/Entities/Ta/TaTimecardApproval.cs`); `TaPeriodApprovalService` (sync on entering ManagerApproving inside `TaPeriodWriteService.TransitionAsync`, approve / reject / resubmit / sync), `TaPeriodApprovalViewService`; controllers `TaPeriodApprovalsController` (`api/v1/ta/periods/{id}/approvals`, `/sync`, `approvals/{id}/resubmit`) and `MyTaTimecardApprovalsController` (`api/v1/me/ta/timecard-approvals`: inbox, detail, employees, approve, reject); migrations **0147** (table, workflow `TA_TIMECARD_APPROVAL`) and **0148** (`sp_Ta_PeriodApproval_*`, lock blockers + `EmployeesWithoutApprovalCount`). Both numbers used, none returned.
- **Q-UNIT-1 — TBD – owner decision pending:** the note-04 default (primary unit on the period's last day; head → parent head → HR with `ta.timecard.approve`) lives ONLY in `TaUnitApprovalPolicy` (`ITaUnitApprovalPolicy`, swapped through DI; extra levels come from the workflow definition). Notes 02 §E (S13) suggests a different default — owner to choose. Ticket not done until answered.
- **Q-UNIT-2 — TBD – default applied:** reopen keeps approvals; only units whose day data changes go back to Pending (+`ResetCount`, `Wf_History` "Reset").
- **Reset hook:** `TaPeriodsApprovalResetOnSave`, run from the `SavingChanges` event (`ShdOneErpDbContext.TaPeriods.cs`) so every TA write path triggers it in the same transaction without editing other lanes; `ExecuteUpdate` / raw SQL bypass it. **For T32:** make override entities implement `ITaTimecardDayDependent`.
- **Deviations:** the T19 kernel is typed to `TaRequestBase`, so unit approval follows its rules (assignee or approve permission per LE, comment on reject, module moves the instance) in its own service. Five signed-in-only entries added to `ControllerActionPolicyGuardTests` (unit heads hold no ta.* permission), each citing its test. Q-UNIT-1 sits behind DI, not an appsettings switch. Employees with days but no approval (new hires after entry) block locking until HR runs "Cập nhật đơn vị".
- **Frontend:** `features/ta/periods` — `PeriodApprovalsDrawer` from the period list, inbox tab `approvalInboxTab.tsx` ("Bảng công đơn vị"), decision dialog (reject needs a reason, 409 reload).
- **Unverified:** UI in a browser (viewports, dark mode) — needs UI verifier.
