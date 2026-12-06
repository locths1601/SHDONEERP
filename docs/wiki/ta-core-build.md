# TA core build

Goal set by the owner on 2026-12-05: "tiếp tục hoàn thành core Công, phép" — finish packages TA-2 … TA-5 of
`docs/hrm/TA_CORE_SPEC_V1.md` §9 on top of TA-0/TA-1.

## Status history

- 2026-12-03 — spec approved, TA-DEC-01…10 decided (spec §11).
- 2026-12-04 — TA-0: schema (33 `Ta_*` tables), module, permissions, feature registry (migrations 0098, 0099).
- 2026-12-04/05 — TA-1: setup catalogs, schedule assignments, daily shift changes, resolver, roster, employee
  calendar; backend review against `.claude/rules`; UI/UX upgrade; server-side sorting (migrations 0100–0103).
  Recorded in spec §9.1–9.3. All of it is in baseline commit `22e117b`.
- 2026-12-05 — coordinated build started: three exploration notes sets written, baseline committed on
  `feature/ta-core`, tickets drafted (37 feature tickets + environment tickets).

- 2026-12-05 — tickets published in `1051c33` (E01–E03, T01–T37; frontier E01, E02, T01, T02, T03). The
  publisher added E01+E02 as blockers of T04, T10, T11, T19 and moved the service user (A19) into T17.
- 2026-12-05 — T03 merged in `687c4de`.

- 2026-12-05 — T01 merged (implementer commit `484b1ab`): backend TA seams. Tests 1317 → 1329, EF model unchanged.

- 2026-12-05 — E02 merged in `0632f71`; dev agent account created on the dev database.

- 2026-12-05 — T02 merged in `713db67` (implementer commit `2e6a53d`): frontend TA seams; `features/ta` split
  into `setup/`, `schedule/`, `shared/`. Frontend tests 313 → 337. Not checked in a browser on that date.

- 2026-12-05 — E01 merged in `fdd6c1e`. All of wave 0 (E01, E02, T01, T02, T03) was on the branch that day.
- 2026-12-05 — merged during the day (per-ticket detail in each ticket's `## Result`; merge commits in
  `git log --merges feature/ta-core`): E03, T04, T05, T06, T07, T10, T11, T12, T13, T14, T15 (+ follow-up 0134),
  T16, T17, T18, T19, T20, T21, T22, T24, T30, T37.
- 2026-12-05 — T20 merged in `a098a71` after one conflict: T18 and T20 both added handler registrations at the
  end of `TaTimecardRegistration.Register`; both kept. Area registration files are a merge hot spot when two
  tickets add handlers to the same area. Backend check of `a098a71` in the integration worktree: PASS, 2168
  passed / 2 skipped (frontend not re-run; T20 touched no frontend file).
- 2026-12-05 — T23 merged in `c57bfa2` (no conflict). Backend check of `829c311` in the integration worktree:
  PASS, 2183 passed / 2 skipped.
- 2026-12-05 — T35 merged in `863f09a`, status "implemented": done only when the owner answers Q-UNIT-1 (the
  notes-04 default sits alone in `TaUnitApprovalPolicy`; notes 02 S13 proposes another). Its approval reset runs
  from `SavingChanges` (`TaPeriodsApprovalResetOnSave`), so writes through `ExecuteUpdate` or raw SQL do not reset
  approvals; T32's override entities must implement `ITaTimecardDayDependent`. The T19 approval kernel is typed to
  requests, so T35 has its own service. Its first check failed once in `GradeScalesPage.test.tsx` (outside TA) and
  passed on rerun: a flaky frontend test, not yet investigated.
- 2026-12-05 — T25 merged in `610df49` (no conflict); its 15 golden cases pass, G3 waits for T27. Its first check
  log was overwritten by another agent writing the same file name in the shared session scratchpad; IMPLEMENTER §2
  now says to name logs after the ticket.
- 2026-12-05 — full check of `c3df317` (T35 merged) in the integration worktree: PASS, backend 2208 passed / 2
  skipped, frontend 1296 passed.
- 2026-12-05 — T08 merged in `8a4605a` (no conflict). Device push `POST api/v1/ta/logs/device-push` is
  `[AllowAnonymous]` + per-device key (`X-Device-Key`, SHA-256 stored only); the policy guard gained an
  `AnonymousByDesign` list that now names every anonymous action with a reason. No rate limit on the push.
