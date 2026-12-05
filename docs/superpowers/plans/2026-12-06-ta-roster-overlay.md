# Lịch làm việc: Roster tổng hợp (ca + phép + OT + công tác) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The roster tab of `/ta/schedule` gets five view modes that overlay pending and approved leave / mission / OT / late-early requests on the shift grid, a per-day summary row for the whole filtered set, per-person totals per mode, and a day drawer where the user changes the shift or approves / rejects a pending request.

**Architecture:** Two inline functions give every reader the engine's numbers: `fn_Ta_RosterDayMinutes` (required minutes per day, 0108 definition) and `fn_Ta_RosterLeaveDayMinutes` (leave minutes per request and day, recomputed on the current shift like the 0143 leave phase). The roster SP is re-issued to carry `requiredMinutes`; a new SP lists the requests of the page's employees with per-row action flags and SQL-side leave-type masking; a third SP counts the whole filtered set per day. Two thin GET endpoints expose them; the frontend adds a mode switch, per-mode cells / legend / totals, a sticky summary row, and replaces the cell popover with a `SideDrawer` that reuses the request screens' drawers, dialog and `useDecide*` hooks.

**Tech Stack:** SQL Server stored procedures and inline TVFs (hand-written migrations), .NET 10 (Application DTOs + FluentValidation, Infrastructure `ISpExecutor`, thin Api controller), xUnit SQL integration tests (`TaGoldenFixture`, `TaLeaveRequestSqlIntegrationTests.World`), React 18 + TS strict + TanStack Query + Vitest.

**Spec:** `docs/superpowers/specs/2026-12-06-ta-roster-overlay-design.md` (PO approved 06/12/2026). Read it before any task; it is the authority where this plan is silent.

**Planner's resolutions of spec gaps** (each applied in the owning task; the reviewer checks against these, not against a guess):
- R1. `requiredMinutes` = 0 on a day the engine treats as not employed (`HasEmployment = 0` while the employee has employment rows): the engine creates no periods for that day, so parity wins over "every `IsRequiredDay = 1`".
- R2. Approved leave minutes of a day = `MIN(requiredMinutes, Σ per-request minutes)` (spec 6.4 "không quá giờ chuẩn"); the engine's union differs only for overlapping leaves, which it flags `OverlappingLeave`.
- R3. A leave row on a day with no required time (holiday, day off, no shift) is still returned, with `Minutes = 0`: the marker shows, hours are unaffected (engine ignores such leave).
- R4. Approval and detail flags are checked at the **request's** `LegalEntityId` (as `TaApprovalKernel.DecideAsync` does); row visibility and leave-type masking at the **employee's** `LegalEntityId` (spec 6.1.2).
- R5. `DetailScope = 'me'` whenever the type's `sp_*_GetById @AsHr = 0` would show the request (owner, current assignee, or `.approve` at the request's legal entity) — a strict superset of the spec's "người được giao", so an `.approve` holder without `.view` can open what they can approve.
- R6. Late / early rows: `Minutes = LateInMinutes + EarlyOutMinutes`, `StartAt` / `EndAt` NULL; spread over every day of the request inside `@FromDate..@ToDate` with `requiredMinutes > 0` (holidays included — spec text).
- R7. Two calls, not one (spec 7 leaves it open): requests follow the page's employee ids, summary follows the filters; paging must not refetch the summary.
- R8. Header buttons "Đổi ca hàng loạt" and "Nhập đổi ca" stay visible in every mode — the anti-goal "nhập ca trên lưới bị khó tìm hơn" outranks "chỉ ở chế độ này", which is read as "no other mode turns cells into an editor".
- R9. The summary row is a sticky second header row inside the grid's `<thead>` (part of the grid, not a block above it), expanded by default; collapsed state in `localStorage` `shd.ta.roster.summaryCollapsed`.
- R10. Per-person "ngày nghỉ phép" = Σ over non-holiday days with `requiredMinutes > 0` of `MIN(1, approvedLeaveMinutes / requiredMinutes)`, two decimals (half days count 0,5).

## Global Constraints

- Branch `feature/ta-core`; never touch `main`; never push. Commit only explicit paths with `git commit -F <file>`; end messages with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- The owner has uncommitted UI edits in the main checkout (including, at times, `frontend/src/features/ta/schedule/components/RosterTab.tsx`). Implementers work in their own worktree cut from the `feature/ta-core` tip; never copy files from or write into the main checkout. The controller resolves merge conflicts.
- Follow `.scratch/ta-core/IMPLEMENTER.md`: worktree + `scripts/bootstrap-worktree.ps1`, lane DB per task via `database/scripts/lane-db.ps1 -Name ShdOneErp_Lane_RO<N>` (dropped at the end), `tdd` skill, logs named after the task (`check-RO<N>.log`), one full `powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1 -Database ShdOneErp_Lane_RO<N>` at the end of each task after merging `feature/ta-core`. Do not edit `docs/wiki/**` before Task 8.
- Migrations reserved for this plan: **0181** (Task 1), **0182** (Task 2), **0183** (Task 3). File names `database/migrations/20261206_018N_PascalCase.sql`, idempotent (`CREATE OR ALTER`), header comment in the style of 0180. 0177–0180 are locked: never edit them. The controller records the numbers in `docs/wiki/migration-ledger.md`.
- Reads through stored procedures + `ISpExecutor`; no EF LINQ on these GETs; no dynamic SQL; no NOLOCK; every endpoint declares `Permission:ta.schedule.view`; fail closed (invalid input → empty result, never a guess).
- Spec limits, verbatim: at most **31 days** per call, at most **100 employees** per page / per requests call, summary `TooLarge` above **500** employees (builder re-measures, Task 3).
- Request statuses shown: only `Submitted` (= chờ duyệt) and `Approved`. Never `Draft`, `Rejected`, `Cancelled`. Attendance explanations are never shown. `Reason` is never returned. Request types: `Leave | Mission | Ot | LateEarly`. Mission kinds `Domestic | Overseas | Wfh` all count as công tác.
- Permission codes: `ta.schedule.view`, `ta.schedule.edit`, `ta.leave_request.{view,approve}`, `ta.mission_request.{view,approve}`, `ta.ot_request.{view,approve}`, `ta.late_early_request.{view,approve}` (via `fn_Hrm_AllowedLegalEntities` / `fn_Ta_CanSee`).
- No new write API. Approve / reject go through the existing endpoints via the existing `useDecide*` hooks.
- UI: Vietnamese; rule 20 / 25 — `SideDrawer` (70 / 100), `controlSize` sizes, `StatusBadge` / `RequestStatusBadge`, 6 UI states for grid, summary row and drawer, one-row toolbar, `short:` variants, one main label + at most one data sub-line (rule 25 §6), 4 viewports (1280×540, 1440×800, 900×600, 375×812), light + dark, no page-level horizontal scroll.
- Mode in URL `mode=` with values `overview | shifts | leave | ot | hours` (default `overview`, omitted from the URL); last choice in `localStorage` key `shd.ta.roster.mode`; URL wins. The existing `view=` param (week | 2weeks | month) is unchanged.

