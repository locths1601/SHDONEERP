# T33: Nightly calculation job

**What to build:** Every night at 02:00 local time the last three days up to yesterday are recalculated for every legal entity with an unlocked period, so HR finds the timecard current in the morning.

**Blocked by:** T17 — Background recalculation and run tracking; T30 — Periods: list, create, transitions, reopen

**Lane:** timecard   **Package:** TA-5

**Status:** done — 0598e4b

**Read first:** spec §5.2 · notes 01 §5 (jobs, timers); notes 02 §E (S15); notes 11 §5 (items 6, 9), §7 (A19); notes 12 §9 (application tests for E1/E2); notes 04 (Q-PERIOD-1) · wiki: `docs/wiki/ta-business-decisions.md` (A19) · notes = exploration notes folder (location in the README, Sources)

- [x] Runs are recorded with trigger Nightly, in batches of 200 employees, executed as the service user from T17.
- [x] Running twice in one night creates no second run for the same legal entity and day (test).
- [x] Day rows of employees who are no longer effective are soft-deleted.
- [x] The job can be disabled by configuration and has a manual "run now" for tests.
- [x] Days that belong to no period are treated as unlocked and are calculated — default applied and marked `TBD – default applied` in the spec status section (Q-PERIOD-1).
- [x] If "run now" is reachable over HTTP it needs the timecard manage permission at the endpoint policy AND in the service; otherwise the job adds no endpoint, and the run passes the same service-level and engine checks as a manual run.
- [x] Tests written first: date window, idempotency per night, soft delete, disabled job.
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **Job:** `ITaNightlyCalcJob.RunAsync(today)` (`Modules/Ta/Interfaces/ITaTimecardNightlyServices.cs`, impl `Modules/Ta/Services/TaNightlyCalcJob.cs`) = "chạy ngay": for every legal entity that is not deleted, not `Inactive` and has an employee, queues `Nightly` system runs through T17's `ITaCalcRunQueue` for D-3 … D-1, split into the contiguous ranges outside `Locked` periods. No requester → `TaCalcRunProcessor` runs them as `svc-ta-calc` in batches of 200 with the manual-run permission checks + engine; soft delete of non-effective days is the existing `TaTimecardBatchWriter` path (proved end to end here).
- **Idempotency:** run id = SHA-256("ta-nightly" | LE | night | range start) passed as `runId` (T20 mechanism) — a second call the same night (or a second instance) returns the same ids and queues nothing.
- **Timer:** `Infrastructure/Services/Ta/TaNightlyCalcHostedService.cs`, flags `Ta:NightlyCalc:Enabled` (default true; false = not registered, `ITaNightlyCalcJob` still resolvable), `RunAtLocalTime` (02:00), `CheckIntervalSeconds` (60). Due logic `TaNightlyCalcJob.DueNight` (Vietnam time, S15); a restart after 02:00 catches up the same night. No HTTP endpoint (guard test `RunNow_IsNotReachableOverHttp`).
- **Tests:** `Application/TaNightlyCalcJobTests.cs` (window, idempotency, next night, LE selection, open / no / locked periods, lock set later the same night, 02:00 schedule, config switch); `Integration/TaEngine/TaNightlyCalcSqlIntegrationTests.cs` (real engine + worker: unlocked days calculated as service user, leaver's day soft-deleted, locked day untouched, one run per night).
- **TBD – default applied** (for the spec status section): Q-PERIOD-1 — days in no period are treated as unlocked and calculated by the nightly job. Also: legal entities without employees or with status `Inactive` get no nightly run; a missed 02:00 (server down) is caught up when the server starts the same day; the job skips locked days itself (T31 may also enforce it in the writer).
- **Deviations:** none from the ticket. Tests went red → green per slice (window/run shape, idempotency, LE selection + locks, schedule + switch); the SQL test was written after the job and passed first time because soft delete already existed in T17's writer.
- **Unverified:** the hosted loop itself in a running API (its decision function and registration are tested). Migrations **0165 and 0166 unused — returned**.
