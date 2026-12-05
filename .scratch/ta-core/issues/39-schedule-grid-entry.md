# T39: Enter shift changes on a spreadsheet grid instead of an Excel file

**What to build:** On `/ta/schedule`, the "Nhập từ Excel" button opens a drawer whose default tab is a spreadsheet grid
(the heavy `BaseDataGrid` in `frontend/src/components/common/datagrid/`, Excel mode) where the user enters daily
shift changes directly: employees × days, each cell a daily-pattern code. The existing file upload stays as the
second tab. Owner request of 2026-12-06: "người dùng thay vì thao tác ở excel thì sẽ thao tác trực tiếp ở phần mềm,
nhưng vẫn tích hợp được các tiện ích của excel" (copy/paste with Excel, drag-to-fill, undo/redo, keyboard).

**Blocked by:** T10 (override import), T37 (chunked writes)

**Lane:** schedule (runs alone)   **Package:** TA follow-up

**Status:** open

**Read first:** tickets 10 and 37 `## Result`; `frontend/src/components/common/datagrid/README.md`;
`backend/ShdOneErp.Application/Modules/Ta/Services/TaDailyOverrideImportService.cs` (file → `AnalyzeAsync` → commit);
`frontend/src/features/ta/schedule/components/OverrideImportDrawer.tsx`, `RosterTab.tsx`, `utils/roster.ts`.

## Owner decisions (2026-12-06)

- Grid shape: **matrix**. One row per employee (pinned read-only columns: Mã NV, Nhân viên), one column per day of
  the range, cell = daily-pattern code (`TaDailyPattern.Code`). Not the long one-row-per-day layout of the template.
- Starting data: **loaded from the roster the user is looking at** — same URL filters as the "Bảng phân ca" tab
  (legal entity, org unit, search, view week / 2 weeks / month and anchor date, see `rosterRange`). Each cell starts
  with the day's current `dailyPatternCode` from `GET /ta/schedule/roster`. **Only cells the user changes are sent**;
  untouched prefilled cells are never written (otherwise every day would become an Import override).
- File upload: **kept as a second tab** ("Tải tệp Excel"), behaviour unchanged. The grid tab is the default.

## Acceptance

- [ ] **Backend — rows instead of a file.** `ITaDailyOverrideImportService` gains `PreviewRowsAsync` and
  `CommitRowsAsync` taking a JSON body `{ rows: [{ employeeCode, workDate (yyyy-MM-dd), patternCode, reason? }] }`.
  They share the existing analysis (refactor `AnalyzeAsync` to work on parsed raw rows from either source; do not
  copy it): same permission (`ta.schedule.import`, fail-closed, legal-entity scope, out-of-scope employee reported as
  not found), same limits (200 employees, 62 days, reason 500), same lock (T31) and chunked write (T37), source
  `Import`. Commit re-analyses the rows the request carries; it never trusts ids from the browser. `RowNumber` = the
  index the client sent (document it). Endpoints `POST /ta/schedule/daily-overrides/import/rows/preview` and
  `/rows/commit`, policy `Permission:ta.schedule.import`. Tests mirror the file tests that matter (scope, limits,
  locked day, duplicate employee+day, all-or-nothing on errors, commit result).
- [ ] **Frontend — grid tab.** New component in `features/ta/schedule/components/` (e.g. `OverrideGridEntry.tsx`):
  loads the roster for the current filters (all employees of the filter up to the 200 cap — fetch pages as needed;
  say so in the UI when capped), builds date columns from `rosterRange`, uses `BaseDataGrid` with `enableExcelMode`,
  `editable`, `onCellsChange`; day cells use a `select` editor whose options are the daily patterns the user may
  import (reuse an existing lookup/hook if one exists; otherwise the patterns list the template uses —
  `GetImportPatternsAsync`; add a GET endpoint over that SP only if none is reachable). Pasting a code that is not
  in the list keeps the text and is reported by preview, not silently dropped.
- [ ] Changed cells are visibly marked (e.g. tinted background); a counter "N ô đã sửa"; "Hoàn tác tất cả" resets to
  the loaded values. Clearing a prefilled cell means "no change" (it does not delete an override) — say so in the
  cell tooltip; deleting overrides stays in the Đổi ca theo ngày tab.
- [ ] "Kiểm tra" sends the changed cells to `rows/preview`; errors are shown **on the cell** (red border + tooltip
  with the message) and in a compact error list that focuses the cell when clicked; summary chips "Thêm mới N · Ghi
  đè N · Lỗi N". "Lưu" (disabled until a clean preview of the current edits; any edit after preview requires a new
  check) calls `rows/commit`, shows the T37 chunk result like the file tab does, invalidates roster/override queries
  and closes on full success.
- [ ] Unsaved edits: closing the drawer or switching tab with changed cells asks for confirmation (`ConfirmDialog`).
  409 / `TA_PERIOD_LOCKED` / 403 handled like the file tab (`TaMutationBanner`, `asTaApiError`).
- [ ] Rule 25: `SideDrawer` (no custom width), one-row toolbar, six states (loading skeleton, empty filter → message
  pointing to the roster filters, error with retry, 403), `short:` variants, dark mode. Rule 20: shared components,
  no hand-sized buttons/inputs. Permission gate unchanged (`ta.schedule.import`).
- [ ] Unit tests: prefill from roster, only changed cells are sent, preview errors land on the right cell, save
  disabled until a clean preview, edit-after-preview disables save, unsaved-edit confirmation, file tab still works.
- [ ] Viewport / dark-mode acceptance — needs UI verifier.
- [ ] The check command from E01 is green on the lane's own database.
