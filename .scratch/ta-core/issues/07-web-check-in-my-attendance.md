# T07: Web check-in and "Công của tôi" shell

**What to build:** An employee opens "Công của tôi", sees today's schedule and their own logs, and presses check-in. The page becomes the host for the later personal tabs (requests, balance, confirmation).

**Blocked by:** T05 — Log list, manual add, void

**Lane:** logs   **Package:** TA-2

**Status:** done — a22046c

**Read first:** notes 01 §9 (self-service pattern); notes 02 §A; notes 04 (Q-WEB) · spec §6 (self-service) · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] The employee is always derived from the signed-in user; no request field can target another employee (security test).
- [x] Check-in is refused with a clear message when the profile does not allow web check-in or the user has no employee record.
- [x] The log is stored with the web source, server time converted to the legal entity's local time; a second press inside the same minute is rejected.
- [ ] No restriction beyond the per-employee switch (no office-network or IP list) — default applied and marked `TBD – default applied` in the spec status section (Q-WEB).
- [x] No TA permission is needed; the endpoint requires a signed-in user AND the service enforces "own employee only" and the profile switch — tests at both levels.
- [x] The check-in raises the same "log changed" event as T05.
- [x] Tests written first for the service rules and the page.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. The page is fully usable at 375×812.
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **API** (`MyTaAttendanceController`, `api/v1/me/ta`, signed-in only, listed in `ControllerActionPolicyGuardTests.SignedInOnlyByDesign`): `POST check-in` (no body) → `ITaLogsCheckInService` / `TaLogsCheckInService` (employee from `ITaCurrentEmployeeResolver`, profile switch, `TaAttendanceLog.CreateWeb`, `DUPLICATE_LOG` 409 via pre-check + `TaDbErrors.IsDuplicateKey`); `GET attendance?fromDate&toDate` (≤ 62 days, empty = current month) → `ITaLogsReadService.GetMineAsync` → `sp_Ta_Log_Mine_Get` (migration **0139**; employee from `@CurrentUserId` only; days via `fn_Ta_ResolveSchedule` + `fn_Ta_Timecard_DayEffective`; logs incl. voided). Local time: new shared `Modules/Ta/Shared/TaLegalEntityTime` (one place to add a per-entity zone later); `TimeProvider` registered in `TaLogsRegistration` for tests.
- **Proof of "own data only"**: `TaLogsCheckInServiceTests` (colleague's switch never lets the caller in), `TaLogsMyAttendanceApiSecurityTests` (no employee/user field on any action, check-in has no parameters, controller → real service), `TaLogsMineSqlIntegrationTests.Mine_ReturnsOnlyTheSignedInEmployeesOwnLogs_AndNeverAColleagues` + inactive / unlinked / null user see nothing.
- **Frontend** (`features/ta/logs`): `/me/attendance` "Công của tôi" (menu `me`, order 10) = `pages/MyAttendancePage` with tabs `attendance` (`components/MyAttendanceTab`: month grid of day · shift, logs, in–out, công, late/early, status via timecard's `CalculationStatusBadge`; toolbar = month nav + today summary + "Chấm công"), `requests` (`MyRequestsPanel` — leave + mission, T22), `leave-balance` (`MyLeaveBalancePanel`). Hooks `useMyAttendance`, `useWebCheckIn` (key `MY_TA_ATTENDANCE_QUERY_KEY` under `['ta-logs']`); logic in `utils/myAttendance.ts`. **T34** adds its confirmation tab as one entry in `TAB_ITEMS` of `MyAttendancePage` with a panel exported from its own `index.ts`.
- **TBD – default applied**: Q-WEB — no network / IP restriction, only the profile's `WebCheckInAllowed` (no profile = refused). Chosen here: the log takes the employee's current legal entity; refusals are 400 (`WEB_CHECK_IN_NOT_ALLOWED`, `NO_EMPLOYEE_PROFILE`), not 403, so the shared client shows the server's message instead of a permission page; a blocked check-in button stays clickable and toasts the reason (no tooltip on phones); the employee sees calculated days before the period is confirmed/locked; resigned employees are not refused separately (their account is expected to be disabled).
- **Deviations**: Q-WEB not marked in the spec status section (box 4 left for the coordinator). The standalone self-service screens of the requests and balance areas (e.g. `/me/leave-balance`) still exist with their own menu entries (their area files were not touched) — their owners can drop them now that this shell hosts the panels.
- **Unverified** (box 8 — needs UI verifier): browser check (viewports, dark mode, five rows at 1280×540). The dev agent account has no employee record, so the verifier will see the "Tài khoản chưa gắn với hồ sơ nhân sự" state unless it is linked to an employee with web check-in on in the dev DB. Migration 0140 unused — returned.
