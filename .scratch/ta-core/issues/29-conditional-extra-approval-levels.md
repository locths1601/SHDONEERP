# T29: Conditional extra approval levels

**What to build:** HR configures, per request type and legal entity, when a second approval level is required (for example leave longer than N days, an overseas mission, OT above N hours a month) and who approves it; matching requests then need that extra decision.

**Blocked by:** T22 — Mission request; T24 — OT request

**Lane:** requests   **Package:** TA-4

**Status:** ready-for-agent

**Read first:** notes 01 §3 (engine limits, approval chain); notes 02 §E (S14); notes 04 (Q-APPR-2) · spec §3.4 (TA-DEC-04) · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] With no configuration, behaviour equals T19: one level, the direct manager.
- [ ] A matching condition adds the configured level; the request is approved only after the last level; each level's decider is recorded in the history.
- [ ] Changing the configuration does not alter requests already submitted (test).
- [ ] The mechanism ships with no extra level configured; HR configures thresholds and approvers per legal entity — default applied and marked `TBD – default applied` in the spec status section (Q-APPR-2).
- [ ] Configuration needs the setup manage permission, enforced by the endpoint policy AND a service-level check per legal entity; the extra level's decider is enforced by the kernel like the first level. Security tests for both.
- [ ] Tests written first: condition matching per request type, two-level completion, frozen configuration on submitted requests.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
