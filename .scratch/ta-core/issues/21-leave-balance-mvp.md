# T21: Leave balance MVP

**What to build:** HR declares and imports leave entitlements per employee, type and year (or month); the balance is entitlements minus approved deducting leave; employees see their own balance; submitting leave beyond the balance is blocked.

**Blocked by:** T19 — Approval kernel + leave request

**Lane:** balance   **Package:** TA-4

**Status:** ready-for-agent

**Read first:** notes 02 §C (entitlements), §E (S8); notes 01 §1 (import pattern); notes 04 (Q-BAL-1, Q-BAL-2, Q-BAL-3) · spec §3.4, §6 · rules `.claude/rules/15-…`, `20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] A balance list (legal entity, org unit, year, leave type) for HR and a self-service balance view for the employee.
- [ ] Entitlements are created and edited with a row version; import has preview and commit.
- [ ] Only leave types flagged as deducting reduce the balance; cancelled or rejected requests do not.
- [ ] A request exceeding the remaining balance of a deducting leave type is blocked; pending requests reserve balance; HR creating on behalf follows the same rule — tested at the exact boundary — default applied and marked `TBD – default applied` in the spec status section (Q-BAL-1).
- [ ] Hour-unit leave is converted to a day fraction by the standard minutes of that day's shift, rounded to 3 decimals — default applied and marked `TBD – default applied` in the spec status section (Q-BAL-2).
- [ ] A monthly entitlement is usable only from its month on; no carry-over at year end — default applied and marked `TBD – default applied` in the spec status section (Q-BAL-3).
- [ ] View, edit and import permissions are independent, each enforced by the endpoint policy AND a service-level check per legal entity; the self-service view shows only the signed-in user's own balance. Security tests for each.
- [ ] Tests written first: balance arithmetic, boundary check, reservation by pending requests, import evaluator.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
