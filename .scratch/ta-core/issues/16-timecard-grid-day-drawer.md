# T16: Monthly timecard grid and day drawer

**What to build:** HR opens the timecard screen as an employee × day grid for a month or period, with status chips, totals per employee and a drawer showing the detail of a day; HR with the manage permission also sees a debug tab.

**Blocked by:** T11 — Engine walking skeleton: recalculate one employee end to end

**Lane:** timecard   **Package:** TA-3

**Status:** ready-for-agent

**Read first:** spec §7 (Bảng công), §8 · notes 01 §10 (JSON column pattern), §12; notes 11 §4, §5 (item 5, effective value); notes 04 (Q-HOL-3) · wiki: `docs/wiki/user-preferences.md` (roster orientation, Excel feel) · rules `.claude/rules/15-…`, `20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] Paged by employee; filters legal entity, org unit (including children) and search; server-side sorting by whitelist.
- [ ] The displayed value is the active override if any, otherwise the engine value (works before T32 exists, with no overrides).
- [ ] Total OT is the sum of the ten OT levels; totals include holiday cards once T15 is merged (see T15 for who adds the column).
- [ ] Holiday cards are shown in their own column and inside the recognised total — default applied and marked `TBD – default applied` in the spec status section (Q-HOL-3).
- [ ] The grid follows the roster's Excel-like conventions (column letters, row numbers, cell tooltips) and shows employees with the standard name tag.
- [ ] Reading needs the timecard view permission, enforced by the endpoint policy AND a service-level check, fail-closed per legal entity. The debug tab is hidden, and the single-day debug call refused, without the manage permission. Security tests for both.
- [ ] Tests written first: list procedure (paging, sort whitelist, scope, org-unit children), effective-value rule, grid and drawer components.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
