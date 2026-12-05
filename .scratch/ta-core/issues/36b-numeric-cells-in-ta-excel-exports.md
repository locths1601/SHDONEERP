# T36b: Numbers as numeric cells in TA Excel exports

**What to build:** The xlsx helper that T09 introduced writes every cell as a string, so T36's timecard export puts working cards, minutes and OT as text: HR cannot sum or filter them in Excel. Let the helper write numeric cells (and, if T09's log export needs it, date/time cells), and use them in the T36 timecard export.

**Blocked by:** T09, T36

**Lane:** timecard (+ the TA xlsx helper wherever T09 put it)   **Package:** TA-5

**Status:** done — 225557b

**Read first:** tickets 09 and 36 `## Result`; the helper itself.

- [x] The helper can write a numeric cell; numbers keep their precision (cards with 3 decimals, minutes as integers) and display in Excel without the "number stored as text" warning.
- [x] The T36 timecard export writes every figure column as a number; text columns (code, name, unit) stay text; the totals row is numeric.
- [x] T09's log export still opens and reads the same (dates/times as real date cells only if it costs little; otherwise unchanged and say so).
- [x] The payroll feed API is unchanged.
- [x] Tests: a generated workbook is read back and the cell types are asserted.
- [x] The check command from E01 is green (`check.ps1 -Backend -Database ShdOneErp_Lane_T36b` after merging `feature/ta-core`: 2588 passed, 2 skipped, 0 failed).

## Result

- **Helper** (`backend/ShdOneErp.Application/Modules/StudentDirectory/Common/StudentExcelPackageHelper.cs` — T09 reused it, it was not new): `ExcelSheetInput` gains an optional 4th parameter `ColumnKinds` (`ExcelColumnKind.Text` | `Number`). A `Number` column writes a value matching `-?[0-9]+(\.[0-9]+)?` verbatim as a real numeric cell (no `t`, `<v>`, new style 2 = General format, border); any other value falls back to the guarded text cell; null/empty stays an empty text cell. No kinds = byte-for-byte the old cell output (only `styles.xml` gains the third `xf`). Next export: pass `ColumnKinds` and format numbers with `CultureInfo.InvariantCulture`.
- **T36 export** (`TaTimecardExportService.ExportExcelAsync`): first 4 columns text, every figure column (OT columns and totals row included) numeric; info sheet line "Định dạng số" reworded. Payroll feed (DTOs, controller, `GetPayrollFeedAsync`) untouched.
- **T09 log export: unchanged on purpose.** Real date cells would not cost little: the shared reader `ParseFile` turns any date-formatted cell into `yyyy-MM-dd` and drops the time, so date cells would change what T09's tests and the log import (same sheet name "Log chấm công") read back. Dates/times stay text.
- **Tests:** `ExcelNumericCellsTests` (reads styles + sheet XML back: numeric vs text cells, precision, negatives, fallback, empty, no-kinds unchanged, shared parser round trip) and `TaTimecardExportServiceTests.Excel_FigureColumnsAreNumericCells_TextColumnsStayText_IncludingTheTotalsRow`. Red run: 2 assertion failures after a compile-only API stub.
- **Unverified:** opening the file in desktop Excel (no "number stored as text" triangle) — asserted only through the XML (no `t`, style not `@`).