## Review Focus

1. **Shift changed after the leave was submitted** (HalfDay PM filed on `HC`, then the day is overridden to `HC_SANG`) — hours and summary follow the current shift, exactly as the engine; `Ta_LeaveRequestIntervals.Minutes` is never read. Test `LeaveMinutes_FollowTheCurrentShift_AfterAnOverride` in Task 1.
2. **Summary counts a different set than the grid** (org-unit subtree, search, branch, `employeeIds`, employment gap in the range) — `EmployeeCount` equals the roster's `@TotalCount` for the same filters. Test `Summary_EmployeeCount_EqualsRosterTotalCount_ForEveryFilter` in Task 3.
3. **Requests straddling the range or midnight** (leave 28/02–03/03 viewed from 01/03; late/early 25/02–05/03; night shift `NIGHT` 22:00–06:00) — only days inside `@FromDate..@ToDate`, grouped by work date, never by calendar date of `EndAt`. Tests `Requests_StraddlingTheRange_ReturnOnlyInRangeDays` (Task 2) and `NightShift_DayLeave_IsTheWholeShift` (Task 1).
4. **Someone else decided first** (row says `CanDecide`, but the request was approved / rejected meanwhile, or the period got locked) — the dialog shows the 409 / `REQUEST_NOT_PENDING` / locked message as on the Đơn từ screen and the drawer's data refreshes. Test `decide_conflict_shows_dialog_error_and_refetches` in Task 7.
5. **Corrupt or unavailable `localStorage`** (`shd.ta.roster.mode = "foo"`, or `localStorage.getItem` throws) — the tab opens in `overview` and still switches modes. Test `mode_falls_back_to_overview_on_bad_storage` in Task 5.

---

### Task 1: Required minutes and recomputed leave minutes (0181)

**Files:**
- Create: `database/migrations/20261206_0181_TaRosterRequiredMinutes.sql`
- Create: `backend/ShdOneErp.Tests/Integration/TaEngine/TaRosterMinutesParityTests.cs`
- Modify: `backend/ShdOneErp.Application/Modules/Ta/DTOs/TaScheduleDtos.cs` (`TaRosterDayDto`)

**Interfaces:**
- Produces (SQL):
  - `fn_Ta_RosterDayMinutes(@EmployeeId UNIQUEIDENTIFIER, @FromDate DATE, @ToDate DATE)` RETURNS TABLE `(WorkDate DATE, ShiftId UNIQUEIDENTIFIER NULL, ShiftCode NVARCHAR, IsEmployed BIT, IsHoliday BIT, IsRequiredDay BIT, RequiredMinutes INT)` — one row per day of `fn_Ta_ResolveSchedule`. `IsEmployed` = `HasEmployment = 1 OR` the employee has no `Hrm_Employments` row (0108 `IsEmployed`); `IsRequiredDay` = `ShiftId IS NOT NULL AND RequiredOneShift = 1`; `IsHoliday` = `DayType = 'Holiday'`; `RequiredMinutes` = Σ `EndOffsetMinutes − StartOffsetMinutes` of `Ta_ShiftPeriods` with `IsWorking = 1 AND IsRequired = 1 AND OtIndex = 0` when `IsEmployed = 1 AND IsRequiredDay = 1` (holidays included), else 0 (R1).
  - `fn_Ta_RosterLeaveDayMinutes(@EmployeeId UNIQUEIDENTIFIER, @FromDate DATE, @ToDate DATE)` RETURNS TABLE `(LeaveRequestId UNIQUEIDENTIFIER, WorkDate DATE, Status NVARCHAR(20), Unit NVARCHAR(10), HalfDaySession NVARCHAR(2) NULL, StartAt DATETIME2(0) NULL, EndAt DATETIME2(0) NULL, Minutes INT)` — `Ta_LeaveRequests.Status IN ('Submitted','Approved')`, one row per (request, work date) in range; intervals of the same request and day merged (minutes summed, earliest start, latest end). Interval bounds exactly as 0143 step 3 (`Day` → first / last required non-OT period; `HalfDay` → two-block rule, else split at `(total + 1) / 2`; `Hour` → stored `StartAt` / `EndAt`); `Minutes` = overlap of those bounds with the day's required non-OT periods; 0 and NULL bounds when the day is not `IsEmployed AND IsRequiredDay AND NOT IsHoliday` (R3).
  - `sp_Ta_Schedule_Roster_GetPaged` re-issued (`CREATE OR ALTER`, parameters and body of 0180 verbatim) with one added key per day in `DaysJson`: `requiredMinutes` from `fn_Ta_RosterDayMinutes` (join on `WorkDate`).
