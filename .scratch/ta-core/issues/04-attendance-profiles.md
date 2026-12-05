# T04: Attendance profiles

**What to build:** HR opens the attendance-log screen (new route and menu entry) and, on its first tab, sees one row per employee with machine code, web and mobile check-in switches and exemption, and edits them in a drawer.

**Blocked by:** T01 — Prefactor: backend TA composition seams; T02 — Prefactor: frontend TA composition seams; E01 — Test and lane isolation with one check command; E02 — SPA token refresh and dev-only agent account

**Lane:** logs   **Package:** TA-2

**Status:** done — 26b7d65

**Read first:** notes 02 §A (time profiles); notes 01 §9 (employee display, lookup), §11 (menu registry), §12; notes 04 (Q-PERM-1) · spec `docs/hrm/TA_CORE_SPEC_V1.md` §3.3, §6 · rules `.claude/rules/15-…`, `20-…`, `25-…`, `40-permission-codes.mdc` · notes = exploration notes folder (location in the README, Sources)

- [x] Paged, sortable list (search, legal entity, org unit) scoped fail-closed to the user's legal entities.
- [x] Saving creates the profile on first edit; a duplicate machine code inside a legal entity is rejected with a readable conflict; a stale row version is rejected with a "reload" message.
- [x] Viewing needs the log view permission and editing the log create permission, each enforced by the endpoint policy AND by a service-level check per legal entity; security tests show 403 without the permission and no rows outside scope.
- [ ] Profiles are edited with the log create permission — default applied and marked `TBD – default applied` in the spec status section (Q-PERM-1). — default applied and marked in Result below and in code; the spec status section is not edited by implementers (IMPLEMENTER §2): needs coordinator.
- [x] Employees are shown with the standard employee name tag.
- [x] Tests written first: write service (create on first edit, duplicate code, stale version), SQL integration test of the list procedure (paging, sort whitelist, scope), drawer component test.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. — needs UI verifier (six states exist and are unit-tested).
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **Backend:** entity `TaEmployeeTimeProfile`, DbSet `TaEmployeeTimeProfiles` (partials `*.TaLogs.cs`), `TaLogsController` (`api/v1/ta/logs`: `GET profiles`, `PUT profiles/{employeeId}`), `ITaLogsReadService` + `ITaLogsProfileWriteService` (`Interfaces/ITaLogsServices.cs`), DI `TaLogsRegistration`. T05 adds its endpoints to the same controller / read service; T06 and T07 read `AttendanceCode` and `WebCheckInAllowed` from the DbSet (no row = not allowed).
- **SQL:** migration 0105 `sp_Ta_Log_Profile_GetPaged` (scope `ta.log.view` through `fn_Ta_CanSee`, whitelist sort, `@AsOfDate` for the org unit shown). 0106 unused — returned.
- **Frontend:** area `features/ta/logs` — `area.ts` (route `ta/logs`, menu order 40), `TaLogPage` (`TAB_ITEMS`: T05 adds its tab there), `ProfilesTab`, `ProfileDrawer`, `useTaLogs` (key `['ta-logs']`), `taLogService`, `useUrlSearchDraft` (debounced `q`).
- **Defaults (`TBD – default applied`):** Q-PERM-1 — profiles are edited with `ta.log.create` (`TaLogsProfileWriteService.EditPermission`, `TA_LOG_CREATE_PERMISSION`). Chosen here, not in the notes: resigned employees stay listed with a badge because their code still blocks reuse; a profile's legal entity follows the employee only when the profile is saved.
- **Deviations:** Q-PERM-1 is not marked in the spec status section (see box 4). One new file outside the area folder, `frontend/src/features/ta/.gitignore`: the root rule `[Ll]ogs/` ignored `features/ta/logs`; without it new files of T05–T09 would be silently left out of commits.
- **Unverified:** browser check (viewports, dark mode). The unique-index race is proven with a simulated SQL Server error only.
- **Found, not fixed (shared / other lanes):** `BaseDataGrid` calls `onPageChange(1)` whenever it mounts, so `?page=N` does not survive a reload on any server-paged grid. `TaLogPage.updateParams` composes patches made in one tick (page size, then page 1); `TaSchedulePage` has the older form and was not checked.