- 2026-12-05 — T32 merged in `523e34b` (no conflict); overrides implement `ITaTimecardDayDependent`, so an override
  on an approved unit resets its approval (SQL test). Its branch had feature/ta-core only up to `c3df317` (before
  T25), and its golden G17 added a 19:00 log because the OT phase was a stub then: re-check G17 on the merged tip.
  It maps a locked period to HTTP 400; T31 (lock enforcement) should make one code for every TA write. It found
  that `check.ps1` does not apply migrations: after merging, 32 tests failed until `lane-db.ps1` re-ran;
  IMPLEMENTER §4 step 4 now says so.
- 2026-12-05 — full check of `7a785cd` (T25 and T08 merged) in the integration worktree: PASS, backend 2289
  passed / 2 skipped, frontend 1305 passed.
- 2026-12-05 — T28 merged in `1e2ee0c` (no conflict). It added `TaAttendanceLog.CreateFromExplanation` to the logs
  entity instead of calling the logs write service, which saves on its own and cannot join the approval's single
  save; the factory raises the same log-changed event. Its `ExplainDayLink` is not placed yet: follow-up ticket
  T28b, after T09 and T33.
- 2026-12-05 — retro on the T28 session (64 min, 233 tool calls). Pursued: IMPLEMENTER §2 allows one additive
  member in another lane's entity/interface as a reported deviation, anything bigger is a follow-up ticket;
  §4 runs the full check once after commit, merge and `lane-db.ps1` (it ran twice before); playbook traps for
  refused shell commands. Proposed as environment ticket E04: `check.ps1 -Database` fails in seconds when the lane
  database lacks a migration file. Not pursued: a shared UI slot for cross-lane links (few tickets left; T28b).
  Lesson for ticket writing: a "call X in another lane" criterion must name a method checked against the code.
- 2026-12-05 — full check of `275774e` (T32 on top of T25) in the integration worktree: PASS, backend 2339 passed /
  2 skipped, frontend 1323 passed; G17 holds with the real OT phase.
- 2026-12-05 — T33 merged (no conflict): nightly run through T17's queue, no endpoint, no migration. The hosted
  loop inside a running API is unverified.
- 2026-12-05 — T09 merged (no conflict): `TaLogsExportController`, `sp_Ta_Log_Export` (0163). No group is granted
  `ta.log.export` by migration, and exports are not audited because nothing implements `IAuditLogService` in the
  repo (environment gap, affects every export ticket incl. T36).
- 2026-12-05 — E04 merged (no conflict): `database/scripts/migration-status.ps1` (read-only) and a pre-build
  comparison in `check.ps1` for full backend runs with `-Database` or the env var; a lane DB missing a migration
  fails in about a second, naming the file and the `lane-db.ps1` fix. Without a target database nothing is compared.
- 2026-12-05 — T34 merged (no conflict); it added the "Xác nhận công" tab to the logs lane's `MyAttendancePage`
  (cross-lane page edit, reported) and adjusted period-writer setup in T30/T35/T32 tests.
- 2026-12-05 — full check of `bc73a03` (T33, T09, E04 merged) in the integration worktree: PASS, backend 2426
  passed / 2 skipped, frontend 1356 passed. Frontend tests took 974 s with five agents running at once (186–286 s
  on a quieter machine).
- 2026-12-05 — T28b merged (no conflict, frontend only). Known gap: the "Giải trình" link still shows on a day
  that already has a pending explanation (the server refuses with `EXPLANATION_OVERLAP`), because neither page's
  data carries explanations. No link on today's date on the personal page (TBD default).
- 2026-12-05 — T27 merged (no conflict); 0168 re-issues only `sp_Ta_Timecard_Calc_Allowance`; G3 passes and the
  golden catalogue's pending list is empty. Like 0112, 0125, 0141 and 0153, its 0167 grants `hrm.employee.view` to
  groups holding the request type's permissions (Q-PERM-2 default, owner not yet asked to confirm).
