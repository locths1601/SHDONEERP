# T40: Grid entry — change the dates and add / remove employees inside the grid

**What to build:** In the grid-entry tab of the "Nhập đổi ca" drawer (T39, `OverrideGridEntry.tsx`), the user can
change the date range and the set of employees without closing the drawer and going back to the roster filters.
Owner request of 2026-12-06: "sau khi bấm vào màn hình nhập trên lưới, giả sử người dùng cần chọn lại ngày & cần
thêm, bớt nhân viên để thực hiện sắp ca thì vẫn có tiện ích bổ sung".

**Blocked by:** T39

**Lane:** schedule (runs alone)   **Package:** TA follow-up

**Status:** done — d9399c9

**Read first:** ticket 39 `## Result`; `frontend/src/features/ta/schedule/components/OverrideGridEntry.tsx`,
`utils/gridEntry.ts`; `frontend/src/features/ta/shared/components/EmployeePicker.tsx` (`EmployeeMultiSelect`);
the roster stored procedure `sp_Ta_Schedule_Roster_GetList` (latest migration that issues it) and its read service.

## Defaults chosen by the coordinator (owner did not specify; mark `TBD – default applied`)

- **Dates:** a range control in the grid toolbar (one row, rule 25): from / to date pickers plus quick choices
  "Tuần này", "Tuần sau", "2 tuần", "Tháng này" and ‹ › to shift by the current span. Maximum 31 days (roster limit).
  The grid starts with the range it opens with today (T39).
- **Add employees:** "Thêm nhân viên" opens a small popover/drawer with `EmployeeMultiSelect` (search by code /
  name, legal entity optional) and an "Cả đơn vị" option (pick an org unit → add all its employees). Added rows are
  prefilled with their current patterns for the visible range, like the initial rows. Already-present employees are
  not duplicated. Total cap 200 employees (import limit); say so when the cap is hit.
- **Remove employees:** row checkboxes of `BaseDataGrid` → toolbar action "Bỏ N nhân viên khỏi lưới" (only removes
  from the grid, never deletes anything on the server). Also a per-row action if the grid offers one cheaply.
- **Edits are kept** across range and employee changes for cells still visible. If a change would drop edited
  cells (date leaves the range, employee removed), a `ConfirmDialog` says how many edited cells will be dropped.
  Any change of dates / employees invalidates the last preview (must "Kiểm tra" again before "Lưu").
- **Prefill source:** one roster read for the added employees. Add an optional employee-id list parameter to
  `sp_Ta_Schedule_Roster_GetList` (e.g. `@EmployeeIds NVARCHAR(MAX)` as a JSON array of GUIDs, parsed with
  `OPENJSON`, NULL = current behaviour), keep every existing scope / fail-closed rule, and expose it on
  `GET /ta/schedule/roster` as `employeeIds`. Migration number **0180** only
  (`database/migrations/20261206_0180_TaRosterEmployeeIds.sql`, idempotent, re-issues only that procedure).

## Acceptance

- [x] Range control changes the grid's days and reloads prefill for the new days; edits on days that stay are
  kept; dropping edited days asks first; more than 31 days is refused in the control.
- [x] Add employees (picker and whole org unit) appends prefilled rows, no duplicates, 200 cap enforced and shown.
- [x] Remove selected employees from the grid, with confirmation when they have edited cells.
- [x] Any dates/employees change requires a new "Kiểm tra" before "Lưu".
- [x] Roster SP accepts the employee-id list; scope unchanged (an out-of-scope id returns nothing); SQL integration
  test for the new parameter; read service + API pass it through.
- [x] Rule 25: still one toolbar row (put secondary controls behind icons / a "…" menu at narrow widths), `short:`
  variants, dark mode; rule 20 shared components and sizes.
- [x] Unit tests for each behaviour above (range change keeps/drops edits, add/remove, cap, preview invalidated).
- [ ] Viewport / dark-mode acceptance — needs UI verifier.
- [x] The check command from E01 is green on the lane's own database.

## Result

- **Backend:** migration `20261206_0180_TaRosterEmployeeIds.sql` re-issues `sp_Ta_Schedule_Roster_GetPaged` with `@EmployeeIds NVARCHAR(MAX)` (JSON GUID array, `OPENJSON`; NULL = old behaviour; not JSON or `[]` → no rows; non-GUID items ignored; scope/employment/other filters unchanged). `TaRosterQuery.EmployeeIds` (`List<Guid>?`, query `?employeeIds=a&employeeIds=b`, validator ≤ 100) → `TaScheduleReadService.GetRosterAsync` (empty list = no filter). Test: `Integration/TaRosterEmployeeIdsSqlIntegrationTests`.
- **Frontend:** `OverrideGridEntry` keeps a workspace (range, members, loaded base) that starts as the T39 roster read; `GridEntryRangeControl` (‹ [range popover] ›) and `GridEntryAddEmployees` (popover) are new; removal = grid row checkboxes → "Bỏ N nhân viên khỏi lưới". Reads go through `useLoadTaGridEntryRoster` (ids in chunks of `GRID_ENTRY_ID_CHUNK` = 50, or an org unit paged). Pure logic in `utils/gridEntry.ts` (`gridRangeError`, `gridQuickRanges`, `shiftGridRange`, `dropEdits`, `pruneEdits`, `mergeGridBase`, `mergeGridMembers`, `describeGridAddResult`); `buildGridRows` now takes `GridEntryMember[]`. `taScheduleService.getRoster` sends `employeeIds` as repeated params.
- **TBD – default applied:** all coordinator defaults as written. Plus: the picker and the org-unit tree are limited to the roster filter's legal entity when it has one (no separate legal-entity select); quick ranges count from today; a range change keeps the old grid until the read returns (editing disabled meanwhile); employees the roster does not return (out of scope / not employed in the range) are not added and are counted in the result toast; members with no employment in a new range stay with empty cells (preview reports them); after a range or member change a 409 "reload" or a partial save re-reads the base for the members on the grid and drops edits that now equal it.
- **Deviations:** no per-row remove action (the shared grid has no row-action slot; checkbox + toolbar only). Nothing in another lane was touched.
- **Follow-up 2026-12-06 (coordinator, after browser check):** the picker hides employees already on the grid (`EmployeeMultiSelect` `excludeIds`, case-insensitive); when all are on the grid it says so. The "Esc closes the drawer" report was a test-step artefact: the popover closes after every add (even a refused one), so the next Esc reached the drawer, which closes when nothing is edited — no change.
- **Unverified:** browser check (4 viewports, dark mode, popovers inside the drawer, one-row toolbar at 900/375 px); the `employeeIds` query binding against a running API (covered by service + SQL tests only); a 200-employee × 31-day grid's performance.
