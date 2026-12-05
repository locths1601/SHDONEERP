# T21: Leave balance MVP

**What to build:** HR declares and imports leave entitlements per employee, type and year (or month); the balance is entitlements minus approved deducting leave; employees see their own balance; submitting leave beyond the balance is blocked.

**Blocked by:** T19 — Approval kernel + leave request

**Lane:** balance   **Package:** TA-4

**Status:** ready-for-agent

**Read first:** notes 02 §C (entitlements), §E (S8); notes 01 §1 (import pattern); notes 04 (Q-BAL-1, Q-BAL-2, Q-BAL-3) · spec §3.4, §6 · rules `.claude/rules/15-…`, `20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] A balance list (legal entity, org unit, year, leave type) for HR and a self-service balance view for the employee.
- [x] Entitlements are created and edited with a row version; import has preview and commit.
- [x] Only leave types flagged as deducting reduce the balance; cancelled or rejected requests do not.
- [x] A request exceeding the remaining balance of a deducting leave type is blocked; pending requests reserve balance; HR creating on behalf follows the same rule — tested at the exact boundary — default applied and marked `TBD – default applied` in the spec status section (Q-BAL-1).
- [x] Hour-unit leave is converted to a day fraction by the standard minutes of that day's shift, rounded to 3 decimals — default applied and marked `TBD – default applied` in the spec status section (Q-BAL-2).
- [x] A monthly entitlement is usable only from its month on; no carry-over at year end — default applied and marked `TBD – default applied` in the spec status section (Q-BAL-3).
- [x] View, edit and import permissions are independent, each enforced by the endpoint policy AND a service-level check per legal entity; the self-service view shows only the signed-in user's own balance. Security tests for each.
- [x] Tests written first: balance arithmetic, boundary check, reservation by pending requests, import evaluator.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. — **needs UI verifier** (the six states exist and are unit-tested; no browser was opened)
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- Backend area `Balance`: entity `TaLeaveEntitlement`; `TaLeaveBalanceCalculator` (pure arithmetic) + `TaLeaveBalanceGuard : ITaLeaveBalanceGuard` (`Modules/Ta/Services/TaBalance*.cs`, `Interfaces/ITaBalanceServices.cs`); write `TaLeaveEntitlementWriteService`, import `TaLeaveEntitlementImportService` (re-uploads the previewed file on commit, all-or-nothing, like T10); reads `TaLeaveBalanceReadService` over migration 0123 (`fn_Ta_LeaveBalance_Usage`, `fn_Ta_LeaveBalance_Rows`, `sp_Ta_LeaveBalance_GetPaged|GetMine|LeaveType_GetList`, `sp_Ta_LeaveEntitlement_GetList`). API `api/v1/ta/leave-balances/**` (view / edit / import policies) and `GET api/v1/me/ta/leave-balance`.
- Hook into the requests area — the ONLY edit outside the lane: `TaRequestsLeaveService.cs` (+7/−2) takes an optional `ITaLeaveBalanceGuard` (DI always supplies it) and calls it last in `CheckBeforeSubmitAsync`; error code `LEAVE_BALANCE_EXCEEDED` (HTTP 400, shown by the leave form as a toast). Also one line in the shared guard list `ControllerActionPolicyGuardTests` for the self-service action.
- Balance rule: per employee × leave type × calendar year of each leave day. E(k) = whole-year rows + monthly rows ≤ month k; U(k) = approved + pending days with work date ≤ month k; a request is allowed when E(k) ≥ U(k) for every month from its first month to December, so "remaining" = min over the months still ahead. No entitlement = 0 = blocked. T26 (comp-off) adds its ledger next to this in the same area and registration.
- Frontend `features/ta/balance/`: `/ta/leave-balance` (grid, entitlement drawer with per-row save + row version, Excel import drawer) and `/me/leave-balance`; `MyLeaveBalancePanel`, `useMyLeaveBalance`, `TA_BALANCE_QUERY_KEY` are exported for T07 and for the leave form.
- `TBD – default applied` (recorded here, not in the spec status section, per IMPLEMENTER.md): Q-BAL-1 (block; pending reserves; HR on behalf same rule), Q-BAL-2 (hour leave = minutes ÷ the shift's standard non-OT minutes, 3 decimals — the value T19 stores in `TotalDays`; interval rows carry no day value, so day = 1, half-day = 0.5, hour = the request's `TotalDays` split by minutes), Q-BAL-3 (monthly row usable from its month; years never mix). Also defaulted: drafts do not reserve; entitlement days 0–366 with 2 decimals (no negative adjustment rows); an entitlement may be lowered below what is used (the grid then shows "Âm quỹ"); no delete (set 0); the list shows only employee × type pairs that have an entitlement or usage in the year; scope of the list = the employee's current legal entity, scope of a row edit = the legal entity stored on the row.
- Deviations: the "tests written first" box — the calculator tests were written before the code, the guard / import / API tests in the same slice right after it. Duplicate entitlement answers 400 (`DUPLICATE_ENTITLEMENT`), not 409, because the shared `ApiControllerBase` maps only fixed codes.
- Open / unverified: UI not opened in a browser. The balance check is not race-proof (two submits at once can both pass — same as T19's overlap check). The leave form does not yet show the remaining balance and the requests hooks do not invalidate `TA_BALANCE_QUERY_KEY` (the balance screens refetch on mount instead). Approving does not re-check the balance (an entitlement lowered after submit can go negative).
- Migrations used: 0123. Returned: 0124.
