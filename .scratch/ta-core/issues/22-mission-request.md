# T22: Mission request

**What to build:** Employees and HR create business-trip / work-from-home requests (kind, unit, place, purpose, cost, contact, attachments) that go through the same submit / approve / cancel flow as leave.

**Blocked by:** T19 — Approval kernel + leave request

**Lane:** requests   **Package:** TA-4

**Status:** ready-for-agent

**Read first:** notes 02 §C (mission requests and intervals), §E (S9, S16); notes 01 §6 (file attachments); notes 04 (Q-LEAVE-1) · spec §3.4 · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] Intervals are generated per day from the schedule for day, half-day and multi-day units and from the entered times for the hour unit.
- [ ] A cost requires a currency; an overseas mission requires a country; attachments are stored through the document storage service and listed on the request.
- [ ] Missions appear in the same inbox tab and "my requests" list as leave, with their own type filter.
- [ ] Approve and cancel raise events; there is no engine effect yet (T23).
- [ ] Cancellation and past-date rules are the same as for leave — default applied and marked `TBD – default applied` in the spec status section (Q-LEAVE-1).
- [ ] The type's view, create and approve permissions are each enforced by the endpoint policy AND a service-level check per legal entity; self-service calls never accept an employee id. Security tests for both paths.
- [ ] Tests written first: interval generation per unit, field rules, attachment listing.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