- Produces (C#): `TaRosterDayDto.RequiredMinutes : int`.

- [ ] **Step 1: Write failing parity tests** in `TaRosterMinutesParityTests` (`[TaEngineFact]`, golden catalogue, a test-local `RosterDayAsync(Guid employeeId, DateOnly date)` and `RosterLeaveAsync(...)` that query the two functions inside the fixture transaction). Every case compares with `CalculateDayAsync` of the same employee and date:
  - `RequiredMinutes_EqualsEngine` — theory over patterns `D_HC`, `D_HC_SANG`, `D_CTCT`, `D_NIGHT`, `D_HC_LUNCH`, `D_HC_OT9` on `D0`, `D_HC` on `Holiday` (> 0), `D_HC_OPT` (0), `D_OFF` (0): `fn.RequiredMinutes == engine.RequiredMinutes`.
  - `RequiredMinutes_IsZero_OnAnEmploymentGapDay` (employment ends the day before `D0`; engine 0, fn 0).
  - `LeaveMinutes_EqualEngine` — theory: `Day` on `HC`; `HalfDay AM` / `PM` on `HC` (two blocks); `HalfDay AM` / `PM` on `HC_SANG` (one block, split); `Hour` 10:00–15:00 across the lunch break on `HC`; each paid / unpaid / SI: `fn.Minutes == engine.PaidLeaveMinutes + engine.UnpaidLeaveMinutes + engine.SocialInsuranceLeaveMinutes`.
  - `NightShift_DayLeave_IsTheWholeShift` (`D_NIGHT`, Day leave → `Minutes == engine.RequiredMinutes == 480`, `WorkDate == D0`).
  - `LeaveMinutes_FollowTheCurrentShift_AfterAnOverride` (HalfDay PM inserted for `HC`, then `OverrideAsync(employee, D0, "D_HC_SANG")` → fn equals engine and differs from the stored interval minutes).
  - `LeaveOnHolidayOrDayOff_HasZeroMinutes_ButIsReturned`; `PendingLeave_IsReturned_WithStatusSubmitted`; `DraftRejectedCancelled_AreNotReturned`.
  - `Roster_DaysJson_CarriesRequiredMinutes` (roster SP as an admin over `D0..D0+6` → `requiredMinutes` per day equals `fn_Ta_RosterDayMinutes`).
- [ ] **Step 2: Run** `dotnet test backend/ShdOneErp.Tests --filter FullyQualifiedName~TaRosterMinutesParityTests` on the lane DB — expect FAIL (functions missing).
- [ ] **Step 3: Write migration 0181** (two functions, then the roster SP). Inline TVFs: derived tables and window functions are fine (the "no CTE" rule binds the engine phases, not these); keep each function one `SELECT`.
- [ ] **Step 4: Add `RequiredMinutes`** to `TaRosterDayDto`; apply 0181; re-run Step 2 — expect PASS; run `--filter "FullyQualifiedName~Integration.TaEngine|FullyQualifiedName~TaRosterEmployeeIds"` — expect PASS, no golden changed.
- [ ] **Step 5: Full `check.ps1`, commit** (`feat(ta): roster required minutes and leave minutes on the current shift`).

### Task 2: Requests of the page's employees (0182)

**Files:**
- Create: `database/migrations/20261206_0182_TaRosterRequests.sql`
- Create: `backend/ShdOneErp.Tests/Integration/TaRosterRequestsSqlIntegrationTests.cs`

**Interfaces:**
- Consumes: `fn_Ta_RosterDayMinutes`, `fn_Ta_RosterLeaveDayMinutes` (Task 1); `fn_Ta_CanSee`, `fn_Hrm_AllowedLegalEntities`, `Wf_Instances`, `Ta_RequestApprovalSteps`.
- Produces: `sp_Ta_Schedule_RosterRequests_GetList(@CurrentUserId UNIQUEIDENTIFIER = NULL, @EmployeeIds NVARCHAR(MAX) = NULL, @FromDate DATE = NULL, @ToDate DATE = NULL)` — one result set, one row per (request, work date), ordered `EmployeeId, WorkDate, RequestType, StartAt`. Columns, in order:
  `RequestType NVARCHAR(10)` (`Leave|Mission|Ot|LateEarly`), `RequestId`, `EmployeeId`, `WorkDate DATE`, `Status` (`Submitted|Approved`), `StartAt DATETIME2(0) NULL`, `EndAt DATETIME2(0) NULL`, `Minutes INT`, `RowVersion BINARY(8)`, `CanDecide BIT`, `DecideRoute NVARCHAR(2) NULL` (`Hr|Me`), `DetailScope NVARCHAR(2) NULL` (`hr|me`), `Unit NVARCHAR(10) NULL`, `HalfDaySession NVARCHAR(2) NULL`, `PayType NVARCHAR(20) NULL`, `LeaveTypeName NVARCHAR(200) NULL`, `Mode NVARCHAR(10) NULL`, `Compensation NVARCHAR(10) NULL`, `LateInMinutes INT NULL`, `EarlyOutMinutes INT NULL`, `MissionKind NVARCHAR(20) NULL`.
  - Fail closed → no rows: `@CurrentUserId` NULL / inactive; `@EmployeeIds` NULL, not JSON, no valid GUID, or more than 100 distinct valid GUIDs; dates NULL, `@ToDate < @FromDate`, or `DATEDIFF(DAY, @FromDate, @ToDate) > 30`.
  - Employees: listed ids, `IsDeleted = 0`, `CROSS APPLY fn_Ta_CanSee(@CurrentUserId, N'ta.schedule.view', e.LegalEntityId)`.
  - Leave: from `fn_Ta_RosterLeaveDayMinutes`; `Unit`, `HalfDaySession`; `LeaveTypeName`, `PayType` NULL unless `ta.leave_request.view` at the employee's legal entity (R4).
  - Mission: `Ta_MissionRequestIntervals` per work date (minutes summed, min start / max end), `Unit`, `MissionKind`.
  - OT: `Ta_OtRequests.WorkDate`, `Mode`, `Compensation`, `StartAt` / `EndAt` as stored (NULL for `ByHour`), `Minutes` = the `RequestedMinutes` formula of `fn_Ta_OtRequest_List`.
  - LateEarly: R6.
  - `CanDecide` = `Status = 'Submitted'` AND `Wf_Instances.Status = 'Pending'` AND owner's `UserId` is NULL or ≠ `@CurrentUserId` AND (`AssignedUserId = @CurrentUserId` OR `.approve` at the request's legal entity) AND NOT EXISTS a `Ta_RequestApprovalSteps` row of the instance with `DecidedByUserId = @CurrentUserId` AND (no step rows OR one step row `Status = 'Pending'`).
  - `DecideRoute` (only when `CanDecide = 1`): `Hr` when `.approve` at the request's legal entity, else `Me`. `DetailScope`: `hr` when `.view` at the request's legal entity, else `me` per R5, else NULL.

