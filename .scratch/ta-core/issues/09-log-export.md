# T09: Log export

**What to build:** HR exports the currently filtered log list to Excel.

**Blocked by:** T05 — Log list, manual add, void

**Lane:** logs   **Package:** TA-2

**Status:** ready-for-agent

**Read first:** notes 01 §2 (Excel export) · spec §3.3, §6 · rules `.claude/rules/25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] The export has its own permission, independent from view, enforced by the endpoint policy, a service-level check per legal entity and a UI gate; security test: view without export → 403.
- [ ] The export honours the current filters and the legal-entity scope; a row cap is reported with a clear message.
- [ ] Cell values are protected against formula injection (test); the file name carries the date range.
- [ ] Tests written first for the scope, the cap and the injection guard.
- [ ] The toolbar with the export action passes the rule-25 check at the four viewports (1440×800, 1280×540, 900×600, 375×812) and in dark mode.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
