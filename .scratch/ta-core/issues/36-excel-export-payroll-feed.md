# T36: Excel export and payroll feed

**What to build:** HR downloads the monthly summary per employee as Excel, and payroll reads the same content through an API for locked periods.

**Blocked by:** T30 — Periods: list, create, transitions, reopen; T32 — Manual overrides

**Lane:** timecard   **Package:** TA-5

**Status:** ready-for-agent

**Read first:** notes 01 §2 (Excel export); notes 11 §5 (item 5), §7 (A4, A24); notes 04 (Q-EXPORT, Q-HOL-3) · spec §7 (export, payroll feed), TA-DEC-08 · wiki: `docs/wiki/ta-business-decisions.md` (Q-COMP-1 / A4, Q-HOL-1 / A5) · rules `.claude/rules/25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] One row per employee: working cards, paid / unpaid / social-insurance leave, mission, absent, holiday cards, OT per level with its rate, comp-off, late/early, night.
- [ ] Values are effective values (an active override wins).
- [ ] Owner decisions are visible in the numbers: OT per level holds payable minutes only and comp-off is its own column; holiday cards are their own column; normal hours worked on a holiday are not presented as payable normal hours (test on a holiday-worked fixture).
- [ ] The payroll feed returns data only for locked periods.
- [ ] Excel and API totals are equal on the same period (test).
- [ ] The layout is a flat table, one row per employee, with the columns of spec §7 — default applied and marked `TBD – default applied` in the spec status section (Q-EXPORT).
- [ ] Công lễ is reported in its own column and inside the recognised total — default applied and marked `TBD – default applied` in the spec status section (Q-HOL-3).
- [ ] Both the download and the feed need the timecard export permission, independent from view, enforced by the endpoint policy AND a service-level check per legal entity; security test: view without export → 403 on both. Cell values are protected against formula injection.
- [ ] The export action on the timecard toolbar passes the rule-25 check at the four viewports (1440×800, 1280×540, 900×600, 375×812) and in dark mode.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
