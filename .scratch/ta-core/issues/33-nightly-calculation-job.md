# T33: Nightly calculation job

**What to build:** Every night at 02:00 local time the last three days up to yesterday are recalculated for every legal entity with an unlocked period, so HR finds the timecard current in the morning.

**Blocked by:** T17 — Background recalculation and run tracking; T30 — Periods: list, create, transitions, reopen

**Lane:** timecard   **Package:** TA-5

**Status:** ready-for-agent

**Read first:** spec §5.2 · notes 01 §5 (jobs, timers); notes 02 §E (S15); notes 11 §5 (items 6, 9), §7 (A19); notes 12 §9 (application tests for E1/E2); notes 04 (Q-PERIOD-1) · wiki: `docs/wiki/ta-business-decisions.md` (A19) · notes = exploration notes folder (location in the README, Sources)

- [ ] Runs are recorded with trigger Nightly, in batches of 200 employees, executed as the service user from T17.
- [ ] Running twice in one night creates no second run for the same legal entity and day (test).
- [ ] Day rows of employees who are no longer effective are soft-deleted.
- [ ] The job can be disabled by configuration and has a manual "run now" for tests.
- [ ] Days that belong to no period are treated as unlocked and are calculated — default applied and marked `TBD – default applied` in the spec status section (Q-PERIOD-1).
- [ ] If "run now" is reachable over HTTP it needs the timecard manage permission at the endpoint policy AND in the service; otherwise the job adds no endpoint, and the run passes the same service-level and engine checks as a manual run.
- [ ] Tests written first: date window, idempotency per night, soft delete, disabled job.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
