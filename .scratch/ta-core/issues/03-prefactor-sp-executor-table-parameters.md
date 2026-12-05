# T03: Prefactor: SP executor table parameters + per-call timeout, GUID list type

**What to build:** For the next agent: the read-side executor can pass a list of ids to a stored procedure as a table-valued parameter and accept a per-call timeout, and the database has the GUID list type the spec names — the two things the engine call needs.

**Blocked by:** None (can start immediately)

**Lane:** platform   **Package:** pre

**Status:** done — `d11e8b8`, merged `687c4de` (2026-12-05)

**Read first:** notes 01 §10 (SP read services); notes 02 §E (S4); notes 11 §6 (X1, X22) · wiki: `docs/wiki/migration-ledger.md` (number 0104 is reserved for this ticket), `docs/wiki/ta-core-build.md` (findings) · rules `.claude/rules/10-migration-workflow.mdc`, `15-backend-stored-procedure.mdc` · notes = exploration notes folder (location in the README, Sources)

- [ ] A migration with the number reserved in the ledger creates the GUID list table type idempotently.
- [ ] The executor passes a GUID list to a procedure and honours a caller-supplied timeout; existing callers are unaffected (default unchanged).
- [ ] SQL integration test, written first: a probe call with 0, 1 and 1,000 ids returns the expected rows.
- [ ] No dynamic SQL is introduced.
- [ ] Build has 0 errors; existing tests pass; the schema drift guard passes.
