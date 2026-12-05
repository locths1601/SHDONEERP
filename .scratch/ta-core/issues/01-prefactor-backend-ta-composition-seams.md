# T01: Prefactor: backend TA composition seams

**What to build:** For the next agent: after this ticket a TA backend slice adds its entities, mappings, services and read procedures by editing only its own lane's files — the shared hot files get one TA entry point each, written once. Users see no change. The helpers every slice needs (row-version check, "today" clock, duplicate-key detection, per-legal-entity permission check, "employee of the signed-in user" resolver) exist once.

**Blocked by:** None (can start immediately)

**Lane:** all backend   **Package:** pre

**Status:** done — `484b1ab` (2026-12-05)

**Read first:** notes 01 §12 (TA conventions), §0 (state of the tree); notes 03 §0 (shared hot files, lanes) · wiki: `docs/wiki/agent-playbook.md` · rules `.claude/rules/00-stack-reality.mdc`, `15-backend-stored-procedure.mdc`, `50-do-and-dont.mdc` · notes = exploration notes folder (location in the README, Sources)

- [ ] The data context, its interface, dependency registration, entity configuration and read services each expose one TA entry point; adding an entity in one lane touches only that lane's files (shown by a dry-run note in the report).
- [ ] The signed-in user's employee resolver exists once and is covered by a unit test written first (no employee linked → clear error).
- [ ] The per-legal-entity permission helper is the one later tickets use for their service-level check; unit test: no scope on the legal entity → denied (fail-closed).
- [ ] Build has 0 errors; all existing TA unit and SQL integration tests pass unchanged; the schema drift guard passes.
- [ ] No endpoint, route, permission or response shape changes.
