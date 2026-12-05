# T28b: Place the "Giải trình" link on the employee's attendance tab and the timecard day drawer

**What to build:** T28 built `ExplainDayLink` (exported from `features/ta/requests`) but could not place it, because the two pages belong to other lanes. Place it in `MyAttendanceTab` (logs lane) and `TimecardDayDrawer` (timecard lane), on days that need an explanation.

**Blocked by:** T28; T09 and T33 merged (they hold the logs and timecard lanes on 2026-12-05).

**Lane:** logs + timecard (frontend only)   **Package:** TA-4

**Status:** ready-for-agent

**Read first:** ticket 28 `## Result`; rules `.claude/rules/20-…`, `25-…`.

- [ ] The link shows on a day that needs an explanation, for the signed-in employee's own days only, and opens the explanation request pre-filled as T28 defines.
- [ ] Not shown where the user cannot create an explanation; no new backend endpoint.
- [ ] Unit tests for both placements.
- [ ] UI checked in a browser per rule 25 — needs UI verifier.
- [ ] The check command from E01 is green (`-Frontend`).
