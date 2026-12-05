# T17: Background recalculation and run tracking

**What to build:** HR recalculates by employee list, org unit or legal entity over a date range without waiting, and a run list shows queued / running / done / failed with counts and errors. Runs that no person started (events, nightly) have an identity to run under.

**Blocked by:** T11 — Engine walking skeleton: recalculate one employee end to end

**Lane:** timecard   **Package:** TA-3

**Status:** done — eb320ca

**Read first:** spec §4.2, §5.2 · notes 01 §5 (background jobs); notes 02 §B (calc runs); notes 11 §5 (items 1–3, 10), §6 (X4, X22), §7 (A19) · wiki: `docs/wiki/ta-business-decisions.md` (A19), `docs/wiki/working-agreement.md` (Database) · rules `.claude/rules/25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] The request returns immediately with a run id; a background worker processes runs in batches of 200 employees; a run is never picked up twice.
- [x] Failure of one batch marks the run failed with the error and leaves earlier batches saved.
- [x] The worker can be disabled by configuration and is safe with two instances (test).
- [ ] A dedicated service user holding the timecard permission exists for system-triggered runs, and the engine stays fail-closed for a missing user (test) — default applied and marked `TBD – default applied` in the spec status section (engine design A19). *Not ticked only because the spec status section is the coordinator's — sentence in Result.*
- [x] Starting a run and reading the run list need the timecard manage permission, enforced by the endpoint policy AND a service-level check per legal entity; security tests for both.
- [ ] Measured on a database carrying the dev sample data (a lane database, not the owner's dev database unless the coordinator says so): 500 employees × 31 days; the result is recorded in the spec (target under 60 s). *Measured (see Result); not ticked only because the spec is the coordinator's.*
- [ ] Tests written first: single pick-up, batch failure, disabled worker. *Single pick-up and batch failure: yes; the disabled-worker test came after the flag — see Result.*
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. *needs UI verifier*
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **Backend** (area Timecard): `ITaCalcRunService` (HR: `StartAsync` → Queued run, `GetRunsAsync`), `ITaCalcRunQueue.EnqueueSystemRunAsync(trigger, le, employeeIds | null, from, to)` — **the entry point for T18 / T20 / T33** (no requester, runs as the service user) — both on `TaCalcRunService`; worker `TaCalcRunProcessor` + `Infrastructure/Services/Ta/TaCalcRunHostedService` (flags `Ta:CalcRunWorker:Enabled|IntervalSeconds|StaleRunMinutes`); claim `IShdOneErpDbContext.ClaimNextTaCalcRunAsync` (UPDLOCK + READPAST); shared write path `TaTimecardBatchWriter` (one engine call + one save per 200 employees, transaction + applock `LockTaTimecardLegalEntityAsync` per legal entity — the T11 sync path uses it too). API `POST|GET api/v1/ta/timecards/runs`.
- **DB**: 0135 = `IX_Ta_CalcRuns_Open`, `sp_Ta_CalcRun_GetPaged` (rows filtered by `ta.timecard.manage`), `sp_Ta_CalcRun_ScopeEmployees_GetList` (engine's empty-list rule + employees with saved days, org-unit subtree, fail-closed on view). 0136 = user `svc-ta-calc` (empty password hash → password login refused, `.invalid` e-mail, no employee / SSO link), global group `TA_SYSTEM_CALC` with only view + manage; resolved by username in `TaTimecardServiceUser`. ErrorJson is now `{code, message, batch, batches, detail}` (sync path too).
- **Frontend**: screen `ta/timecards/runs` (`TaCalcRunsPage`, `CalcRunsView`, `StartCalcRunDrawer`, `utils/calcRuns.ts`), polls every 3 s while a run is queued/running; link "Lần tính công" on the timecard page for manage users.
- **Measured** (lane DB with `seed-ta-sample-data.sql` loaded, golden F0 schedule, 500 employees × 31 days, 2 logs/day, one LE-wide run through the real processor + engine, inside one test transaction): first run 22.0 s (15,500 rows inserted), re-run with no change 4.7 s — target < 60 s met. Harness was a temporary test, not committed.
- **TBD – default applied (for the spec status section)**: A19 — system-triggered runs execute as service user `svc-ta-calc` (migration 0136); the engine stays fail-closed on NULL. Also: performance result above.
- **Defaults I chose**: manual queued runs execute as the requester and re-check manage + view when processed (lost permission → Failed `FORBIDDEN`); org-unit / LE scope is resolved at processing time; listed employees ≤ 2000 and must belong to the LE; a run Running > 60 min is marked Failed `TA_CALC_RUN_INTERRUPTED`; a scope with no employees ends Succeeded with 0.
- **Deviations**: 409 state does not apply (no concurrency-token edits on this screen). Test order: processor tests (pick-up, batches, failure) preceded the processor; the disabled-worker and service tests were written right after their code. Commit trailer names the model that wrote it (Opus 5.5), not the one in IMPLEMENTER.md.
- **Unverified**: UI in a browser (needs UI verifier); real two-process run (the two-instance test uses two connections in one process); an admin can still set a password via account administration (re-running 0136 clears it; not guarded in the identity lane). Migrations 0135 and 0136 both used.

