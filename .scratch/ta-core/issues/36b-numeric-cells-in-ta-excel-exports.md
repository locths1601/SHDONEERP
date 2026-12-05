# T36b: Numbers as numeric cells in TA Excel exports

**What to build:** The xlsx helper that T09 introduced writes every cell as a string, so T36's timecard export puts working cards, minutes and OT as text: HR cannot sum or filter them in Excel. Let the helper write numeric cells (and, if T09's log export needs it, date/time cells), and use them in the T36 timecard export.

**Blocked by:** T09, T36

**Lane:** timecard (+ the TA xlsx helper wherever T09 put it)   **Package:** TA-5

**Status:** ready-for-agent

**Read first:** tickets 09 and 36 `## Result`; the helper itself.

- [ ] The helper can write a numeric cell; numbers keep their precision (cards with 3 decimals, minutes as integers) and display in Excel without the "number stored as text" warning.
- [ ] The T36 timecard export writes every figure column as a number; text columns (code, name, unit) stay text; the totals row is numeric.
- [ ] T09's log export still opens and reads the same (dates/times as real date cells only if it costs little; otherwise unchanged and say so).
- [ ] The payroll feed API is unchanged.
- [ ] Tests: a generated workbook is read back and the cell types are asserted.
- [ ] The check command from E01 is green.
