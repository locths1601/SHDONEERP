# T36: Excel export and payroll feed

**What to build:** HR downloads the monthly summary per employee as Excel, and payroll reads the same content through an API for locked periods.

**Blocked by:** T30 — Periods: list, create, transitions, reopen; T32 — Manual overrides

**Lane:** timecard   **Package:** TA-5

**Status:** done — 2613a69

**Read first:** notes 01 §2 (Excel export); notes 11 §5 (item 5), §7 (A4, A24); notes 04 (Q-EXPORT, Q-HOL-3) · spec §7 (export, payroll feed), TA-DEC-08 · wiki: `docs/wiki/ta-business-decisions.md` (Q-COMP-1 / A4, Q-HOL-1 / A5) · rules `.claude/rules/25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] One row per employee: working cards, paid / unpaid / social-insurance leave, mission, absent, holiday cards, OT per level with its rate, comp-off, late/early, night.
- [x] Values are effective values (an active override wins).
- [x] Owner decisions are visible in the numbers: OT per level holds payable minutes only and comp-off is its own column; holiday cards are their own column; normal hours worked on a holiday are not presented as payable normal hours (test on a holiday-worked fixture).
- [x] The payroll feed returns data only for locked periods.
- [x] Excel and API totals are equal on the same period (test).
- [ ] The layout is a flat table, one row per employee, with the columns of spec §7 — default applied and marked `TBD – default applied` in the spec status section (Q-EXPORT).
- [ ] Công lễ is reported in its own column and inside the recognised total — default applied and marked `TBD – default applied` in the spec status section (Q-HOL-3).
- [x] Both the download and the feed need the timecard export permission, independent from view, enforced by the endpoint policy AND a service-level check per legal entity; security test: view without export → 403 on both. Cell values are protected against formula injection.
- [ ] The export action on the timecard toolbar passes the rule-25 check at the four viewports (1440×800, 1280×540, 900×600, 375×812) and in dark mode. — needs UI verifier
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **SQL** 0171 `sp_Ta_Timecard_PeriodSummary_Get(@CurrentUserId, @PeriodId, @MaxRows)`: 3 sets — period + `CanExport` (`fn_Ta_CanSee` on `ta.timecard.export`) + `EmployeeCount`; one row per employee (days by `PeriodId`, values via `fn_Ta_Timecard_DayEffective`; roster employees with no day get a zero row); payable OT per (employee, level, rate) — rate = line `OtIndex N` of the day's shift scale set, NULL if missing. Over the cap: count only. **0172 unused — returned.**
- **Backend:** `ITaTimecardExportService` / `TaTimecardExportService` builds ONE `TaPayrollFeedDto` (`DTOs/TaTimecardExportDtos.cs`) for both outputs; `TaTimecardExportController`: `GET api/v1/ta/timecards/export?periodId` (xlsx, any status, info sheet says "số liệu tạm" when not locked) and `GET api/v1/ta/payroll-feed?periodId` (Locked only, else `TA_PERIOD_NOT_LOCKED` 400). Policy + service check of `ta.timecard.export` at the period's legal entity; reuses T09's `StudentExcelPackageHelper` (formula guard) and `TaLogsExportService.MaxRows` / `ContentType`.
- **Owner decisions in the numbers** (SQL test on G1 + G10-ot fixtures, real engine): "Giờ làm việc thường" and "Giờ đêm" count NonOT only on required non-holiday days (holiday worker: 480 not 960, OT3 @300 % = 600); OT columns hold `Ot1..Ot10` only, comp-off has its own column; công lễ own column and inside "Công được hưởng".
- **Frontend:** "Xuất Excel" in the timecard toolbar's pinned right group under `<Can ta.timecard.export>` (`TA_TIMECARD_EXPORT_PERMISSION`, `useExportTimecardSummary`, `utils/timecardExport.ts`); exports the period being viewed, no period → warning toast.
- **TBD – default applied** (sentences for the spec status section, boxes 6–7 unticked because IMPLEMENTER.md forbids editing it): "Q-EXPORT: bảng phẳng một dòng một nhân viên + dòng Tổng cộng, OT một cột cho mỗi cặp (mức, hệ số) phát sinh trong kỳ, số ghi dạng chữ bất biến (dấu chấm) vì bộ tạo xlsx chỉ ghi chuỗi — TBD – default applied. Q-HOL-3: công lễ cột riêng và nằm trong công được hưởng — TBD – default applied. A24: giờ thường / giờ đêm chỉ tính ngày bắt buộc không phải lễ (cả ngày không bắt buộc) — TBD – default applied." Also: Excel allowed on unlocked periods; export needs a selected period; employees listed = day rows of the period ∪ roster of the period's legal entity; rate read from the shift's current scale set (not stored at calculation).
- **Deviations / gaps:** no audit entry for the export or feed — `IAuditLogService` has no implementation (environment-gaps #10). Cells are text, not numbers (helper limitation). Controller written in the same step as its security test (not one red run apart).
- **Unverified:** browser check (viewports, dark mode) — needs UI verifier; export time on a large legal entity.