- 2026-12-05 — T26 merged in `87b7143` (no conflict); G9 earns +135 (`TaBalanceCompOffConversionTests`). Small edits
  outside its lane: setup leave-type flag, a hook in `TaTimecardBatchWriter`, one policy allow-list line. Its
  posting tests were not written first. Under load three frontend tests timed out (its own, `GradeScalesPage`,
  otScreens) and passed alone: second sighting of load-dependent frontend timeouts (first: T35).
- 2026-12-05 — full check of `508b52b` (T34, T28b, T27 merged) in the integration worktree: PASS, backend 2504
  passed / 2 skipped, frontend 1400 passed (703 s under load).
- 2026-12-05 — T36 merged in `9adc950` (no conflict): "Xuất Excel" on the timecard toolbar and
  `GET api/v1/ta/payroll-feed` (locked periods only) from one data object, both behind `ta.timecard.export`. Defaults:
  Q-EXPORT flat table, one OT column per level-and-rate pair; Q-HOL-3 công lễ in its own column and included in
  "Công được hưởng"; A24 normal and night minutes only on required non-holiday days. Cells are text because T09's
  xlsx helper writes strings only: follow-up T36b. No audit entry (environment-gaps #10).
- 2026-12-05 — T29 merged (no conflict): conditional extra approval levels; the five TA request workflow definitions
  went to v2 and `sp_Ta_Request_Inbox_GetList` was re-issued. Known gap: after a request moves to level 2, the
  level-1 manager loses the self-service detail view. In-flight v1 requests on `ShdOneErpDb` were not considered.
- 2026-12-05 — T36b merged (no conflict): the xlsx helper TA reuses is `StudentExcelPackageHelper` (Student module,
  older than T09); `ExcelSheetInput` gained optional column types, and the timecard export's figure columns and
  totals row are numeric. T09's log export keeps dates/times as text, because the shared reader `ParseFile` reads
  date cells back without the time. Not opened in desktop Excel.
- 2026-12-05 — E05 merged (no conflict). Root cause of the load-dependent frontend timeouts: every `findBy*`/`waitFor`
  had Testing Library's default 1 s wait budget; E01's 20 s `testTimeout` was never the limit hit. Fix: one 15 s
  budget in `frontend/src/test/testBudgets.ts`, applied in `setup.ts` through `@testing-library/react`; per-call
  `timeout:` overrides removed; guard `testWaitBudget.test.ts` forbids them. Two runs at once plus a CPU burner:
  1421/1421 both. A genuinely failing wait now takes 15 s to report.
- 2026-12-05 — full check of `b85cc1a` (T26, T36, T29 merged) in the integration worktree: PASS, backend 2631
  passed / 2 skipped, frontend 1435 passed.
- 2026-12-05 — T31 merged (no conflict), the last feature ticket: `TA_PERIOD_LOCKED` on every TA write that touches a
  locked date, automatic runs skip locked periods. Gap against its own criterion: only timecard writes re-check the
  lock inside the write transaction (others check once in the service, so a period locked mid-write is not caught).
  HTTP status stays 400. It loosened the T33 nightly SQL test to `Contain`.
- 2026-12-05 — full check of `a01fed7` (every TA-2…TA-5 ticket merged; T35 awaits Q-UNIT-1) in the integration
  worktree: PASS, backend 2716 passed / 2 skipped, frontend 1443 passed; 44 migrations not yet locked.
- 2026-12-05 — read-only security review of `a01fed7` (subagent): clean for open/anonymous endpoints, device keys,
  `sp_Ta_*` scope, request approvals and exports. Found: unit approval lets a decider approve a unit that contains
  their own timecard (medium); HR paths let a user override or add logs for their own record (low);
  `sp_Ta_Request_ScheduleDay_GetList` takes no `@CurrentUserId` (low, not exploitable via current callers).
  These and T31's in-transaction gap went into ticket T38.
- 2026-12-05 evening — UI verifier on `ShdOneErpDb` (after 0105–0171 applied), branch tip + owner's uncommitted UI
  edits, preview 3195/3119: every TA-2…TA-5 screen loads, 144 API calls with no 4xx/5xx, no console errors, no
  page-level horizontal scroll at the 4 viewports, ≥ 5 rows at 1280×540 where data exists; dark mode checked on six
  screens. Minor: a drawer opened wide keeps its width when the window shrinks (overflowed 108 px at 900);
  `/me/attendance` repeats the "account not linked to an employee" message (banner + empty state). Not exercised
  for lack of data: "Giải trình" link (`dev-agent-ui` has no employee record), period approvals, inbox rows,
  grid rows on empty lists. Supersedes the "not yet browser-checked" list above for these screens.
- 2026-12-05 — T38 merged in `4124d23`: all four review findings confirmed by failing tests and fixed. Left open:
  schedule-lane writes and the comp-off adjustment re-check the lock only before saving; a user can still void
  their own log; the unit inbox may show a unit to an HR member who is in it (deciding is refused).
- 2026-12-05 — full check of `7fd0deb` (T38 merged): PASS, backend 2769 passed / 2 skipped, frontend 1443 passed.
  Migration 0175 then applied to `ShdOneErpDb` and locked (150 in history).
- 2026-12-05 late — the owner chose "Dừng, chờ quyết định": the build pauses until he answers Q-HOL-2 (both parts),
  Q-UNIT-1, mission on a holiday (T23), A15 exempt-employee OT (T25), export-permission grants, Q-PERM-2, and the
  three E03 items. Proposed but not started: lock re-check inside the transaction for schedule writes and comp-off
  adjustments, refusing to void one's own log, the two minor UI defects, and sample data plus an employee record
  for `dev-agent-ui`. Preview servers stopped (a running preview API also runs the TA background jobs on
  `ShdOneErpDb`).
- 2026-12-06 — shift copy and simulation (design `docs/superpowers/specs/2026-12-05-ta-shift-copy-simulation-design.md`,
  plan in `a756bdd`), five tasks merged into `feature/ta-core`:
  - `aa8d2a4` (S1, `ec2cd4c`): migration 0177. Each employee-reading phase split into `sp_Ta_Timecard_Src_<Phase>`
    (reads real data into a source temp table: `#Emp`, `#DaySrc`, `#LateEarlySrc`, `#LeaveSrc`, `#MissionSrc`,
    `#LogSrc`, `#OtSrc`) and `sp_Ta_Timecard_Calc_<Phase>` (reads only those tables and configuration);
    `sp_Ta_Timecard_Calculate` re-issued to call `Src_X` before `Calc_X`. Parameters and result sets unchanged.
  - `517b348` (S2, `d9225cb`): migration 0178 `sp_Ta_Timecard_Simulate`, a second orchestrator on the same temp tables
    and `Calc_*` phases that fills the source tables from JSON (one virtual employee, nominal day 2026-01-05) and fails
    closed with empty result sets. `TaEngineSimulateParityTests` (15 parity cases) compute a real day and simulate the same
    input; every computed value must match.
  - `3602215` (S3, `89e10ef`, fix `3722d37`): `POST api/v1/ta/setup/shifts/{id}/simulate` (`ta.setup.view`); the
    service repeats the procedure's input rules as `TA_SIMULATION_INVALID_INPUT` (400) and maps the rest to
    `TA_SIMULATION_NOT_FOUND` (404).
  - `0ba4b42` (S4, `bef008f`): "Sao chép" on the shifts catalog (`ta.setup.manage`), create drawer prefilled from the
    source shift, code empty, name + " (bản sao)", saved through the create call. Frontend only.
  - `8d3bda2` (S5, `2a2e0a3`): "Giả lập" on each shift row opens `ShiftSimulationDrawer` (punches, leave, mission,
    approved OT, late/early request; result cards and a collapsed "Diễn giải").
  - Browser check of `8d3bda2` (S6) on lane database `ShdOneErp_Lane_S6` with the TA sample seed, not on
    `ShdOneErpDb`: 0177/0178 were not applied to `ShdOneErpDb` on that date (no owner go-ahead). Copy saved one shift
    with the same four periods; the drawer computed HC full day, late 12', AM half-day unpaid leave, OT 18:00–20:00
    and CA3 night shift with figures that follow the shift's rules (e.g. late 12' → 2' counted after LE_10); an AM
    half-day leave with arrival 13:30 came out `MissingIn` (A11, `LOG_STD` window). No page-level horizontal scroll and
    footer buttons reachable at the four viewports, light and dark. The lane database had no timecard days, so the
    real-vs-simulated comparison rests on the parity tests (63/63 simulation tests passed on the lane). Defects found,
    not fixed: the punch time field (112 px) clips "08:00"; controls in one input row have mixed heights (34 / 30 /
    26 px); long result-card labels are truncated; the legal-entity list of a shared shift comes from the
    `org.legal_entity.view` lookup, not from `ta.setup.view` (backend refuses with 404, so UX only). Details:
    `.superpowers/sdd/2026-12-06-ta-shift-copy-simulation/task-6-report.md`.
- 2026-12-06 — roster overlay on `/ta/schedule` (design `docs/superpowers/specs/2026-12-06-ta-roster-overlay-design.md`,
  PO-approved that day; plan `docs/superpowers/plans/2026-12-06-ta-roster-overlay.md`), seven tasks merged into
  `feature/ta-core` serially, tip `464fad1`:
  - `9b7d0c4` (RO1, `e3fba45`): migration 0181 — `fn_Ta_RosterDayMinutes` (`requiredMinutes` = the engine's
    `RequiredMinutes`, holidays included) and `fn_Ta_RosterLeaveDayMinutes` (leave minutes recomputed from the current
    shift); roster SP re-issued with `requiredMinutes` per day.
  - `ec483af` (RO2, `354bf1a`): migration 0182 `sp_Ta_Schedule_RosterRequests_GetList` — one row per (request, day),
    Submitted / Approved only, no reason, `CanDecide` / `DecideRoute` / `DetailScope`, leave type and pay type NULL
    without `ta.leave_request.view`.
  - `7ade947` (RO3, `a41512d`): migration 0183 `sp_Ta_Schedule_RosterSummary_Get` over the whole filtered set, `TooLarge`
    above 500. Its employee filter is a verbatim copy of the roster's, held by guard test
    `EmployeeFilter_IsTheRosterFilter_Verbatim`. Measured on a lane DB, worst case (500 employees × 31 days, every one
    with leave): cold 1.8 / 1.6 / 1.6 s, warm ~1.0–1.1 s; the cap stays 500 with ~0.2 s margin under the 2 s limit.
  - `87c2f16` (RO4, `5476fd2`): `GET api/v1/ta/schedule/roster/requests` and `/roster/summary` (`ta.schedule.view`).
  - `a8bdd01` (RO5, `ad25de4`): five modes on `mode=`, request markers (pending dashed, approved solid), legend per mode.
  - `e6fd1b6` (RO6, `e493bb8`): sticky summary row in `<thead>` with collapse, per-person totals column.
  - `464fad1` (RO7, `287427e`): day drawer replaces the cell popover — shift block with "Đổi ca ngày này", request cards
    with "Xem đơn" / "Duyệt" / "Từ chối".
  - Planner resolutions R1–R10 (plan, top): R1 `requiredMinutes` 0 where the engine sees no employment; R2 approved
    leave = `MIN(required, Σ)`; R3 leave on a day without required time returned with 0 minutes; R4 decide / detail
    flags at the request's legal entity, visibility and masking at the employee's; R5 `DetailScope='me'` whenever
    `GetById @AsHr=0` shows the request; R6 late / early spread over days with required time, `Minutes` = late + early;
    R7 two calls, summary not refetched on paging; R8 header shift-change buttons in every mode; R9 summary row inside
    `<thead>`, collapse state in `shd.ta.roster.summaryCollapsed`; R10 per-person leave days = Σ `MIN(1, leave / required)`.
  - Controller rulings: R5' skipped-until-migrated SQL tests accepted as the red state (reviewer checked they ran after
    the migration); R6' accept R8 (cells editable only in Bảng phân ca); R7' accept R5's superset; R8' accept R2's MIN
    (differs from the engine only on overlapping leaves the engine flags); R9' tasks strictly serial. Later: RO2's
    BU / Branch-scoped approver may see `CanDecide` false (same assumption as every `GetById`; uses Đơn từ instead);
    RO3 keeps the verbatim filter copy plus the guard test; RO5 keeps the leave-type name on leave-mode chips (spec
    §6.4 outranks the brief); RO6 totals show a compact main / sub label sized to the column, full text in `title`.
  - `docs/10_ADR.md` unchanged: no reviewer asked for an ADR.
  - Browser check (RO8) on lane database `ShdOneErp_Lane_RO8`, not on `ShdOneErpDb` (0181–0183 not applied there on
    that date), with the TA sample seed plus 520 test employees and requests created through the API: five modes ×
    week / 2 weeks / month, pending and approved leave of one person dashed / solid, summary "Lọc hẹp hơn để xem tổng"
    at 524 employees and figures on a 9-employee filter, one pending leave approved from the drawer (summary 8 → 7,
    marker solid, totals 2 phép), detail drawer and decision dialog stacked over the day drawer, a user without
    `ta.leave_request.view` saw "Nghỉ phép" only (API returned `leaveTypeName` NULL), a user without
    `ta.schedule.view` got the 403 page and 403 from all three endpoints. 1440×800, 1280×540, 900×600, 375×812, light
    and dark: no page-level horizontal scroll, summary row flush under the day header while scrolling both ways,
    totals labels "10,5 phép", "64h35 OT" (72 px) and "31 công · lễ 1,5" (148 px) fit. Finding, not fixed: below
    `2xl` the toolbar stays one row but its scroll area hides the search box — 207 px of the toolbar hidden at
    1440×800 with the module panel open (3 px with it collapsed), the whole search box at 1280 and below; by
    calculation (207 − 160 px select − 8 px gap) about 39 px of it predates RO5's mode select. The mode-switch breakpoint stays `2xl`.
