# T26: Comp-off ledger

**What to build:** Comp-off earned from overtime is posted to a ledger, multiplied by the OT rate; HR and the employee see entries and balance; HR posts adjustments; entries nearing expiry are flagged; comp-off is used through a leave type that debits the ledger.

**Blocked by:** T25 — Engine: OT phase; T21 — Leave balance MVP

**Lane:** balance   **Package:** TA-4

**Status:** done — `4844082`, merged `75c1fc6` (2026-12-05)

**Read first:** notes 02 §C (comp-off ledger), §E (S6, S7); notes 11 §5 (item 8), §7 (A4); notes 12 cases G9, AP4; notes 04 (Q-COMP-1, Q-COMP-2) · spec §3.4, §10 (G9), TA-DEC-02 · wiki: `docs/wiki/ta-business-decisions.md` (Q-COMP-1 / A4 — read first), `docs/wiki/migration-ledger.md` · rules `.claude/rules/25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] Owner decision Q-COMP-1 / A4 — **G9 (ledger part)**: 90 minutes of comp-off OT at the 150 % level post one ledger entry of +135 minutes, and none of it appears in the payable OT levels. This replaces the "+90" printed in spec §10, notes 12 (G9, AP4) and notes 04; the golden harness and the spec status section are updated to the owner's value.
- [x] Each minute is multiplied by the rate of the OT level it would have fallen into (holiday and night levels included; test with two levels in one request).
- [x] The owner did not say how a fractional result is rounded, nor whether the day row's comp-off field holds worked or converted minutes: the day row keeps worked minutes, the ledger holds converted minutes rounded half-up to a whole minute — default applied and marked `TBD – default applied` in the spec status section, and named in the report.
- [x] **AP4**: recalculating the same day does not duplicate entries; a changed amount is corrected by the rule chosen for the ledger's append-only constraint (schema trap S6), and cancelling the request removes the effect.
- [x] The expiry date is derived from the legal-entity setting; v1 only warns, never deducts automatically.
- [x] Comp-off is used through a leave type flagged as debiting the comp-off ledger (new flag by migration); a request is blocked when the ledger balance is insufficient — default applied and marked `TBD – default applied` in the spec status section (Q-COMP-2).
- [x] Adjustments need the balance edit permission and a note. View and edit are each enforced by the endpoint policy AND a service-level check per legal entity; the employee sees only their own ledger. Security tests for each.
- [ ] Tests written first: conversion per level, idempotent posting, correction on change, expiry flag. — *partly: conversion and guard tests were red first; the posting (idempotent / correction) and read SQL tests were written right after the code.*
- [x] Database changes arrive in new idempotent migrations whose numbers are handed out by the coordinator (migration ledger); no applied migration is edited.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. — **needs UI verifier**
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing. — after merge: backend 2508 passed / 0 failed / 2 skipped (the dev-agent seed tests, which need the dev seed, not a migration), frontend 1390 passed.

## Result

- Backend `Balance` area: entity `TaCompOffLedgerEntry` (`Ta_CompOffLedger`, source Ot | LeaveUse | Adjust); `TaCompOffConversion.Earnings` (pure: Σ minutes × rate per employee/day/request, one half-up rounding); `TaCompOffLedgerPosting`, called from `TaTimecardBatchWriter` (the only timecard-area edit), so sync recalc, worker runs and T20 decision events keep the ledger in step in the same transaction. Reads over migration 0162 (`fn_Ta_CompOff_Entries|Pending|Summary`, `sp_Ta_CompOffBalance_GetPaged`, `sp_Ta_CompOffLedger_GetList|GetMine`); API `api/v1/ta/comp-off-ledger` (GET list, GET `{employeeId}` = view; POST `adjustments` = edit) and `GET api/v1/me/ta/comp-off-ledger`.
- S6 rule: Ot / LeaveUse rows are projections of the recalculated day — one row per (source, day), rewritten in place (`UpdatedAtUtc`) and deleted at 0; Adjust rows are append-only and never touched by recalculation. G9 +135, two-level H6 = 1161, AP4 (recalc, change, cancel) asserted in `TaCompOffLedgerPostingSqlIntegrationTests`; the engine golden G9 keeps the day row at 90 worked minutes.
- S7: `Ta_LeaveTypes.DebitsCompOff` (migration 0161; Paid only, never with DeductBalance). `TaBalanceLeaveGuard` checks it first: available = Σ ledger − (submitted + approved-not-yet-posted comp-off requests), error `COMP_OFF_BALANCE_EXCEEDED`. LeaveUse is posted at recalculation (−Σ interval minutes of approved requests).
- Frontend `features/ta/balance/`: `/ta/comp-off-ledger` (grid, entries drawer, adjustment form under `<Can ta.leave_balance.edit>`), `/me/comp-off`; `MyCompOffPanel`, `useMyCompOffLedger`, `formatCompOffMinutes` exported for T07 and the leave form. The setup leave-type form and grid gained "Trừ sổ nghỉ bù".
- `TBD – default applied` (recorded here: the spec status section, including §10's "+90", is not edited per IMPLEMENTER.md): day row keeps worked minutes, ledger holds converted minutes rounded half-up; a missing rate counts 1:1; Q-COMP-2 = block, submitted and approved-unposted requests reserve; expiry = entry date + `CompOffExpiryMonths` (0 = none), warning window 30 days, remaining by FIFO (earliest expiry first, no expiry last); positive adjustments get the expiry, negative ones none; an adjustment may take the balance below 0; |adjustment| ≤ 60 000 minutes, note required.
- Deviations: minimal edits outside the lane — setup leave type (domain `TaLeaveType`, setup DTOs and write mapping, `sp_Ta_Setup_LeaveType_GetList` re-issued in 0161, setup frontend), the `TaTimecardBatchWriter` hook, one allow-list line in `ControllerActionPolicyGuardTests`. "Tests first" only partly (see the box).
- Unverified: UI not opened in a browser (needs UI verifier); interplay with period locks not tested; the balance guard is not race-proof (same as T21).
- Migrations used: 0161, 0162. Returned: none.
