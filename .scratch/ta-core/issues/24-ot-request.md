# T24: OT request

**What to build:** Employees and HR register overtime by time range or by hours (before / middle / after the normal hours), choose pay or comp-off, and may register late inside the configured window.

**Blocked by:** T19 — Approval kernel + leave request

**Lane:** requests   **Package:** TA-4

**Status:** ready-for-agent

**Read first:** notes 02 §C (OT requests); notes 04 (Q-OT-2, Q-OT-3, Q-LEAVE-1) · spec §3.4 (TA-DEC-09), §3.1 (settings) · wiki: `docs/wiki/ta-business-decisions.md` (Q-OT-2) · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] Comp-off is selectable only when the legal entity enables it (server-side check, test).
- [ ] Late registration is allowed only when the work date is no older than the configured number of days; it is flagged on the request and still needs approval.
- [ ] Mode-specific validation mirrors the table's check constraint and returns field errors, never a server error.
- [ ] OT requests use the same inbox, list and flow as the other types; approve and cancel raise events.
- [ ] Legal OT caps are not enforced; the month-to-date total is shown on the request and in the approval drawer — default applied and marked `TBD – default applied` in the spec status section (Q-OT-3).
- [ ] A request for a day without a shift gets no special handling (it yields zero OT until HR assigns a shift) — default applied and marked `TBD – default applied` in the spec status section (Q-OT-2).
- [ ] Cancellation and past-date rules are the same as for leave — default applied and marked `TBD – default applied` in the spec status section (Q-LEAVE-1).
- [ ] The type's view, create and approve permissions are each enforced by the endpoint policy AND a service-level check per legal entity; self-service calls never accept an employee id. Security tests for both paths.
- [ ] Tests written first: comp-off switch, late-registration window at its boundary, validation per mode.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
