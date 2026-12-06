# Ca làm việc: Sao chép + Giả lập công — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** HR copies a shift in one click and simulates a hypothetical day on a saved shift, getting every timecard number from the real timecard engine.

**Architecture:** Split each input phase of the SQL timecard engine into a source procedure (reads real employee data into a source temp table) and a transform phase (reads only the source table + temp tables + configuration). A second orchestrator `sp_Ta_Timecard_Simulate` fills the source tables from user input and runs the same phases. A POST endpoint on the setup controller wraps it; the setup page gets "Sao chép" and "Giả lập" row actions.

**Deviation from the spec (planner's call):** spec §6.2 says the input lists go in table-valued parameters; `SpExecutor` only supports `dbo.GuidList`, and `OPENJSON` is already used by TA read procedures (0113, 0125, 0126), so the lists travel as one `@InputJson NVARCHAR(MAX)` instead. Same contract otherwise.

**Tech Stack:** SQL Server stored procedures (hand-written migrations), .NET 10 (Application / Infrastructure / Api, Dapper via `ISpExecutor`), xUnit SQL integration tests (`TaGoldenFixture`), React 18 + TS + TanStack Query + RHF + zod + Vitest.

**Spec:** `docs/superpowers/specs/2026-12-05-ta-shift-copy-simulation-design.md` (approved 06/12/2026). Read it before any task.

## Global Constraints

- Branch `feature/ta-core`; never touch `main`; never push. Commit only explicit paths (the owner has uncommitted UI edits in the main checkout). Commit with `git commit -F <file>`; end messages with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Follow `.scratch/ta-core/IMPLEMENTER.md` (worktree, lane DB via `database/scripts/lane-db.ps1`, one full `check.ps1` at the end of each task after merging `feature/ta-core`, logs named after the task).
- Migrations: `database/migrations/YYYYMMDD_NNNN_PascalCase.sql`, idempotent (`CREATE OR ALTER`), never edit an applied file. Take numbers from `docs/wiki/migration-ledger.md` (next free was 0177 on 05/12/2026) and record them there.
- Engine rules from 0108 header stay: read-only, no transaction, no NOLOCK, no dynamic SQL, no CTE, set-based on (EmployeeId, WorkDate), every phase returns early when its temp tables are missing.
- Simulation writes nothing and reads no employee table.
- API errors `{ code, message, errors, traceId }`; every action has an explicit policy.
- UI: Vietnamese, `SideDrawer` (70/100), `controlSize` sizes, RHF + zod, `StatusBadge` for status, 6 UI states, one main label + at most one data sub-line (Rule 25 §6), 4 viewports (1280×540, 1440×800, 900×600, 375×812).
- Enum values used by the engine: units `Hour | HalfDay | Day`, half-day session `AM | PM`, OT mode `TimeRange | ByHour`, compensation `Pay | CompOff`, leave pay type `Paid | Unpaid | SocialInsurance`.

## Review Focus

1. **Overnight shift + punches after midnight** (e.g. shift 22:00–06:00, out at 06:10 next day) — times are minutes from 00:00 of the work date, > 1440 = next day; expect the same result as a real night-shift employee. Test in Task 2 parity set.
2. **Only one punch** (in without out, or out without in) — expect missing-log status and `CardCountIfMissingLog` behaviour, same as real. Test in Task 2.
3. **Leave type scoped to another legal entity, or inactive shift** — a leave type not usable in the chosen legal entity (another legal entity, inactive, or unit not allowed) → 404 `TA_SIMULATION_NOT_FOUND`, as Task 3's interface says; in the UI the leave-type list is filtered by scope and a legal-entity change clears an out-of-scope leave row, so the form shows "Chọn loại nghỉ." instead of sending it (corrected after the final review, which found this line said 400); inactive shift → still simulates. Tests in Task 3.
4. **Overlapping inputs** (leave and mission on the same hours, two OT ranges overlapping) — expect the engine's overlap flags/notes, never a crash. Test in Task 2.
5. **Shift with `IsAttendanceExempt`** — punches ignored, full hours; result equals a real exempt-shift employee. Test in Task 2.

---

### Task 1: Engine — source tables (no behaviour change)

**Files:**
- Create: `database/migrations/20261206_0177_TaEngineSourceTables.sql`
- Create: `backend/ShdOneErp.Tests/Integration/TaEngine/TaEngineSourceBoundaryTests.cs`
- Modify: `docs/wiki/migration-ledger.md`

**Interfaces:**
- Produces (SQL, all created by the orchestrator, read by phases):
  - `#DaySrc(EmployeeId, WorkDate, LegalEntityId, BranchId, OrgUnitId, PeriodId, PeriodStatus, ScheduleSource, DailyPatternId, ShiftId, ResolvedDayType, HolidayName, RequiredOneShift, HasEmployment, IsBeforeJoined, IsAfterStopped, ProfileIsExempt)` — exactly what Context needs from employee data; Context derives every other `#Day` column from it + `Ta_Shifts`.
  - `#LateEarlySrc(EmployeeId, WorkDate, LateInMinutes, EarlyOutMinutes)` — sum of approved late/early requests per day.
  - `#LeaveSrc(EmployeeId, WorkDate, LeaveRequestId, LeaveTypeId, Unit, HalfDaySession, StartAt, EndAt)`
  - `#MissionSrc(EmployeeId, WorkDate, MissionRequestId, Unit, HalfDaySession, StartAt, EndAt)`
  - `#LogSrc(EmployeeId, LogTime, IsOutOfZone, Source, LogId)` — active logs, same −1…+3 day read range as today, not yet window-filtered.
  - `#OtSrc(EmployeeId, WorkDate, OtRequestId, Mode, StartAt, EndAt, BeforeNonOtHours, CenterNonOtHours, AfterNonOtHours, Compensation, CreatedAtUtc)`
  - Source procedures, signature `(@LegalEntityId UNIQUEIDENTIFIER, @FromDate DATE, @ToDate DATE)`: `sp_Ta_Timecard_Src_Context` (fills `#Emp` and `#DaySrc`), `sp_Ta_Timecard_Src_Allowance`, `sp_Ta_Timecard_Src_Leave`, `sp_Ta_Timecard_Src_Mission`, `sp_Ta_Timecard_Src_Logs`, `sp_Ta_Timecard_Src_OtIntervals`.
  - Re-issued: `sp_Ta_Timecard_Calculate` (creates the six source tables, calls `Src_X` immediately before `Calc_X`; parameters and result sets unchanged) and the six input phases `sp_Ta_Timecard_Calc_{Context,Allowance,Leave,Mission,Logs,OtIntervals}` reading the source tables instead of employee tables. Compute phases untouched.

- [ ] **Step 1: Write the failing guard test** `TaEngineSourceBoundaryTests` (`[TaEngineFact]`), reading `OBJECT_DEFINITION(OBJECT_ID(...))`:
  - `InputPhases_ReadNoEmployeeTables`: for each of the six `sp_Ta_Timecard_Calc_*` input phases, the definition contains none of `Hrm_Employees`, `Hrm_Employments`, `fn_Ta_ResolveSchedule`, `Ta_DailyOverrides`, `Ta_EmployeeTimeProfiles`, `Ta_TimecardPeriods`, `Ta_LateEarlyRequests`, `Ta_LeaveRequests`, `Ta_LeaveRequestIntervals`, `Ta_MissionRequests`, `Ta_MissionRequestIntervals`, `Ta_AttendanceLogs`, `Ta_OtRequests`.
  - `SourceProcedures_Exist`: the six `sp_Ta_Timecard_Src_*` exist.
- [ ] **Step 2: Run it on the lane DB** — `dotnet test backend/ShdOneErp.Tests --filter FullyQualifiedName~TaEngineSourceBoundaryTests` — expect FAIL (phases still read employee tables).
- [ ] **Step 3: Write migration 0177.** Move each employee read verbatim into its `Src_X` procedure; the `Calc_X` body keeps its transform unchanged except that the source `SELECT … INTO #LvSrc / #MsSrc / #OtSrc` becomes a read of `#LeaveSrc / #MissionSrc / #OtSrc` joined to `#Day` and configuration (`Ta_LeaveTypes.PayType` stays in `Calc_Leave`). Context: the single `#Day` insert becomes `Src_Context` → `#DaySrc` (resolve + employment + period + profile exempt) and `Calc_Context` → `#Day` (derived flags + `Ta_Shifts` columns + `IsExempt = ProfileIsExempt OR shift exempt`). Logs: `#RawLog` is filled from `#LogSrc` filtered by `#LogWindow` in `Calc_Logs`.
- [ ] **Step 4: Apply and re-run** the guard test — expect PASS.
- [ ] **Step 5: Regression** — `dotnet test backend/ShdOneErp.Tests --filter "FullyQualifiedName~Integration.TaEngine"` — expect all 186 `[TaEngineFact]` + service SQL tests PASS with **no expected value changed** (any diff in a golden file = stop and fix the migration, never the expectation).
- [ ] **Step 6: Timing check** — run `sp_Ta_Timecard_Calculate` for the largest legal entity on the lane DB for one month before (on `feature/ta-core` without 0177) and after; record both durations in the task report. More than +20 % = stop and report.
- [ ] **Step 7: Record 0177 in the migration ledger, full `check.ps1 -Database <lane>`, commit** (`feat(ta-engine): read employee data through source tables`).

### Task 2: Engine — `sp_Ta_Timecard_Simulate`

**Files:**
- Create: `database/migrations/20261206_0178_TaTimecardSimulate.sql`
- Create: `backend/ShdOneErp.Tests/Integration/TaEngine/TaEngineSimulateParityTests.cs`
- Modify: `backend/ShdOneErp.Tests/Integration/TaEngine/TaGoldenFixture.cs` (add `SimulateAsync`)
- Modify: `docs/wiki/migration-ledger.md`

**Interfaces:**
- Consumes: Task 1 source tables and phases.
- Produces: `sp_Ta_Timecard_Simulate(@CurrentUserId UNIQUEIDENTIFIER, @LegalEntityId UNIQUEIDENTIFIER, @ShiftId UNIQUEIDENTIFIER, @DayKind NVARCHAR(10), @InputJson NVARCHAR(MAX), @IsDebug BIT = 1)`.
  - `@DayKind`: `Required` (RequiredOneShift 1, DayType Workday), `Optional` (RequiredOneShift 0, DayType Workday → OtDayType Weekend), `Holiday` (ResolvedDayType Holiday, HolidayName `N'Ngày lễ (giả lập)'`).
  - `@InputJson` (parsed with `OPENJSON`; all times = minutes from 00:00 of the work date, 0…2880):
    `{"punches":[{"minute":492,"outOfZone":false}], "leaves":[{"leaveTypeId":"…","unit":"HalfDay","halfDaySession":"PM","startMinute":null,"endMinute":null}], "missions":[{"unit":"Hour","halfDaySession":null,"startMinute":600,"endMinute":720}], "ots":[{"mode":"TimeRange","startMinute":1080,"endMinute":1200,"beforeHours":null,"centerHours":null,"afterHours":null,"compensation":"Pay"}], "lateEarly":{"lateInMinutes":0,"earlyOutMinutes":0}}`
  - Work date constant `'2026-01-05'`; virtual employee `NEWID()`; each OT row gets `OtRequestId = NEWID()`, leave/mission rows get `NEWID()` request ids; `CreatedAtUtc` = array order.
  - Fail-closed checks → both result sets empty: any parameter NULL; `fn_Ta_CanSee(@CurrentUserId, N'ta.setup.view', @LegalEntityId)` empty; shift missing / deleted / scoped to another legal entity; any leave type not usable for the legal entity; malformed JSON (`ISJSON = 0`); more than 10 punches, 3 leaves, 2 missions, 3 OT rows.
  - Result sets: RS1 + RS2 exactly as `sp_Ta_Timecard_Calculate`; when `@IsDebug = 1` also the debug sets `PeriodCalculation` and `Timeline` in the 0108 shapes (same column lists, same order).

- [ ] **Step 1: Add `SimulateAsync(Guid shiftId, string dayKind, object input, Guid? userId = null)` to `TaGoldenFixture`** (Dapper `QueryMultipleAsync`, input serialised with `System.Text.Json` camelCase).
- [ ] **Step 2: Write failing parity tests** in `TaEngineSimulateParityTests`. Each test seeds a real employee with the fixture helpers, runs `CalculateDayAsync` for a real date of the right kind, runs `SimulateAsync` with the equivalent input, and asserts every RS1 column equal except `EmployeeId`, `WorkDate`, `PeriodStatus`, plus RS2 rows equal except ids/dates. Cases (reuse existing golden setups where they exist):
  - `Parity_FullDay_OnTime`, `Parity_LateAndEarly`, `Parity_MissingOutPunch`, `Parity_LeaveDay_Paid`, `Parity_LeaveHalfDay_Unpaid_PM`, `Parity_LeaveHour_SocialInsurance`, `Parity_MissionHour`, `Parity_OtTimeRange_Pay`, `Parity_OtByHour_CompOff`, `Parity_NightShift_OutAfterMidnight`, `Parity_OptionalDay_Ot` (pattern `D_HC_OPT`), `Parity_Holiday_WorkAndOt`, `Parity_ExemptShift_IgnoresPunches`, `Parity_LeaveOverlapsMission`, `Parity_LateEarlyRequestAllowance`.
- [ ] **Step 3: Write failing safety tests**: `Simulate_WritesNothing` (row counts of every `Ta_%` and `Hrm_%` table equal before/after), `Simulate_NoSetupView_ReturnsEmpty`, `Simulate_ShiftOfOtherLegalEntity_ReturnsEmpty`, `Simulate_InactiveShift_Works`, `Simulate_TooManyPunches_ReturnsEmpty`, `Simulate_MalformedJson_ReturnsEmpty`.
- [ ] **Step 4: Run** `--filter FullyQualifiedName~TaEngineSimulate` — expect FAIL (`sp_Ta_Timecard_Simulate` does not exist yet).
- [ ] **Step 5: Write migration 0178** — the orchestrator creates the same temp tables as `sp_Ta_Timecard_Calculate` (copy the column lists verbatim from 0108 + 0177), fills `#Emp`, `#DaySrc` (shift's legal entity scope, `ShiftId`, `RequiredOneShift`/`ResolvedDayType`/`HolidayName` from `@DayKind`, `HasEmployment 1`, `IsBeforeJoined 0`, `IsAfterStopped 0`, `ProfileIsExempt 0`, no period) and the five other source tables from `@InputJson`, then calls `Calc_Context`, inserts `#DayCalc`, then every phase in the same order as `sp_Ta_Timecard_Calculate`, without any `Src_*`.
- [ ] **Step 6: Run** the Task 2 tests + the whole `Integration.TaEngine` folder — expect PASS.
- [ ] **Step 7: Ledger, full `check.ps1`, commit** (`feat(ta-engine): simulate one day on a saved shift`).

### Task 3: Backend API

**Files:**
- Create: `backend/ShdOneErp.Application/Modules/Ta/DTOs/TaShiftSimulationDtos.cs`
- Create: `backend/ShdOneErp.Application/Modules/Ta/Interfaces/ITaShiftSimulationServices.cs`
- Create: `backend/ShdOneErp.Application/Modules/Ta/Services/TaShiftSimulationService.cs`
- Create: `backend/ShdOneErp.Infrastructure/Persistence/StoredProcedures/ReadServices/TaShiftSimulator.Sp.cs`
- Modify: `backend/ShdOneErp.Api/Controllers/TaSetupController.cs`, DI registration (where `ITaTimecardEngine` is registered)
- Test: `backend/ShdOneErp.Tests/Application/TaShiftSimulationServiceTests.cs`, `backend/ShdOneErp.Tests/Integration/TaEngine/TaShiftSimulationSqlIntegrationTests.cs`, `backend/ShdOneErp.Tests/Api/TaShiftSimulationApiSecurityTests.cs`

**Interfaces:**
- Consumes: `sp_Ta_Timecard_Simulate` (Task 2); `TaTimecardEngineDayRow`, `TaTimecardEngineOtRow`, `TaCompOffConversion.Earnings` (existing).
- Produces (JSON camelCase over HTTP):
  - `POST /api/v1/ta/setup/shifts/{id}/simulate`, policy `Permission:ta.setup.view`.
  - `TaShiftSimulationRequest { Guid LegalEntityId; string DayKind; List<TaSimPunch> Punches; List<TaSimLeave> Leaves; List<TaSimMission> Missions; List<TaSimOt> Ots; TaSimLateEarly? LateEarly }`
    - `TaSimPunch { int Minute; bool OutOfZone }`
    - `TaSimLeave { Guid LeaveTypeId; string Unit; string? HalfDaySession; int? StartMinute; int? EndMinute }`
    - `TaSimMission { string Unit; string? HalfDaySession; int? StartMinute; int? EndMinute }`
    - `TaSimOt { string Mode; int? StartMinute; int? EndMinute; decimal? BeforeHours; decimal? CenterHours; decimal? AfterHours; string Compensation }`
    - `TaSimLateEarly { int LateInMinutes; int EarlyOutMinutes }`
  - `TaShiftSimulationResult { TaTimecardEngineDayRow Day; IReadOnlyList<TaTimecardEngineOtRow> OtRows; int CompOffCreditMinutes; IReadOnlyList<TaSimPeriodRow> Periods; IReadOnlyList<TaSimSegmentRow> Segments }` — `TaSimPeriodRow` / `TaSimSegmentRow` mirror the 0108 debug sets `PeriodCalculation` / `Timeline`.
  - `ITaShiftSimulationService.SimulateAsync(Guid shiftId, TaShiftSimulationRequest request, CancellationToken ct) : Task<Result<TaShiftSimulationResult>>` (use the project's existing result/error type — same as `ITaSetupWriteService`).
  - `ITaShiftSimulator.SimulateAsync(Guid currentUserId, Guid shiftId, TaShiftSimulationRequest request, CancellationToken ct) : Task<TaShiftSimulationResult?>` (Infrastructure; `null` when RS1 is empty).
  - Error codes: `TA_SIMULATION_INVALID_INPUT` (400, `errors` keyed by field path e.g. `punches[1].minute`), `TA_SIMULATION_NOT_FOUND` (404: shift not found / not visible / leave type not usable — the SP returned nothing).

- [ ] **Step 1: Failing validation tests** in `TaShiftSimulationServiceTests`: `DayKind_MustBe_Required_Optional_Holiday`; `Minutes_MustBe_0_To_2880`; `Leave_HalfDay_NeedsSession_AM_PM`; `Leave_Hour_NeedsStartBeforeEnd`; `Ot_TimeRange_NeedsStartBeforeEnd`; `Ot_ByHour_NeedsAtLeastOneHourValue`; `Compensation_MustBe_Pay_CompOff`; `Limits_10Punches_3Leaves_2Missions_3Ots`; `EmptySpResult_Maps_To_TA_SIMULATION_NOT_FOUND`; `CompOffCredit_Is_Sum_Of_TaCompOffConversion_Earnings` (90 min CompOff at 150 % → 135).
- [ ] **Step 2: Run** `--filter FullyQualifiedName~TaShiftSimulationServiceTests` — expect FAIL.
- [ ] **Step 3: Implement** DTOs, service (validate → `ITaShiftSimulator` → `CompOffCreditMinutes = TaCompOffConversion.Earnings(otRows).Sum(e => e.Minutes)`), simulator (`ExecuteStoredProcedureMultipleAsync("sp_Ta_Timecard_Simulate", …)`, `InputJson` = `JsonSerializer.Serialize(request-lists, camelCase)`, timeout `TaTimecardEngine.CommandTimeout`), controller action (thin: call service, map result), DI.
- [ ] **Step 4: SQL integration test** `TaShiftSimulationSqlIntegrationTests.Service_EndToEnd_FullDay` with `TaTransactionSpExecutor`: seeded shift, full-day punches → `Day.RecognizedCardCount == ShiftCardCount`.
- [ ] **Step 5: API security tests** `TaShiftSimulationApiSecurityTests`: no auth → 401; signed in without `ta.setup.view` → 403; with `ta.setup.view` only (no manage) → 200 path reachable; add the action to `ControllerActionPolicyGuardTests` expectations if that guard requires listing.
- [ ] **Step 6: Run** the three test classes — PASS; full `check.ps1`; commit (`feat(ta): shift simulation endpoint`).

### Task 4: Frontend — "Sao chép" shift

**Files:**
- Modify: `frontend/src/features/ta/setup/pages/TaSetupPage.tsx` (row action), `frontend/src/features/ta/setup/components/TaCatalogDrawer.tsx` (create-from-item mode)
- Test: `frontend/src/features/ta/setup/__tests__/TaSetupPage.test.tsx`

**Interfaces:**
- Produces: `TaCatalogDrawer` prop `copyFrom?: TaAnyCatalogItem | null` — when set, drawer is in create mode, form defaults = `catalog.defaults(copyFrom)` with `code: ''` and `name: '<name> (bản sao)'`, title = catalog `createLabel`, saves through the create mutation. Shift periods come along because `defaults(item)` already maps them.

- [ ] **Step 1: Failing tests** in `TaSetupPage.test.tsx`: `copy_button_only_with_manage_permission`; `copy_opens_create_drawer_prefilled_code_empty_name_suffixed` (shift with 2 periods → 2 period rows prefilled, code input empty, name "Ca 1 (06:00-14:00) (bản sao)"); `copy_save_posts_create_not_update`.
- [ ] **Step 2: Run** `npx vitest run src/features/ta/setup` — FAIL.
- [ ] **Step 3: Implement** the `Copy` (lucide) ghost `xs` button left of "Sửa", `title`/`aria-label` `Sao chép <tên>`, only on the shifts catalog (other catalogs: the builder may enable it if `defaults(item)` already works unchanged for them — say which in the report), inside `<Can permission={MANAGE_PERMISSION}>`; widen the actions column so three icons fit.
- [ ] **Step 4: Run** — PASS; full `check.ps1 -Frontend`; commit (`feat(ta-setup): copy a shift`).

### Task 5: Frontend — "Giả lập" drawer

**Files:**
- Create: `frontend/src/features/ta/setup/components/ShiftSimulationDrawer.tsx`, `frontend/src/features/ta/setup/components/ShiftSimulationResult.tsx`, `frontend/src/features/ta/setup/utils/simulationForm.ts`
- Modify: `frontend/src/features/ta/setup/services/taSetupService.ts`, `frontend/src/features/ta/setup/hooks/useTaSetup.ts`, `frontend/src/features/ta/setup/types.ts`, `frontend/src/features/ta/setup/pages/TaSetupPage.tsx`
- Test: `frontend/src/features/ta/setup/__tests__/shiftSimulation.test.tsx`, `frontend/src/features/ta/setup/__tests__/simulationForm.test.ts`

**Interfaces:**
- Consumes: Task 3 HTTP contract.
- Produces: `taSetupService.simulateShift(shiftId: string, body: TaShiftSimulationRequest): Promise<TaShiftSimulationResult>`; `useSimulateShift()` (TanStack `useMutation`); `simulationForm.ts`: `toMinutes(hhmm: string, nextDay: boolean): number`, `fromMinutes(m: number): { hhmm: string; nextDay: boolean }`, `simulationSchema` (zod, same rules as Task 3 Step 1), `defaultSimulationValues(shift: TaShift, legalEntityId: string)` (one punch pair at the shift's start/end offsets, day kind `Required`).

- [ ] **Step 1: Failing unit tests** `simulationForm.test.ts`: `toMinutes('06:10', true) === 1810`; `fromMinutes(1810)` → `{ hhmm: '06:10', nextDay: true }`; defaults for shift 22:00–06:00 → punches `[1320, 1800]`; schema rejects HalfDay without session and minute 2881.
- [ ] **Step 2: Failing component tests** `shiftSimulation.test.tsx` (MSW / service mock as the other setup tests do): `opens_from_row_and_auto_calculates_once`; `shows_card_breakdown_hours_late_early_ot_by_rate_compoff_credit` (asserts "1,0" công, "OT 150 %: 2h", "Nghỉ bù +2h15"); `zero_values_are_muted_not_explained` (no sentence for zeros); `recalculate_sends_minutes_body` (asserts request body); `error_shows_traceId_and_retry`; `403_shows_forbidden_state`; `400_maps_field_errors_under_inputs`; `button_hidden_without_setup_view`.
- [ ] **Step 3: Run** `npx vitest run src/features/ta/setup` — FAIL.
- [ ] **Step 4: Implement** per spec §6.4 sketch: `SideDrawer` title "Giả lập ca <mã>"; legal entity select limited to the shift's scope (shared shift → user's legal entities; scoped shift → fixed); day kind select labels "Ngày làm bắt buộc" / "Ngày nghỉ tuần có ca" / "Ngày lễ"; repeatable rows for punches / leaves (leave types from the existing leave-type catalog hook filtered to the legal entity) / missions / OT; "Tính lại" button `md`; result block: main numbers with tooltips, OT per rate from `otRows`, comp-off credit, `StatusBadge` for `calculationStatus`, collapsed "Diễn giải" table of `periods` and `segments`. Row action icon `Calculator`, `title`/`aria-label` `Giả lập <tên>`, inside `<Can permission={VIEW_PERMISSION}>`.
- [ ] **Step 5: Run** — PASS; `check.ps1 -Frontend`; commit (`feat(ta-setup): simulate a day on a shift`).

### Task 6: Verify in the browser, docs

**Files:**
- Modify: `docs/hrm/TA_CORE_SPEC_V1.md` (§2 engine structure: source tables + simulate orchestrator; §7 setup: copy + simulate), `docs/10_ADR.md` (amend the engine ADR: source procedures), `docs/wiki/ta-core-build.md` (dated entry with commits)

- [ ] **Step 1:** Apply 0177–0178 to `ShdOneErpDb` only with the owner's go-ahead in chat (backup first per playbook); otherwise verify on the lane DB with a preview pointed at it.
- [ ] **Step 2:** In the browser (dev agent account, setup screens only — no save other than one copied shift on the lane DB): copy a shift, simulate HC full day / late 12' / half-day unpaid / OT 18:00–20:00 / night shift; compare one case with a real timecard day on the lane DB; check the 4 viewports, no page-level horizontal scroll, light + dark.
- [ ] **Step 3:** Update the docs above; full `check.ps1`; commit (`docs(ta): shift copy and simulation`).