- [ ] **Step 1: Write failing tests** `TaRosterRequestsSqlIntegrationTests` (`[Collection("SqlServer")]`, skip when the SP is missing, like `TaRosterEmployeeIdsSqlIntegrationTests`; real submissions through `TaLeaveRequestSqlIntegrationTests.World` for workflow rows, `TaApprovalLevelSqlIntegrationTests` setup for two levels; a test-local `GrantAsync(Guid userId, Guid legalEntityId, params string[] codes)` for legal-entity-scoped groups):
  - `OnlySubmittedAndApproved_AreReturned` (one request per status of each type).
  - `NoReasonColumn_IsReturned` (column set equals the Interfaces list exactly).
  - `LeaveType_IsMasked_WithoutLeaveView` (`LeaveTypeName`, `PayType` NULL; with `ta.leave_request.view` both filled).
  - `EmployeeOfAnotherLegalEntity_IsInvisible` (no `ta.schedule.view` there → no rows).
  - `CanDecide_Owner_False`; `CanDecide_Assignee_True_RouteMe`; `CanDecide_ApproveHolder_True_RouteHr`; `CanDecide_DecidedAnEarlierLevel_False` (even holding `.approve`); `CanDecide_Approved_False`.
  - `DetailScope_Hr_WithView_Me_ForAssignee_Null_ForScheduleViewerOnly`.
  - `LateEarly_SpreadsOver_RequiredDays_InRange` (Mon–Sun request, `D_HC` week → 5 rows; `Minutes = LateIn + EarlyOut`).
  - `MultiIntervalLeave_SameDay_IsOneRow` (two Hour intervals → summed minutes, min / max bounds).
  - `Requests_StraddlingTheRange_ReturnOnlyInRangeDays`.
  - `OtByHour_HasNoTimes_AndRequestedMinutes`; `AllMissionKinds_AreReturned`.
  - `FailClosed_Returns_Nothing` (theory: 101 ids, 32 days, non-JSON ids, empty array, NULL user).
- [ ] **Step 2: Run** `--filter FullyQualifiedName~TaRosterRequestsSqlIntegrationTests` — expect every test skipped by the guard with "DB chưa chạy migration 20261206_0182" (the red state for SQL-guarded tests).
- [ ] **Step 3: Write migration 0182.** Compute the eight permission sets once into table variables (`@LeView`, `@LeApprove`, … per type) before the four `UNION ALL` branches.
- [ ] **Step 4: Apply, run** the tests — expect PASS.
- [ ] **Step 5: Full `check.ps1`, commit** (`feat(ta): roster requests read with action flags and leave-type masking`).

### Task 3: Summary of the whole filtered set (0183)

**Files:**
- Create: `database/migrations/20261206_0183_TaRosterSummary.sql`
- Create: `backend/ShdOneErp.Tests/Integration/TaRosterSummarySqlIntegrationTests.cs`

**Interfaces:**
- Consumes: Task 1 functions; the employee filter of `sp_Ta_Schedule_Roster_GetPaged` (0180), copied verbatim.
- Produces: `sp_Ta_Schedule_RosterSummary_Get(@CurrentUserId, @LegalEntityId, @BranchId, @OrgUnitId, @SearchTerm NVARCHAR(100), @FromDate DATE, @ToDate DATE, @EmployeeIds NVARCHAR(MAX) = NULL)` (same types and defaults as the roster SP). Always three result sets:
  - RS1 (one row): `EmployeeCount INT, TooLarge BIT, MaxEmployees INT` (`MaxEmployees` = local constant 500). Invalid input → `(0, 0, 500)`.
  - RS2 (one row per date of the range; empty when invalid or `TooLarge`): `WorkDate, ScheduledCount, WorkingCount, OnLeaveSureCount, MissionCount, MaybeAbsentCount, OtApprovedMinutes, OtPendingMinutes, PlannedMinutes, PlannedMinutesAtRisk` (all INT).
  - RS3 (empty when invalid or `TooLarge`): `WorkDate, ShiftCode, Count` — employed days with a resolved shift code, any day type.
  - Per employee-day, with `R = RequiredMinutes`, `A = MIN(R, Σ approved leave minutes)`, `P = Σ submitted leave minutes`: scheduled ⇔ `R > 0 AND IsHoliday = 0`; on leave for sure ⇔ scheduled AND `A >= R`; working = scheduled AND NOT sure; mission ⇔ working AND an approved mission interval that day; maybe absent ⇔ working AND `A + P >= R`; planned = scheduled ? `R − A` : 0; at risk = `MIN(planned, P)`. OT minutes: approved / submitted OT of every filtered employee that day (`RequestedMinutes` formula).
- Column names leave room for a later `RequiredHeadcount` next to `WorkingCount` (spec 6.1.3); add nothing for it now.

