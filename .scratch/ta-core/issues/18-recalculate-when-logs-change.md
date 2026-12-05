# T18: Recalculate when logs change

**What to build:** Adding, importing, pushing or voiding logs refreshes the affected employee-days on the timecard by itself.

**Blocked by:** T17 — Background recalculation and run tracking; T05 — Log list, manual add, void

**Lane:** timecard   **Package:** TA-3

**Status:** ready-for-agent

**Read first:** spec §5.2 · notes 01 §4 (domain events / outbox); notes 11 §5 (item 9), §7 (A19, A26) · notes = exploration notes folder (location in the README, Sources)

- [ ] The log-changed event is handled through the outbox; the handler queues a run with trigger LogChanged for exactly the affected employee and dates, including the previous day because a shift may span midnight.
- [ ] Reprocessing the same outbox message creates no second run (test).
- [ ] An import of N rows results in grouped runs, not N runs (test).
- [ ] The handler works without a signed-in user: the run executes as the service user from T17.
- [ ] No new endpoint. Permission holds at both levels: the events come only from endpoints already guarded in the logs lane, and the run goes through the same service-level and engine checks as a manual run.
- [ ] Tests written first for the handler (affected dates, idempotency, grouping).
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
