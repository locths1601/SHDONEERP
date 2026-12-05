# T10: Daily-override Excel import

**What to build:** HR imports "employee × date × day pattern" rows to change shifts in bulk, with preview and commit, and sees the imported shifts on the roster.

**Blocked by:** T01 — Prefactor: backend TA composition seams; T02 — Prefactor: frontend TA composition seams; E01 — Test and lane isolation with one check command; E02 — SPA token refresh and dev-only agent account

**Lane:** schedule   **Package:** TA-2

**Status:** done — ced9bcd

**Read first:** notes 01 §1 (import pattern), §12 · spec §7 (Lịch), §9.2 (last bullet), §9.3 · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] The import needs the schedule import permission only — edit permission alone cannot import — enforced by the endpoint policy AND a service-level check per legal entity (security test for "edit but no import").
- [x] Rows are validated for employee scope, an active pattern usable by the employee's legal entity and the date limits; an existing override for the same day is updated and its source becomes the import source.
- [x] Preview writes nothing; commit is all-or-nothing per file with the same limits as the existing bulk action.
- [x] The roster and the resolved schedule show the imported shifts.
- [x] Tests written first: row validation, all-or-nothing commit, update of an existing override.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. — **needs UI verifier** (the six states exist and are unit-tested in `OverrideImportDrawer.test.tsx`; no browser was opened)
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **Exists:** `GET|POST api/v1/ta/schedule/daily-overrides/import/{template|preview|commit}` (policy `ta.schedule.import`) → `ITaDailyOverrideImportService` / `TaDailyOverrideImportService` (one `AnalyzeAsync` for preview and commit; commit re-uploads the file). UI: `schedule/components/OverrideImportDrawer.tsx`, opened by "Nhập từ Excel" on the roster / daily-override tabs.
- **For later tickets:** `Modules/Ta/Shared/TaImportText` (header key, date cell) is the shared cell reader for T06; T31 must add the period-lock check to `CommitAsync`; T37's bulk chunking applies here too (one transaction, up to 12,400 rows and audit rows).
- **Migration 0107 used:** `sp_Ta_Schedule_ImportPattern_GetList` (pattern catalogue of the template, scoped by the import permission).
- **TBD – default applied:** "date limits" = the bulk action's limits (≤ 200 distinct employee codes, all dates within 62 consecutive days; technical cap 200 × 62 rows, 5 MB); no check against employment dates or past dates, as in the bulk action. A blank reason on an overwritten day clears the old reason (as bulk does).
- **TBD – default applied:** an employee outside the caller's import scope is reported as "not found" (no name or legal entity returned) instead of "forbidden".
- **Deviations:** three endpoints instead of the single `POST …/import` of spec §7 (preview and commit must be separate; template added). File-level limit breaches fail the whole preview with a code (`TOO_MANY_EMPLOYEES`, `DATE_RANGE_TOO_LONG`, `TOO_MANY_ROWS`, `TEMPLATE_MISMATCH`, `EMPTY_FILE`) rather than per-row errors.
- **Known limits:** row numbers come from the shared Excel parser, which drops blank lines, so a file with empty rows in the middle reports shifted numbers (same as the HRM offboarding import). The screen needs `ta.schedule.view` (one permission per screen in the area contract), so an import-only account can import through the API but cannot open the page.
- **Unverified:** browser check (viewports, dark mode); the template download and a real multipart upload against a running API; behaviour with a 12,400-row file (payload size, grid paging is client-side).
