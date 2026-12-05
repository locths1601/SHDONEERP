# T27: Late/early request + threshold shift in engine

**What to build:** Employees register permitted late-in / early-out minutes for a date range; once approved, the calculated late/early on the timecard uses the extended allowance.

**Blocked by:** T19 — Approval kernel + leave request; T20 — Engine: leave phase + recalculation on decision

**Lane:** requests + engine-sql   **Package:** TA-4

**Status:** done — c8894d7

**Read first:** notes 02 §C (late/early requests); notes 11 §3 (P2 allowance, P6); notes 12 case G3; notes 04 (Q-LEAVE-1) · spec §2.1 (D4), §4.1 (ShiftAllowTimeRule) · wiki: `docs/wiki/migration-ledger.md` · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] **G3**: log 08:12 with an approved 30-minute late-in → CalcLate 0 (RealLate still 12).
- [x] The allowance applies only inside the request's date range and only when the request is approved (tests on both edges).
- [x] Request validation mirrors the minute limits; the type uses the same flow, inbox and lists as the other requests.
- [x] A decision triggers recalculation of the covered days, idempotently.
- [ ] Cancellation and past-date rules are the same as for leave — default applied and marked `TBD – default applied` in the spec status section (Q-LEAVE-1). — **partial**: same rules as leave (kernel), default recorded in Result; the spec status section is not edited (IMPLEMENTER forbids it) — coordinator to record it.
- [x] The type's view, create and approve permissions are each enforced by the endpoint policy AND a service-level check per legal entity; self-service calls never accept an employee id. Security tests for both paths. The engine's own fail-closed scope is unchanged (G19 still passes).
- [x] Only this ticket's phase procedures are re-issued, in a new migration whose number comes from the coordinator (migration ledger); the orchestrator-plus-phase structure from T11 is kept.
- [x] All goldens owned by earlier engine tickets still pass. A golden whose expected value looks wrong is reported to the coordinator, never edited to fit: the values were derived by hand and had not been run.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. — **needs UI verifier**
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- Backend: `TaLateEarlyRequest` (`Domain/Entities/Ta/TaLateEarlyRequest.cs`: `Check` 0..480 min per side, at least one side, ≤366 days, reason type ChildCare/Personal/Other), `TaLateEarlyRequestService` (`Application/Modules/Ta/Services/TaRequestsLateEarlyService.cs`) on the kernel; `TaLateEarlyRequestsController` (`api/v1/ta/late-early-requests`, `ta.late_early_request.*`) + late-early actions of `MyTaRequestsController`. Recalc: T20's handler as is (`TaLateEarlyRecalculationSqlIntegrationTests`). No kernel edits.
- Engine: 0168 re-issues only `sp_Ta_Timecard_Calc_Allowance`: approved requests covering the day add their minutes to `#Allow`; `LateEarly` phase unchanged. G3 + edges in `TaEngineLateEarlyRequestGoldenTests`; `TaGoldenCatalogue.Pending` is now empty.
- Reads: 0167 `fn_Ta_LateEarlyRequest_List`, `sp_Ta_LateEarlyRequest_GetPaged` (range-overlap filter), `sp_Ta_LateEarlyRequest_GetById`; LateEarly branch in `sp_Ta_Request_Inbox_GetList` / `sp_Ta_Request_GetMine` (Title = reason type; new columns `LateInMinutes` / `EarlyOutMinutes`, NULL for other types).
- Frontend: `/ta/late-early-requests` (`TaLateEarlyRequestPage`, nav 34), `LateEarlyRequestFormDrawer`, `LateEarlyRequestDetailDrawer`; type wired into `MyRequestsPanel`, the TA inbox tab and `HrRequestTypeSelect`.
- Shared test edits: `ControllerActionPolicyGuardTests` (6 self-service entries), SQL test `World` in `TaLeaveRequestSqlIntegrationTests` (late-early permissions + services).
- `TBD – default applied`: reason text required only for Other; max 366 days; overlap refused among pending/approved (drafts may overlap); past dates allowed and cancel rules = leave (Q-LEAVE-1, not written to the spec status section); overlapping approved requests sum; a day with no late/early rule gets the request allowance alone, deducted once per day; a per-period rule gets the minutes added per period; holidays unaffected; Q-PERM-2 grant of `hrm.employee.view` to late-early groups. No period-lock check (T31).
- Unverified: UI not opened in a browser. Migrations used: 0167, 0168. None returned.
