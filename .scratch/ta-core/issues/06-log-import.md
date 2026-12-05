# T06: Log import (Excel/CSV preview + commit)

**What to build:** HR downloads a template, uploads a device export, sees a result per row (matched employee, duplicate, unknown code, outside employment), then commits; a batch history lists past imports.

**Blocked by:** T05 — Log list, manual add, void

**Lane:** logs   **Package:** TA-2

**Status:** done — 26a4bf8

**Read first:** notes 01 §1 (import with preview + commit); notes 02 §A (import batches, logs); notes 04 (Q-IMPORT) · spec §3.3 · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] Preview writes nothing; commit writes one batch row plus logs with the import source linked to the batch.
- [x] The employee is matched by machine code within the chosen legal entity; unknown codes and duplicates are reported per row and skipped, not fatal.
- [ ] The file layout is the system template (xlsx/csv, machine code and date-time per row); vendor layouts come later — default applied and marked `TBD – default applied` in the spec status section (Q-IMPORT). — done (system template only), marked in Result below; the spec status section is not edited by implementers (IMPLEMENTER §2): needs coordinator.
- [x] The import permission is independent of the other log permissions and enforced by the endpoint policy, a service-level check per legal entity and a UI gate; security test: other log permissions but no import → 403.
- [x] Row and file-size limits are enforced with the standard error codes; committing the same file again creates no duplicate logs.
- [x] Committed logs raise the same "log changed" event as T05.
- [x] Tests written first: unit tests for the row evaluator and one end-to-end test parse → preview → commit.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. — needs UI verifier (six states exist and are unit-tested).
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **Backend:** `GET api/v1/ta/logs/import/template`, `POST …/import/preview`, `POST …/import/commit`, `GET …/import/batches` on `TaLogsController`, all policy `ta.log.import` → `ITaLogsImportService` / `TaLogsImportService` (one `AnalyzeAsync` for preview and commit; commit re-reads the file) + pure `TaLogsImportRowEvaluator`; entity `TaLogImportBatch` (DbSet `TaLogImportBatches`), factory `TaAttendanceLog.CreateImported` (source `Import`, `ImportBatchId`, raises `TaAttendanceLogChangedEvent`). Shared: `Modules/Ta/Shared/TaImportDateTime` (date-time cell reader; T07/T08 can reuse).
- **Duplicate race closed (T05 open point):** migration 0129 adds the filtered unique index `UX_Ta_AttendanceLogs_ActiveEmployeeMinute` (`EmployeeId`, `LogTime`) `WHERE Status = 'Active'`; before creating it, any existing active duplicates are voided (earliest kept, reason names the migration — checked by hand on the lane DB in a rolled-back transaction; the dev seed inserts no logs). `AddManualAsync` maps the duplicate-key error to `DUPLICATE_LOG` (409); the import commit re-reads and reports the row as `Duplicate`. Every later log writer (T07, T08, explanations) must do the same (`TaAttendanceLog.ActiveMinuteIndexName`, `TaDbErrors.IsDuplicateKey`). Sessions with `QUOTED_IDENTIFIER OFF` (plain sqlcmd) can no longer write this table.
- **SQL:** 0130 `sp_Ta_Log_ImportBatch_GetPaged` (scope = `ta.log.import`, not `ta.log.view`; whitelist sort; `@TotalCount`). Both numbers used.
- **Frontend:** `LogImportDrawer` (legal entity → template → file → per-row preview → commit), opened by "Nhập từ tệp" on the logs tab and from the third tab `imports` (`ImportBatchesTab`, shown only with `ta.log.import`; skipped rows in a modal via `utils/importBatch.parseBatchErrors`). Hooks `usePreviewTaLogImport`, `useCommitTaLogImport`, `useTaLogImportBatches`.
- **TBD – default applied:** Q-IMPORT — system template only (`Mã chấm công *`, `Thời gian *`, xlsx/csv). Limits ≤ 10,000 rows and 5 MB (`TOO_MANY_ROWS`, `FILE_TOO_LARGE`, `TEMPLATE_MISMATCH`, `EMPTY_FILE`, `INVALID_FILE`). Rows dated after today, outside the employment dates, or for a resigned employee without employment rows are skipped. Committing a file with nothing new left → 400 `NOTHING_TO_IMPORT`, no batch. Up to 100 skipped rows are stored per batch (`ErrorsJson`).
- **Deviations:** four endpoints instead of the single import endpoint of spec §7 (same as T10). Commit writes in chunks of 500 logs, one transaction each (T37 style), so a database failure mid-file leaves the earlier chunks and a batch whose counts match them; a re-commit then adds only the rest.
- **Known limits:** the page route needs `ta.log.view`, so an import-only account can import through the API but cannot open the screen (as T10). Uniqueness relies on writers cutting to the minute (column is `datetime2(0)`).
- **Unverified:** browser check (viewports, dark mode); a real multipart upload and template download against a running API; a 10,000-row file end to end.

