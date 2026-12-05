# T18: Recalculate when logs change

**What to build:** Adding, importing, pushing or voiding logs refreshes the affected employee-days on the timecard by itself.

**Blocked by:** T17 — Background recalculation and run tracking; T05 — Log list, manual add, void

**Lane:** timecard   **Package:** TA-3

**Status:** done — 3004b44

**Read first:** spec §5.2 · notes 01 §4 (domain events / outbox); notes 11 §5 (item 9), §7 (A19, A26) · notes = exploration notes folder (location in the README, Sources)

- [x] The log-changed event is handled through the outbox; the handler queues a run with trigger LogChanged for exactly the affected employee and dates, including the previous day because a shift may span midnight.
- [x] Reprocessing the same outbox message creates no second run (test).
- [x] An import of N rows results in grouped runs, not N runs (test).
- [x] The handler works without a signed-in user: the run executes as the service user from T17.
- [x] No new endpoint. Permission holds at both levels: the events come only from endpoints already guarded in the logs lane, and the run goes through the same service-level and engine checks as a manual run.
- [x] Tests written first for the handler (affected dates, idempotency, grouping).
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **Flow:** `TaAttendanceLogChangedEvent` → outbox → `TaLogChangeRecalcService.HandleAsync` (`Modules/Ta/Services/TaLogChangeRecalcService.cs`, `IEventHandler<>` registered in `TaTimecardRegistration`) records one `TaCalcLogChange` row (table `Ta_CalcLogChanges`, PK = EventId, employee, log date − 1 … log date). Each tick `TaCalcRunHostedService` calls `ITaLogChangeRecalc.QueuePendingRunsAsync`, which groups pending rows per legal entity into `LogChanged` runs (≤ 62 days, ≤ 2000 listed employees; ≤ 20,000 rows per tick) and sets `RunId`, all in one save. Runs have no requester → `TaCalcRunProcessor` runs them as `svc-ta-calc` with the manual-run permission checks; the engine re-checks view.
- **Idempotency:** EventId primary key (re-delivery finds the row, does nothing; a concurrent duplicate insert is swallowed). `RowVersion` on the row: two workers grouping at once → one save fails with a concurrency error and is dropped (SQL test).
- **For any new log writer (T07 web check-in, T08 device push, explanations):** create/void the log through a `TaAttendanceLog` factory/method that calls `RaiseChanged(...)` (as `CreateManual` / `CreateImported` / `Void` do) and save it with EF `SaveChangesAsync` on `IShdOneErpDbContext`, so `AuditSaveChangesInterceptor` writes the outbox row in the same transaction. No call into the timecard area. Raw SQL / `ExecuteUpdate` / bulk copy bypass the interceptor and will NOT trigger a recalculation.
- **Web check-in (T07, merged later):** already raises the event — `TaAttendanceLog.CreateWeb` (`Domain/Entities/Ta/TaAttendanceLog.cs`, written by T07) calls `RaiseChanged(Added)` and `TaLogsCheckInService` saves through EF; T07's `CheckIn_RaisesTheSameLogChangedEventAsAManualLog` covers the outbox row, and the end-to-end theory in `TaLogChangeRecalcTests` now runs Manual / Import / Web through outbox → handler → run.
- **No logs-lane file edited** (none needed, T07 included). DB: migration 0145 (table + filtered pending index); 0146 unused, returned.
- **Defaults chosen (not in the notes):** a grouped run covers the union rectangle (all employees of the group × min…max date), so it may recompute a few extra employee-days; a malformed event (empty employee / legal entity) is logged and skipped instead of failing the message five times; recorded rows are kept (no pruning yet — one row per log change, like the log table).
- **Deviations:** the handler records; the run itself is queued by the worker tick (≤ `Ta:CalcRunWorker:IntervalSeconds`, default 5 s, later) — needed to group an import. Tests were written before the code but as one batch, then all went green on the first build, so each slice was not seen red individually.
- **Unverified:** a real import through the running API with the outbox dispatcher and worker both live (covered by an in-memory end-to-end test: EF save → interceptor → `OutboxProcessor` → handler, reprocessed). Locked periods are the engine/periods lane's concern.
