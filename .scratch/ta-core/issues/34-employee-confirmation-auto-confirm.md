# T34: Employee confirmation and auto-confirm

**What to build:** When HR opens confirmation, each employee confirms the period or disputes specific days on the personal page; HR resolves disputes; silent employees are auto-confirmed after the configured number of days; the period screen shows progress.

**Blocked by:** T30 — Periods: list, create, transitions, reopen; T07 — Web check-in and "Công của tôi" shell

**Lane:** periods   **Package:** TA-5

**Status:** done — 290708c

**Read first:** notes 02 §D (confirmations), §E (S12); notes 01 §5 (timers); notes 04 (Q-CONF-1) · spec §5.1, TA-DEC-07 · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] Opening confirmation creates one pending row per employee who has day rows and sets the due date.
- [x] Confirm and dispute act only on the signed-in user's own row; a dispute requires dates and a comment.
- [x] Auto-confirmation fires once per period after the due date, is audited as automatic and survives a restart (test).
- [x] Employees without a login account are auto-confirmed at the due date like silent employees — default applied and marked `TBD – default applied` in the spec status section (Q-CONF-1).
- [x] The period cannot move on while a dispute is unresolved.
- [x] Self-service needs no TA permission: the endpoint requires a signed-in user AND the service enforces "own row only". Resolving disputes and reading progress need the period manage permission at the endpoint policy AND in the service, per legal entity. Security tests for both.
- [x] Tests written first: row creation, own-row rule, single auto-confirmation, blocked transition.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. The personal page is fully usable at 375×812. — needs UI verifier
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **Backend:** `TaTimecardConfirmation` (`Domain/Entities/Ta/TaTimecardConfirmation.cs`); `TaPeriodConfirmationService` hooked into `TaPeriodWriteService.TransitionAsync` (entering EmployeeConfirming creates rows + due date + one timer; entering ManagerApproving refuses with `TA_PERIOD_DISPUTES_OPEN`, else auto-confirms the rest and cancels the timer); `TaPeriodConfirmationAutoConfirmTimerHandler` (`TA_PERIOD_CONFIRMATION_DUE`, runs as `svc-ta-calc`); controllers `TaPeriodConfirmationsController` (`api/v1/ta/periods/{id}/confirmations[/summary]`, `confirmations/{id}/resolve`, `ta.period.manage`) and `MyTaPeriodConfirmationsController` (`api/v1/me/ta/periods/confirmations`, `{id}/confirm`, `{id}/dispute`, signed-in only, three guard allow-list entries citing their tests). Migration **0159** (index + `sp_Ta_PeriodConfirmation_*`); **0160 unused, returned**.
- **Restart proof:** `TaPeriodConfirmationsSqlIntegrationTests.AutoConfirmation_SurvivesARestart_FiresOnce_AndIsAuditedAsTheServiceUser`.
- **Q-CONF-1 — TBD – default applied:** employees without a login get a row and are auto-confirmed at the due date like silent ones.
- **Other defaults (TBD – default applied):** due date = local today + `ConfirmationDays` (3 when no settings), answers accepted through the due date, timer fires 00:00 local the day after; one answer per employee (no changing a confirm or a dispute); HR leaving the step auto-confirms remaining pending rows; reopen keeps rows, re-opening adds rows for newcomers and reschedules; employees whose day rows appear after opening get no row (summary `EmployeesWithoutConfirmationCount`); the period never moves on by itself at the due date.
- **Frontend:** `features/ta/periods` — `PeriodConfirmationsDrawer` (clipboard icon on the period row, manage only), `ResolveDisputeDialog`; `MyConfirmationPanel` + `DisputeTimecardDialog` exported from `periods/index.ts` and added as tab "Xác nhận công" in `logs/pages/MyAttendancePage.tsx` (the slot T07 left).
- **Deviations:** Q-CONF-1 marked here, not in the spec status section (IMPLEMENTER forbids editing it). Constructors in T30/T35 tests, and after merging, in T32's `TaTimecardOverrideSqlIntegrationTests` (e5ccc6c), updated for the new `TaPeriodWriteService` dependency.
- **Unverified:** UI in a browser (viewports, dark mode, 375×812 personal page) — needs UI verifier.
