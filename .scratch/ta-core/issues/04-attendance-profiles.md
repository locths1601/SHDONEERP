# T04: Attendance profiles

**What to build:** HR opens the attendance-log screen (new route and menu entry) and, on its first tab, sees one row per employee with machine code, web and mobile check-in switches and exemption, and edits them in a drawer.

**Blocked by:** T01 — Prefactor: backend TA composition seams; T02 — Prefactor: frontend TA composition seams; E01 — Test and lane isolation with one check command; E02 — SPA token refresh and dev-only agent account

**Lane:** logs   **Package:** TA-2

**Status:** ready-for-agent

**Read first:** notes 02 §A (time profiles); notes 01 §9 (employee display, lookup), §11 (menu registry), §12; notes 04 (Q-PERM-1) · spec `docs/hrm/TA_CORE_SPEC_V1.md` §3.3, §6 · rules `.claude/rules/15-…`, `20-…`, `25-…`, `40-permission-codes.mdc` · notes = exploration notes folder (location in the README, Sources)

- [ ] Paged, sortable list (search, legal entity, org unit) scoped fail-closed to the user's legal entities.
- [ ] Saving creates the profile on first edit; a duplicate machine code inside a legal entity is rejected with a readable conflict; a stale row version is rejected with a "reload" message.
- [ ] Viewing needs the log view permission and editing the log create permission, each enforced by the endpoint policy AND by a service-level check per legal entity; security tests show 403 without the permission and no rows outside scope.
- [ ] Profiles are edited with the log create permission — default applied and marked `TBD – default applied` in the spec status section (Q-PERM-1).
- [ ] Employees are shown with the standard employee name tag.
- [ ] Tests written first: write service (create on first edit, duplicate code, stale version), SQL integration test of the list procedure (paging, sort whitelist, scope), drawer component test.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