- [ ] **Step 1: Write failing tests** `TaRosterSummarySqlIntegrationTests` (golden fixture data + admin caller):
  - `Summary_CountsTheWholeFilteredSet_NotOnePage` (30 employees; roster page size 25 → summary `ScheduledCount = 30`).
  - `Summary_EmployeeCount_EqualsRosterTotalCount_ForEveryFilter` (theory: none, legal entity, org unit with a child unit, branch, search term, `employeeIds`, an employee whose employment ends mid-range).
  - `ApprovedHalfDayLeave_IsWorking`; `ApprovedFullDayLeave_IsOnLeaveForSure`; `PendingFullDayLeave_IsMaybeAbsent_AndAtRisk` (`PlannedMinutesAtRisk = R`); `ApprovedMission_IsWorking_AndCounted`.
  - `Holiday_IsNotScheduled_AndPlansZero`; `OtMinutes_SplitApprovedAndPending`; `ShiftCounts_PerDay`.
  - `TooLarge_At501Employees` (RS1 `TooLarge = 1`, RS2 / RS3 empty) and `NotTooLarge_At500`.
  - `PlannedMinutes_EqualRequiredMinusApprovedLeave` (cross-check one day against `fn_Ta_RosterLeaveDayMinutes`).
- [ ] **Step 2: Run** `--filter FullyQualifiedName~TaRosterSummarySqlIntegrationTests` — expect FAIL.
- [ ] **Step 3: Write migration 0183** (filter into `#emp` exactly as 0180; count; return early with RS1 when > 500; then one `#day` table from `CROSS APPLY fn_Ta_RosterDayMinutes` + aggregated leave / mission / OT per employee-day; aggregate per date).
- [ ] **Step 4: Apply, run** — expect PASS.
- [ ] **Step 5: Measure** on the lane DB: 500 employees × 31 days (seed in a rolled-back transaction) — record the duration in the task report. Above 2 s: lower `MaxEmployees` to the largest size under 2 s, update the `TooLarge` tests to that number, and say so in the report (spec 7).
- [ ] **Step 6: Full `check.ps1`, commit** (`feat(ta): roster summary per day for the filtered set`).

### Task 4: Backend endpoints

**Files:**
- Modify: `backend/ShdOneErp.Application/Modules/Ta/DTOs/TaScheduleDtos.cs`, `backend/ShdOneErp.Application/Modules/Ta/Interfaces/ITaScheduleServices.cs` (`ITaScheduleReadService`), `backend/ShdOneErp.Application/Modules/Ta/Validators/TaScheduleValidators.cs`, `backend/ShdOneErp.Infrastructure/Persistence/StoredProcedures/ReadServices/TaScheduleReadService.Sp.cs`, `backend/ShdOneErp.Api/Controllers/TaScheduleController.cs`
- Test: `backend/ShdOneErp.Tests/Application/TaRosterOverlayValidatorTests.cs`, `backend/ShdOneErp.Tests/Api/TaRosterOverlayApiTests.cs`, `backend/ShdOneErp.Tests/Integration/TaRosterOverlayReadServiceSqlTests.cs`

