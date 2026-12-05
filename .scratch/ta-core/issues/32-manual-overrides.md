# T32: Manual overrides

**What to build:** HR overrides a whitelisted numeric field of a day with a reason; the grid marks overridden cells; removing the override restores the engine value.

**Blocked by:** T16 — Monthly timecard grid and day drawer

**Lane:** timecard   **Package:** TA-5

**Status:** ready-for-agent

**Read first:** notes 02 §D (overrides), §E (S10); notes 11 §5 (items 4, 5); notes 12 case G17 · spec §2.1 (D11), §3.5, §10 (G17) · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] **G17**: override the card count, recalculate → the override is still effective and the engine value is kept underneath.
- [ ] The field whitelist is enforced server-side; a reason is mandatory; at most one active override per field (the old one is deactivated, history kept).
- [ ] Overriding needs the timecard edit permission, enforced by the endpoint policy AND a service-level check per legal entity; it is audited; a stale version is rejected with a conflict. Security test: view without edit → 403.
- [ ] The drawer shows the engine value, the override value, who and when.
- [ ] Tests written first: whitelist, single active override, survival across recalculation, removal.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
