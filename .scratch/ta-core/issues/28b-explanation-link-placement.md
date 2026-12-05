# T28b: Place the "Giải trình" link on the employee's attendance tab and the timecard day drawer

**What to build:** T28 built `ExplainDayLink` (exported from `features/ta/requests`) but could not place it, because the two pages belong to other lanes. Place it in `MyAttendanceTab` (logs lane) and `TimecardDayDrawer` (timecard lane), on days that need an explanation.

**Blocked by:** T28; T09 and T33 merged (they hold the logs and timecard lanes on 2026-12-05).

**Lane:** logs + timecard (frontend only)   **Package:** TA-4

**Status:** done — ede8c77

**Read first:** ticket 28 `## Result`; rules `.claude/rules/20-…`, `25-…`.

- [x] The link shows on a day that needs an explanation, for the signed-in employee's own days only, and opens the explanation request pre-filled as T28 defines.
- [x] Not shown where the user cannot create an explanation; no new backend endpoint.
- [x] Unit tests for both placements.
- [ ] UI checked in a browser per rule 25 — needs UI verifier.
- [x] The check command from E01 is green (`-Frontend`).

## Result

- `MyAttendanceTab` (logs): column "Trạng thái công" (now 220px) shows `<ExplainDayLink scope="me" workDate calculationStatus />` next to the status badge. Self-service: no `ta.*` permission, no employee id in the URL (the server takes the employee from the login); clicking switches to tab "Đơn từ" and `MyRequestsPanel` opens the pre-filled form (T28's `lrExplain` / `lrMissing`). Which rows may carry it: `canOfferExplanation(row)` in `logs/utils/myAttendance.ts` (calculated, not today, not future); `ExplainDayLink` then keeps only MissingIn / MissingOut / NeedsExplanation.
- `TimecardDayDrawer` (timecard): tab "Ngày", badge row, `<ExplainDayLink scope="hr" employeeId workDate calculationStatus />` → `/ta/explanations?new=1&newEmp…` (form "lập thay"). Shown only with `ta.explanation.create` (checked by the link) AND `ta.explanation.view` (checked by the drawer: the `/ta/explanations` route needs it, without it the link would land on a 403). The backend re-checks both per legal entity.
- Reading of criterion 1: "own days only" applies to the personal page (`scope="me"` cannot address anyone else); the HR drawer places the HR on-behalf link T28 defined, gated by permission.
- `TBD – default applied`: no link on today in "Công của tôi" — the day is still running, a missing out is expected until the employee checks out. The HR drawer has no such rule (HR decides).
- Tests: `logs/__tests__/MyAttendanceExplainLink.test.tsx` (new file, so T34's edits to `MyAttendancePage.test.tsx` do not collide), describe "T28b" at the end of `timecard/__tests__/TaTimecardPage.test.tsx`.
- Not done: the link still shows when the day already has a pending explanation (the backend refuses with `EXPLANATION_OVERLAP`; neither page's read returns explanations). Unverified: browser check (box 4).