**Interfaces:**
- Consumes: Task 2 and Task 3 procedures.
- Produces (JSON camelCase):
  - `GET api/v1/ta/schedule/roster/requests?employeeIds=…&employeeIds=…&fromDate=…&toDate=…` → `IReadOnlyList<TaRosterRequestDto>`; `GET api/v1/ta/schedule/roster/summary?legalEntityId&branchId&orgUnitId&searchTerm&employeeIds&fromDate&toDate` → `TaRosterSummaryDto`. Both `[Authorize(Policy = "Permission:ta.schedule.view")]`, body = one `ApiOk(await _read.…)` line.
  - `TaRosterRequestsQuery { List<Guid>? EmployeeIds; DateTime FromDate; DateTime ToDate }`; `TaRosterSummaryQuery { Guid? LegalEntityId; Guid? BranchId; Guid? OrgUnitId; string? SearchTerm; List<Guid>? EmployeeIds; DateTime FromDate; DateTime ToDate }`.
  - `TaRosterRequestDto` — one property per Task 2 column (`string RequestType`, `Guid RequestId`, `Guid EmployeeId`, `DateTime WorkDate`, `string Status`, `DateTime? StartAt`, `DateTime? EndAt`, `int Minutes`, `byte[]? RowVersion` + `string? RowVersionBase64 => …` as in `TaRequestsDtos`, `bool CanDecide`, `string? DecideRoute`, `string? DetailScope`, `string? Unit`, `string? HalfDaySession`, `string? PayType`, `string? LeaveTypeName`, `string? Mode`, `string? Compensation`, `int? LateInMinutes`, `int? EarlyOutMinutes`, `string? MissionKind`).
  - `TaRosterSummaryDto { int EmployeeCount; bool TooLarge; int MaxEmployees; List<TaRosterSummaryDayDto> Days; List<TaRosterShiftCountDto> ShiftCounts }`; `TaRosterSummaryDayDto` = RS2 columns; `TaRosterShiftCountDto { DateTime WorkDate; string ShiftCode; int Count }`.
  - `ITaScheduleReadService.GetRosterRequestsAsync(TaRosterRequestsQuery q, CancellationToken ct = default) : Task<IReadOnlyList<TaRosterRequestDto>>`; `GetRosterSummaryAsync(TaRosterSummaryQuery q, CancellationToken ct = default) : Task<TaRosterSummaryDto>` (`ExecuteStoredProcedureMultipleAsync`, ids serialised like `GetRosterAsync`).
  - Validators: `TaRosterRequestsQueryValidator` (dates required, `ToDate >= FromDate`, < 31 days, `EmployeeIds` required, 1..`TaRosterQueryValidator.MaxEmployeeIds`); `TaRosterSummaryQueryValidator` (the roster's date, search and id rules, `TaRosterQueryValidator.MaxDays`).

- [ ] **Step 1: Failing tests.** `TaRosterOverlayValidatorTests`: `Requests_RequireOneTo100EmployeeIds` (0 → invalid, 100 → valid, 101 → invalid); `Requests_AtMost31Days`; `Summary_SameRulesAsRoster` (31 valid / 32 invalid, search 101 chars invalid). `TaRosterOverlayApiTests` (reflection, as `TaScheduleImportApiWiringTests`): `RosterRequests_And_Summary_AreGetWithViewPolicy`; `NoNewWriteEndpoint` (the non-GET routes of `TaScheduleController` are exactly the ten of today: `POST assignments`, `PUT assignments/{id:guid}`, `DELETE assignments/{id:guid}`, `POST daily-overrides/bulk`, `PUT daily-overrides/{id:guid}`, `DELETE daily-overrides/{id:guid}`, `POST daily-overrides/import/preview`, `POST daily-overrides/import/commit`, `POST daily-overrides/import/rows/preview`, `POST daily-overrides/import/rows/commit`); 401 / 403 via the authorization pattern of `TaShiftSimulationApiSecurityTests`. `TaRosterOverlayReadServiceSqlTests`: `ReadService_MapsRequestsAndSummary` (rowVersionBase64 non-null, `Days.Count` = range length, `RequiredMinutes` mapped on the roster DTO).
- [ ] **Step 2: Run** `--filter "FullyQualifiedName~TaRosterOverlay"` — expect FAIL (types missing).
- [ ] **Step 3: Implement** DTOs, validators, interface members, SP read service, controller actions (`roster/requests`, `roster/summary`).
- [ ] **Step 4: Run** — PASS; full `check.ps1 -Backend`; commit (`feat(ta): roster requests and summary endpoints`).

### Task 5: Frontend — data layer, mode switch, per-mode cells and legend

**Files:**
- Create: `frontend/src/features/ta/schedule/utils/rosterOverlay.ts`, `frontend/src/features/ta/schedule/components/RosterMarkers.tsx`
- Modify: `frontend/src/features/ta/schedule/types.ts`, `services/taScheduleService.ts`, `hooks/useTaSchedule.ts`, `components/RosterTab.tsx`, `components/RosterGrid.tsx`, `components/RosterParts.tsx` (`RosterLegend`)
- Test: `frontend/src/features/ta/schedule/__tests__/rosterOverlay.test.ts`, `frontend/src/features/ta/schedule/__tests__/RosterModes.test.tsx`, `frontend/src/features/ta/schedule/__tests__/RosterTab.test.tsx` (stub the two new service calls in `beforeEach`; existing assertions unchanged)

**Interfaces:**
- Consumes: Task 4 HTTP contract.
- Produces:
  - Types: `TaRosterDay.requiredMinutes: number`; `TaRosterRequestType = 'Leave' | 'Mission' | 'Ot' | 'LateEarly'`; `TaRosterRequest` (camelCase of `TaRosterRequestDto`, `rowVersionBase64: string | null`, `status: 'Submitted' | 'Approved'`, `decideRoute: 'Hr' | 'Me' | null`, `detailScope: 'hr' | 'me' | null`, no `rowVersion`); `TaRosterRequestsQuery { employeeIds: string[]; fromDate: string; toDate: string }`; `TaRosterSummaryQuery = Omit<TaRosterQuery, 'sortBy' | 'sortOrder' | 'pageNumber' | 'pageSize'>`; `TaRosterSummaryDay`, `TaRosterShiftCount`, `TaRosterSummary` (camelCase of Task 4).
  - `taScheduleService.getRosterRequests(q: TaRosterRequestsQuery): Promise<TaRosterRequest[]>`, `getRosterSummary(q: TaRosterSummaryQuery): Promise<TaRosterSummary>` (ids via the existing `employeeIdsQuery`).
  - `useTaRosterRequests(q: TaRosterRequestsQuery, enabled = true)` key `[...TA_SCHEDULE_QUERY_KEY, 'roster-requests', q]`, enabled only with ≥ 1 id; `useTaRosterSummary(q: TaRosterSummaryQuery, enabled = true)` key `[...TA_SCHEDULE_QUERY_KEY, 'roster-summary', q]`; both `keepPreviousData`.
  - `rosterOverlay.ts`: `type RosterMode = 'overview' | 'shifts' | 'leave' | 'ot' | 'hours'`; `ROSTER_MODE_OPTIONS: { value: RosterMode; label: string; shortLabel: string }[]` = Lịch tổng hợp / Tổng hợp, Bảng phân ca / Phân ca, Ca & Phép & Công tác / Ca & Phép, Lịch tăng ca / Tăng ca, Giờ làm việc / Giờ làm; `ROSTER_MODE_STORAGE_KEY = 'shd.ta.roster.mode'`; `parseRosterMode(raw: string | null | undefined): RosterMode | null`; `resolveRosterMode(urlValue: string | null, readStored: () => string | null): RosterMode` (URL → stored → `'overview'`, a throwing reader counts as nothing stored); `rosterRequestKey(employeeId: string, date: string): string`; `groupRosterRequests(list: readonly TaRosterRequest[]): Map<string, TaRosterRequest[]>`; `rosterDayHours(day: TaRosterDay, requests: readonly TaRosterRequest[]): { plannedMinutes: number; atRiskMinutes: number; isHoliday: boolean }` (Task 3 formulas, R2); `rosterDayMarkers(requests: readonly TaRosterRequest[], mode: RosterMode): { markers: RosterMarker[]; overflow: number }` with `RosterMarker { kind: TaRosterRequestType; pending: boolean; label: string; title: string }`, order Leave → Mission → Ot → LateEarly, at most 3, `leave` mode drops Ot and LateEarly, `ot` mode keeps only Ot; `formatHoursShort(minutes: number): string`.
  - `RosterGrid` props add `mode: RosterMode` and `requestsByKey: Map<string, TaRosterRequest[]>`; `RosterLegend` prop adds `mode`.

- [ ] **Step 1: Failing unit tests** `rosterOverlay.test.ts`: `parseRosterMode('ot') === 'ot'`, `parseRosterMode('foo') === null`; `resolveRosterMode('hours', () => 'ot') === 'hours'`, `resolveRosterMode(null, () => 'ot') === 'ot'`, `resolveRosterMode(null, () => { throw new Error() }) === 'overview'`; `formatHoursShort(480) === '8h'`, `(450) === '7h30'`, `(0) === '0h'`; `rosterDayHours` — required 480 + approved HalfDay 240 + pending Hour 120 → `{ plannedMinutes: 240, atRiskMinutes: 120 }`, approved 600 → planned 0, holiday → `{ 0, 0, isHoliday: true }`; `rosterDayMarkers` — Leave PM approved + Mission + Ot 120 pending + LateEarly → 3 markers + `overflow 1`, labels `Phép PM`, `CT`, `OT 2h`, Ot marker `pending: true`; leave type name only in `title`, and `title` says `Nghỉ phép` when `leaveTypeName` is null.
- [ ] **Step 2: Failing component tests** `RosterModes.test.tsx` (same harness as `RosterTab.test.tsx`): `default_mode_is_overview_and_cells_show_markers`; `mode_from_url_wins_over_storage`; `choosing_a_mode_writes_url_and_storage` (`overview` removes `mode=`); `mode_falls_back_to_overview_on_bad_storage`; `pending_marker_is_dashed_approved_is_solid` (`data-pending="true"` + dashed class); `shifts_mode_renders_today_cells`; `leave_mode_has_no_ot`; `ot_mode_shows_hours_compensation_status`; `hours_mode_shows_planned_and_at_risk` (`8h`, `có thể −2h`, holiday `Lễ`, non-required day muted `0h`); `legend_changes_with_mode`; `requests_query_uses_page_employee_ids_and_range`; `toolbar_stays_one_row` (mode control inside the existing `role="toolbar"` scroll area).
- [ ] **Step 3: Run** `npx vitest run src/features/ta/schedule` — FAIL.
- [ ] **Step 4: Implement.** Mode control first in the toolbar's scroll area: `ChoiceButtons` with `shortLabel`s from `2xl:`, a `CustomSelect size="sm"` below `2xl` (builder may lower the breakpoint if the 1440 check in Task 8 shows room). Marker look is the builder's call (spec 7) as long as a 30px month cell stays legible: month cells show the shift chip plus at most one coloured dot per kind with the text in `title` / `aria-label`. Header buttons stay in every mode (R8). Grid-entry and bulk change keep working in `shifts` mode exactly as today.
- [ ] **Step 5: Run** — PASS; `check.ps1 -Frontend`; commit (`feat(ta-schedule): roster view modes with request markers`).

### Task 6: Frontend — summary row and per-person totals

**Files:**
- Create: `frontend/src/features/ta/schedule/components/RosterSummaryRow.tsx`
- Modify: `frontend/src/features/ta/schedule/utils/rosterOverlay.ts`, `components/RosterGrid.tsx`, `components/RosterTab.tsx`
- Test: `frontend/src/features/ta/schedule/__tests__/rosterOverlay.test.ts`, `frontend/src/features/ta/schedule/__tests__/RosterSummary.test.tsx`

**Interfaces:**
- Consumes: `useTaRosterSummary`, `rosterDayHours`, `groupRosterRequests` (Task 5).
- Produces: `rosterPersonTotals(mode: RosterMode, row: TaRosterRow, requestsByKey: Map<string, TaRosterRequest[]>): { text: string; title: string }`; `rosterSummaryCell(mode: RosterMode, day: TaRosterSummaryDay, shiftCounts: readonly TaRosterShiftCount[]): { main: string; sub: string | null; title: string }`; `ROSTER_SUMMARY_COLLAPSED_KEY = 'shd.ta.roster.summaryCollapsed'`; `RosterGrid` props add `summary: TaRosterSummary | undefined`, `summaryState: 'loading' | 'error' | 'forbidden' | 'ready'`, `onSummaryRetry: () => void`, `summaryCollapsed: boolean`, `onSummaryToggle: () => void`.

- [ ] **Step 1: Failing unit tests**: `rosterPersonTotals` — `overview` → `"5 ngày làm · 1,5 ngày phép"` (R10), `shifts` → today's `formatRosterTotals` text, `leave` → `"1,5 ngày phép · 2 ngày CT"`, `ot` → `"6h OT · chờ 2h"` (no `· chờ` when 0), `hours` → `"36h"`; `rosterSummaryCell` — overview title `"Có ca 12 · Đi làm 10 (công tác 1 · có thể vắng 2) · Nghỉ 2"`, main `"10"`, sub null when everything else is 0; `hours` main `"80h"` sub `"có thể −8h"`; `ot` main `"6h"` sub `"chờ 2h"`; `shifts` main lists counts `"HC 8 · CA2 4"`.
- [ ] **Step 2: Failing component tests** `RosterSummary.test.tsx`: `summary_row_is_sticky_under_header_and_uses_whole_set_counts` (summary 30 employees while the page shows 25); `paging_does_not_refetch_summary`; `filter_change_refetches_summary_with_same_params_as_roster`; `too_large_shows_narrow_filter_message` (`"Lọc hẹp hơn để xem tổng"`, one row); `collapse_toggle_is_remembered` (R9); `summary_error_shows_retry_and_forbidden_shows_403_without_hiding_the_grid`; `summary_loading_shows_skeleton_cells`; `total_column_follows_mode`.
- [ ] **Step 3: Run** `npx vitest run src/features/ta/schedule` — FAIL.
- [ ] **Step 4: Implement** — second sticky row in `<thead>`, `top` under the day header; toggle button in its first cell with `title` / `aria-expanded`; the totals column header tooltip names the mode's measure.
- [ ] **Step 5: Run** — PASS; `check.ps1 -Frontend`; commit (`feat(ta-schedule): roster summary row and per-person totals`).

### Task 7: Frontend — day drawer with change shift, view, approve, reject

**Files:**
- Create: `frontend/src/features/ta/schedule/components/RosterDayDrawer.tsx`, `frontend/src/features/ta/schedule/hooks/useRosterDecide.ts`
- Modify: `frontend/src/features/ta/schedule/components/RosterTab.tsx` (popover → drawer), `components/RosterParts.tsx` (remove `RosterCellPopover`), `frontend/src/features/ta/requests/index.ts` (export lines only: `useDecideLeaveRequest`, `useDecideMissionRequest`, `useDecideOtRequest`, `useDecideLateEarly`, `OtRequestDetailDrawer` already exported — add only what is missing)
- Test: `frontend/src/features/ta/schedule/__tests__/RosterDayDrawer.test.tsx`, `frontend/src/features/ta/schedule/__tests__/RosterTab.test.tsx` (the two popover tests become drawer tests with the same assertions: change-shift prefill, no edit permission → no button)

**Interfaces:**
- Consumes: `TaRosterRequest` (Task 5); `LeaveRequestDetailDrawer` / `MissionRequestDetailDrawer` / `OtRequestDetailDrawer` / `LateEarlyRequestDetailDrawer` (`{ requestId: string | null; onClose: () => void; scope: TaRequestScope }`), `RequestActionDialog`, `RequestStatusBadge`, `useDecide*` (all from `../../requests`); `DayDetail`, `BulkOverrideDrawer` (unchanged).
- Produces:
  - `useRosterDecide(): { decide(request: TaRosterRequest, approve: boolean, comment: string | null): Promise<unknown>; isPending: boolean; error: unknown; reset(): void }` — calls all eight `useDecide*(scope)` hooks unconditionally, picks by `requestType` and `decideRoute` (`Hr` → `'hr'`, `Me` → `'me'`), payload `{ comment, rowVersionBase64 }`, and on success invalidates `TA_SCHEDULE_QUERY_KEY` (roster, requests, summary).
  - `RosterDayDrawer` props `{ row: TaRosterRow | null; day: TaRosterDay | null; requests: readonly TaRosterRequest[]; today: string; onClose: () => void; onChangeShift: (row: TaRosterRow, day: TaRosterDay) => void }`. Title `dd/MM · <EmployeeNameTag>` (name + code). Blocks: "Ca" (`DayDetail` + "Đổi ca ngày này" inside `<Can permission={TA_SCHEDULE_EDIT_PERMISSION}>`, disabled without employment as today); one card per request (type label, time / session / hours, `RequestStatusBadge`, leave type only when returned); "Xem đơn" only when `detailScope` is set; "Duyệt" / "Từ chối" only when `canDecide`. No reminder button (spec 6.4: render nothing).

- [ ] **Step 1: Failing tests** `RosterDayDrawer.test.tsx`: `opens_on_cell_click_with_date_name_code_title`; `change_shift_button_only_with_schedule_edit` (opens `BulkOverrideDrawer` prefilled with employee + date); `view_button_hidden_when_detailScope_null_and_opens_detail_drawer_with_scope`; `approve_reject_hidden_without_canDecide`; `approve_uses_hr_route_when_decideRoute_Hr` / `uses_me_route_when_Me` (asserts the service method called, e.g. `taLeaveRequestService.approve` vs `myTaRequestService.approveLeave`, with `rowVersionBase64`); `reject_requires_reason`; `decide_success_refetches_roster_requests_and_summary`; `decide_conflict_shows_dialog_error_and_refetches`; `masked_leave_shows_Nghỉ_phép_only`; `drawer_loading_and_empty_day_states` (no requests → only the "Ca" block, no empty-state sentence).
- [ ] **Step 2: Run** `npx vitest run src/features/ta/schedule` — FAIL.
- [ ] **Step 3: Implement** the hook, the drawer, and the swap in `RosterTab` (the drawer reads the active cell's requests from the same `groupRosterRequests` map the grid uses).
- [ ] **Step 4: Run** `npx vitest run src/features/ta` — PASS; `check.ps1 -Frontend`; commit (`feat(ta-schedule): roster day drawer with shift change and request decisions`).

### Task 8: Browser check and docs

**Files:**
- Modify: `docs/hrm/TA_CORE_SPEC_V1.md` (§7 API: two endpoints; §8 screens: roster modes, summary row, day drawer; masking rule 6.3), `docs/10_ADR.md` (only if the reviewer of Tasks 1–3 asks for an ADR on "roster numbers recomputed from the current shift, never from stored intervals"; otherwise untouched), `docs/wiki/ta-core-build.md` (dated entry: tasks, commits, migrations 0181–0183, `TooLarge` measurement, R1–R10)

- [ ] **Step 1:** Do not apply 0181–0183 to `ShdOneErpDb` without the owner's go-ahead in chat (backup first per `docs/wiki/agent-playbook.md`); otherwise point a preview at a lane DB migrated with them.
- [ ] **Step 2:** In the browser as the dev agent account (`docs/wiki/agent-playbook.md`, "Signing in as an agent"), on `/ta/schedule`: each of the five modes in week / 2 weeks / month; a pending and an approved leave of the same person (dashed vs solid); summary row with a filter > 500 (message) and a narrow one; approve one pending request from the drawer on the lane DB and see roster, markers and summary update; a user without `ta.leave_request.view` sees "Nghỉ phép" only; a user without `ta.schedule.view` gets 403. Check 1280×540, 1440×800, 900×600, 375×812, light + dark, toolbar one row, `document.documentElement.scrollWidth === clientWidth`. Lower the mode-switch breakpoint (Task 5) only if the 1440 check shows room. Write findings into the task report.
- [ ] **Step 3:** Update the docs above; full `check.ps1`; commit (`docs(ta): roster overlay`).
