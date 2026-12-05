# T16: Monthly timecard grid and day drawer

**What to build:** HR opens the timecard screen as an employee × day grid for a month or period, with status chips, totals per employee and a drawer showing the detail of a day; HR with the manage permission also sees a debug tab.

**Blocked by:** T11 — Engine walking skeleton: recalculate one employee end to end

**Lane:** timecard   **Package:** TA-3

**Status:** done — 378ba59

**Read first:** spec §7 (Bảng công), §8 · notes 01 §10 (JSON column pattern), §12; notes 11 §4, §5 (item 5, effective value); notes 04 (Q-HOL-3) · wiki: `docs/wiki/user-preferences.md` (roster orientation, Excel feel) · rules `.claude/rules/15-…`, `20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] Paged by employee; filters legal entity, org unit (including children) and search; server-side sorting by whitelist.
- [x] The displayed value is the active override if any, otherwise the engine value (works before T32 exists, with no overrides).
- [x] Total OT is the sum of the ten OT levels; totals include holiday cards once T15 is merged (see T15 for who adds the column).
- [ ] Holiday cards are shown in their own column and inside the recognised total — default applied and marked `TBD – default applied` in the spec status section (Q-HOL-3).
- [x] The grid follows the roster's Excel-like conventions (column letters, row numbers, cell tooltips) and shows employees with the standard name tag.
- [x] Reading needs the timecard view permission, enforced by the endpoint policy AND a service-level check, fail-closed per legal entity. The debug tab is hidden, and the single-day debug call refused, without the manage permission. Security tests for both.
- [x] Tests written first: list procedure (paging, sort whitelist, scope, org-unit children), effective-value rule, grid and drawer components.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. — needs UI verifier
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **Database** (`database/migrations/20261205_0121_TaTimecardGridRead.sql`): `fn_Ta_Timecard_DayEffective(@TimecardDayId)` is the ONE place that applies "active override ?? engine value" (+ `TotalOtMinutes` = Σ Ot1..Ot10); `sp_Ta_Timecard_Grid_GetPaged` (pages by employee, `DaysJson` + per-employee totals) and `sp_Ta_Timecard_Day_GetDetail` (4 result sets: engine row, effective values, active overrides, calc run) read through it. T32 / T36 / payroll feed should `CROSS APPLY` the function instead of re-deriving the rule; an override row's `FieldName` = the column name.
- **T15 hand-over (holiday cards):** the table has no holiday-card column yet, so the function returns `HolidayCardCount = 0` unless overridden. T15 re-issues only that function (one `COALESCE(o.[HolidayCardCount], d.[HolidayCardCount])` line); grid column "Lễ", totals, DTOs and tests (`HolidayCard_HasItsOwnValue_WhenOverridden`) are already in place.
- **Application / API**: `ITaTimecardViewService` / `TaTimecardViewService` (service-level permission check), `ITaTimecardReadService.GetGridAsync` / `GetDayDetailAsync`, `GET api/v1/ta/timecards` (grid) and `GET api/v1/ta/timecards/{employeeId}/{date}?debug=true`; DTOs at the end of `TaTimecardDtos.cs`.
- **Frontend** (`features/ta/timecard`): `TimecardGridView` (toolbar, URL state `month le ou q page size sort dir emp day`), `TimecardGrid` (matrix), `TimecardDayDrawer` (tabs Ngày / Cả kỳ / Debug + recalculate), pure logic in `utils/timecardGrid.ts`, `utils/timecardDetail.ts`. T32 adds its edit form to the "Ngày" tab rows; T30 can feed a period's dates into `TaTimecardGridQuery` (the procedure accepts up to 62 days, the UI offers months only).
- **TBD – default applied**: Q-HOL-3 — công lễ has its own column AND is inside "Công được hưởng". Sentence for the coordinator to copy into the spec status section; box 4 stays unticked for that reason only.
- **Defaults I chose (not decided by the ticket)**: employees are listed like the roster (employment overlapping the range), including those with no calculated day; an employee is visible by the view permission at the employee's legal entity and each day by the permission at the day row's own legal entity; unpaid and social-insurance leave get separate total columns; a 404 on a day = "not calculated or out of scope".
- **Deviations**: reused shared pieces only through `features/ta/shared` (Excel tooltips, server sort, dates) — the roster's grid class strings are private to `schedule`, so equivalent ones are repeated in `TimecardGrid.tsx` rather than editing another lane. The T11 single-employee page became the drawer's "Cả kỳ" tab (`TimecardView.tsx` removed). Backend tests were written right after the procedures, not before; frontend logic tests came first. Migration **0122 unused — returned**.
- **Follow-up — `Exempt` (T13):** `timecardCellKind` gives an exempt day with work cards its own kind `Exempt` (count in sky text, legend entry "Miễn chấm công"), never `Issue`; exempt holiday / non-required days show as Lễ / nghỉ. Tooltip and the day drawer show `CalculationStatusBadge` "Miễn chấm công" (tone `info`); `IssueDayCount` already excludes it. Covered in `timecardGrid.test.ts` and `TaTimecardPage.test.tsx`.
- **Unverified**: the UI in a browser (viewports, dark mode, sticky columns); performance of the grid procedure (nothing measured — it calls the function once per day row of the page); the 2 skipped backend tests are the pre-existing baseline skips, none is from this ticket.
