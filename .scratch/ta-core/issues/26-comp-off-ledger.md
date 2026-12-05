# T26: Comp-off ledger

**What to build:** Comp-off earned from overtime is posted to a ledger, multiplied by the OT rate; HR and the employee see entries and balance; HR posts adjustments; entries nearing expiry are flagged; comp-off is used through a leave type that debits the ledger.

**Blocked by:** T25 — Engine: OT phase; T21 — Leave balance MVP

**Lane:** balance   **Package:** TA-4

**Status:** ready-for-agent

**Read first:** notes 02 §C (comp-off ledger), §E (S6, S7); notes 11 §5 (item 8), §7 (A4); notes 12 cases G9, AP4; notes 04 (Q-COMP-1, Q-COMP-2) · spec §3.4, §10 (G9), TA-DEC-02 · wiki: `docs/wiki/ta-business-decisions.md` (Q-COMP-1 / A4 — read first), `docs/wiki/migration-ledger.md` · rules `.claude/rules/25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] Owner decision Q-COMP-1 / A4 — **G9 (ledger part)**: 90 minutes of comp-off OT at the 150 % level post one ledger entry of +135 minutes, and none of it appears in the payable OT levels. This replaces the "+90" printed in spec §10, notes 12 (G9, AP4) and notes 04; the golden harness and the spec status section are updated to the owner's value.
- [ ] Each minute is multiplied by the rate of the OT level it would have fallen into (holiday and night levels included; test with two levels in one request).
- [ ] The owner did not say how a fractional result is rounded, nor whether the day row's comp-off field holds worked or converted minutes: the day row keeps worked minutes, the ledger holds converted minutes rounded half-up to a whole minute — default applied and marked `TBD – default applied` in the spec status section, and named in the report.
- [ ] **AP4**: recalculating the same day does not duplicate entries; a changed amount is corrected by the rule chosen for the ledger's append-only constraint (schema trap S6), and cancelling the request removes the effect.
- [ ] The expiry date is derived from the legal-entity setting; v1 only warns, never deducts automatically.
- [ ] Comp-off is used through a leave type flagged as debiting the comp-off ledger (new flag by migration); a request is blocked when the ledger balance is insufficient — default applied and marked `TBD – default applied` in the spec status section (Q-COMP-2).
- [ ] Adjustments need the balance edit permission and a note. View and edit are each enforced by the endpoint policy AND a service-level check per legal entity; the employee sees only their own ledger. Security tests for each.
- [ ] Tests written first: conversion per level, idempotent posting, correction on change, expiry flag.
- [ ] Database changes arrive in new idempotent migrations whose numbers are handed out by the coordinator (migration ledger); no applied migration is edited.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
