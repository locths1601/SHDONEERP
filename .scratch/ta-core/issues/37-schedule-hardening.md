# T37: Schedule hardening (overlap race, bulk chunking)

**What to build:** Two simultaneous assignment creations for the same target can no longer produce overlapping ranges, and large bulk shift changes are written in chunks, with a result per chunk.

**Blocked by:** T01 — Prefactor: backend TA composition seams; E01 — Test and lane isolation with one check command

**Lane:** schedule   **Package:** TA-5

**Status:** ready-for-agent

**Read first:** spec §9.3 ("Tồn tại đã biết") · notes 01 §12 · rules `.claude/rules/15-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] A concurrent-create test, written first, produces exactly one success and one clean conflict.
- [ ] A bulk change of the maximum size completes within the limits and reports results per chunk.
- [ ] Existing schedule tests are unchanged and green.
- [ ] No endpoint or permission changes: the existing endpoint policies and service-level checks of the schedule area still hold (their security tests pass unchanged).
- [ ] No visible UI change; if the per-chunk result alters an existing message, that message is checked per rule 25 (four viewports, dark mode).
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