- 2026-12-05 — first integration check of the branch tip (`ebae79c`, the merges above except T20 and T24) in a clean
  worktree `.claude/worktrees/integration-check` on a fresh lane database: PASS, backend 2097 passed / 2 skipped,
  frontend 1261 passed. Until then every number had come from an implementer's own worktree.
- 2026-12-05 — four implementers spawned on Fable 5.2 hit that model's limit after the owner switched the session
  to Opus 5.5; recovered by new agents working in the same worktrees (see playbook "Traps").
- 2026-12-05 — UI verified in a browser so far: E02 (session refresh), T02 (parity), roster and setup at 4
  viewports. Not yet browser-checked: T04, T05, T06, T07, T10, T16, T17, T21, T22, T24, T30, T37 screens.
- Migrations 0105–0145 were on the branch but NOT applied to `ShdOneErpDb` on 2026-12-05 (only up to 0104).
- 2026-12-05 evening: COPY_ONLY backup `…\MSSQL\Backup\ShdOneErpDb_before_TA2-5_20261205.bak`, then 44 migrations
  (0105–0171) applied to `ShdOneErpDb` from the integration worktree at `a01fed7`; all succeeded, 149 in history;
  `database/migrations.lock` now locks all 149. Superseded: the line above.

## Where things are

- Tickets: `.scratch/ta-core/issues/`. Graph, lanes and waves: `ta-core/notes/03-ticket-graph.md` §0–1.
- Codebase map and reusable pieces: `ta-core/notes/01-codebase-map.md`. Unused `Ta_*` tables: `02-schema-ta.md`.
- Legacy engine: source copy `ta-core/notes/legacy-src/` (from the owner's Downloads folder, not in the repo),
  pipeline `10-legacy-engine.md`, new design `11-engine-design.md`, 94 golden cases `12-golden-tests.md`.
  Expected values in the golden cases were derived by hand on 2026-12-05; nothing had been run.
- Decisions: [ta-business-decisions.md](ta-business-decisions.md). Migration numbers: [migration-ledger.md](migration-ledger.md).

## Method

- One integration branch, `feature/ta-core`. One ticket = one implementer subagent in its own worktree and branch,
  test-first, merged by a separate step. Lanes own disjoint files; the engine-SQL lane is strictly serial.
- Environment tickets (E-series) and prefactors T01–T03 land before feature tickets.
- Roughly one in five subagent sessions gets a retro; sessions where something went wrong go first.

## Findings that changed the plan (2026-12-05)

- The Workflow Engine neither enforces assignees nor evaluates conditions; direct-manager and conditional approval
  must be built in the request tickets (notes 01).
- `dbo.GuidList` did not exist although the spec assumed it; the SP executor had no table-valued parameters and no
  per-call timeout (prefactor T03).
- `Ta_TimecardDays` had no column for công lễ; the holiday ticket adds one by migration.
- No Excel library in the repo; a hand-written OpenXML helper is used (notes 01).
- The seeded `LOG_STD` log windows are too narrow for half-day leave and missions (golden G5, G7).
