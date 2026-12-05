# T09: Log export

**What to build:** HR exports the currently filtered log list to Excel.

**Blocked by:** T05 — Log list, manual add, void

**Lane:** logs   **Package:** TA-2

**Status:** done — 97fb44c

**Read first:** notes 01 §2 (Excel export) · spec §3.3, §6 · rules `.claude/rules/25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] The export has its own permission, independent from view, enforced by the endpoint policy, a service-level check per legal entity and a UI gate; security test: view without export → 403.
- [x] The export honours the current filters and the legal-entity scope; a row cap is reported with a clear message.
- [x] Cell values are protected against formula injection (test); the file name carries the date range.
- [x] Tests written first for the scope, the cap and the injection guard.
- [ ] The toolbar with the export action passes the rule-25 check at the four viewports (1440×800, 1280×540, 900×600, 375×812) and in dark mode. — needs UI verifier (button follows the import button's pattern: icon-only below `xl`, `shrink-0`, inside the existing one-row toolbar).
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **Backend:** `GET api/v1/ta/logs/export` on a new `TaLogsExportController` (policy `ta.log.export`; `TaLogsController` untouched) → `ITaLogsExportService` / `TaLogsExportService` (checks `ta.log.export` at the chosen legal entity, or anywhere when none is chosen) → `ITaLogsExportReader` / `TaLogsExportReadService` → SP `sp_Ta_Log_Export`. Query `TaAttendanceLogExportQuery` = the list filters without paging/sort; rows reuse `TaAttendanceLogRowDto`. Sheet "Log chấm công" (14 columns, sorted employee code → log time; void / created times shown in local time) + sheet "Thông tin" (filters, count, export time).
- **SQL:** 0163 `sp_Ta_Log_Export` — same filters as `sp_Ta_Log_GetPaged`, scope `fn_Ta_CanSee(…, 'ta.log.export', …)` (view is not enough), counts first and returns no rows when the count exceeds `@MaxRows`. **0164 unused — returned.**
- **Errors:** `DATE_RANGE_REQUIRED`, `INVALID_DATE_RANGE`, `EXPORT_TOO_LARGE` (400; message gives the matching count and the cap and says to narrow the range / pick a legal entity or employee), `FORBIDDEN` (403).
- **Injection guard:** cells go through `StudentExcelPackageHelper.BuildXlsx`, which prefixes `'` to values starting with `= + - @` (also after spaces); `TaLogsExportServiceTests` reads the produced xlsx back to prove it. File name `Log_cham_cong_yyyyMMdd_yyyyMMdd.xlsx`.
- **Frontend:** "Xuất Excel" button on the logs tab toolbar, gated by `<Can permission="ta.log.export">` (`TA_LOG_EXPORT_PERMISSION`); exports the URL filters via `utils/logExport.ts` (`toLogExportQuery`, `logExportPath`) and `useExportTaLogs`; no date range → warning toast, no call; server errors (cap, 403) shown as toasts.
- **TBD – default applied:** row cap 20,000 per export (`TaLogsExportService.MaxRows`, file built in memory); both dates required (the name carries the range); over the cap the export is refused rather than truncated; fixed sort (not the grid's sort). Groups need `ta.log.export` granted by the administrator — no grant migration.
- **Deviations / not done:** no audit entry for the export (`IAuditLogService` has no registered implementation). Tests were written first but the first red run was a compile failure, not an assertion failure.
- **Unverified:** browser check (viewports, dark mode); a real 20,000-row export's memory and time against a running API.
