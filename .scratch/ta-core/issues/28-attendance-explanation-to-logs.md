# T28: Attendance explanation → logs

**What to build:** An employee explains a missing punch (in, out or both) with proposed times; approval creates the logs, cancelling voids them, and the timecard updates by itself.

**Blocked by:** T19 — Approval kernel + leave request; T18 — Recalculate when logs change

**Lane:** requests   **Package:** TA-4

**Status:** done — 8615090

**Read first:** notes 02 §C (explanations), §A (logs); notes 03 §0 (this ticket calls the logs lane's write service and must not edit its files) · spec §3.4 · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] Approval creates one log per proposed time with the explanation source, linked to the request, in the same transaction as the status change.
- [x] Cancelling an approved explanation voids exactly those logs with an automatic reason.
- [ ] Days flagged as needing explanation link to a pre-filled request from the personal page and from the HR drawer. — **partial**: the pre-filled link (`ExplainDayLink`) and both landing pages exist and are tested; placing it in `MyAttendanceTab` (logs lane) and `TimecardDayDrawer` (timecard lane) is left to those lanes.
- [x] Created and voided logs go through the same log-changed path as T05, so recalculation follows (test).
- [ ] The logs lane's files are not edited; its write service is called. — **deviation**: see Result.
- [x] The type's view, create and approve permissions are each enforced by the endpoint policy AND a service-level check per legal entity; self-service calls never accept an employee id. Security tests for both paths.
- [x] Tests written first: log creation on approval, voiding on cancel, one-transaction save.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. — **needs UI verifier**
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- Backend: `TaAttendanceExplanation` (`Domain/Entities/Ta/TaAttendanceExplanation.cs`; `Check`, `ProposedTimes`, `AutoVoidReason`, `Clashes`), `TaExplanationService` (`Application/Modules/Ta/Services/TaRequestsExplanationService.cs`): approve = kernel decide + `TaAttendanceLog.CreateFromExplanation` per proposed minute (existing active minute skipped; unique-index race → 409) in ONE `SaveAsync`; cancel of an approved one voids `ExplanationId == id` logs with `AutoVoidReason`. `TaExplanationsController` (`api/v1/ta/explanations`, `ta.explanation.*`) + explanation actions of `MyTaRequestsController`. No kernel edits.
- Recalc: the log events go to the outbox in the same save; test `ApprovingThenCancelling_QueuesATimecardRecalculation_ThroughTheOutboxHandlerOfT18` runs T18's handler end to end.
- Reads: 0153 `fn_Ta_Explanation_List`, `sp_Ta_Explanation_GetPaged`, `sp_Ta_Explanation_GetById` (detail, its logs, history); 0154 Explanation branch in `sp_Ta_Request_Inbox_GetList` / `sp_Ta_Request_GetMine` (Title = Unit = missing type, StartAt/EndAt = proposed times).
- Frontend: `/ta/explanations` (`TaExplanationPage`, nav 33), `ExplanationFormDrawer`, `ExplanationDetailDrawer` (shows created / voided logs), explanation in `MyRequestsPanel`, the TA inbox tab and `HrRequestTypeSelect`. For T16/T07 owners: `<ExplainDayLink scope="me" workDate calculationStatus />` in `MyAttendanceTab`, `<ExplainDayLink scope="hr" employeeId workDate calculationStatus />` in `TimecardDayDrawer` (export of `features/ta/requests`).
- Deviation (criterion 5): `ITaLogsWriteService.AddManualAsync` saves on its own, creates Manual logs only and needs `ta.log.create`, so it cannot share the approval transaction. One factory was added to the logs entity instead: `TaAttendanceLog.CreateFromExplanation` (source Explanation, raises the same changed event); nothing else in the logs lane changed. Shared test edits: `ControllerActionPolicyGuardTests` (6 self-service entries), the SQL test `World` in `TaLeaveRequestSqlIntegrationTests` (explanation permissions + services).
- `TBD – default applied`: no future work date; overlap = same day and a shared side, pending/approved only; no attachments; no schedule check; log legal entity = request's; log creator = approver, void actor = canceller; employee cannot cancel an approved explanation (Q-LEAVE-1, the day is always past), HR can; overnight out is an explicit "next day" choice; `NeedsExplanation` pre-fills "both"; Q-PERM-2 grant of `hrm.employee.view` to explanation groups. No period-lock check yet (T31).
- Unverified: UI not opened in a browser. Migrations used: 0153, 0154. None returned.
