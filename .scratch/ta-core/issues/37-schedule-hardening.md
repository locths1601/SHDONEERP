# T37: Schedule hardening (overlap race, bulk chunking)

**What to build:** Two simultaneous assignment creations for the same target can no longer produce overlapping ranges, and large bulk shift changes are written in chunks, with a result per chunk.

**Blocked by:** T01 — Prefactor: backend TA composition seams; E01 — Test and lane isolation with one check command

**Lane:** schedule   **Package:** TA-5

**Status:** done — 93f4784

**Read first:** spec §9.3 ("Tồn tại đã biết") · notes 01 §12 · rules `.claude/rules/15-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] A concurrent-create test, written first, produces exactly one success and one clean conflict.
- [x] A bulk change of the maximum size completes within the limits and reports results per chunk.
- [x] Existing schedule tests are unchanged and green.
- [x] No endpoint or permission changes: the existing endpoint policies and service-level checks of the schedule area still hold (their security tests pass unchanged).
- [ ] No visible UI change; if the per-chunk result alters an existing message, that message is checked per rule 25 (four viewports, dark mode). — needs UI verifier
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **Overlap race closed:** `TaScheduleWriteService.CreateAssignmentAsync` / `UpdateAssignmentAsync` run read → overlap check → save alone per target (`AloneOnTargetAsync`: one transaction + `IShdOneErpDbContext.LockTaScheduleTargetAsync`, a transaction-owned `sp_getapplock` keyed by scope type + id, 15 s wait). The later writer reads the earlier one's rows and gets the usual `SCHEDULE_OVERLAP` (400); a lock wait timeout gives `CONCURRENCY_CONFLICT` (409). Proof: `TaScheduleConcurrencySqlIntegrationTests` (3 tests, two contexts on real SQL Server, both saves held until both have read; red before the fix).
- **Bulk chunking:** `Modules/Ta/Services/TaDailyOverrideChunkWriter` writes shift changes in chunks of at most 1,000 days, never splitting an employee, one `SaveChanges` (one transaction + its audit rows) per chunk. Used by the bulk action and by the Excel import commit. Results gain `failed` and `chunks[]` (`TaDailyOverrideWriteResult`, `TaDailyOverrideChunkResult`); maximum size = 13 chunks.
- **For later tickets:** T31 puts the period-lock check before the writer is called (both services); anything else that writes many overrides (e.g. weekend-mission shifts) should call the writer. No DB constraint was added: a trigger cannot serialise two inserts without deadlocking, so direct SQL writers bypass the guard.
- **Migration 0116: not used — returned.**
- **TBD – default applied:** a chunk that conflicts with another user's change is skipped and reported while the other chunks are saved (before: nothing was saved); the call fails with `CONCURRENCY_CONFLICT` only when no chunk was saved. Repeating the same request is safe (saved days are overwritten with the same values). The import keeps "errors in the file → nothing saved"; only write conflicts became partial.
- **Deviations:** the lock is also taken on update (same invariant). On a partial save the toast is a warning ("Còn N ngày của M nhân viên chưa lưu được…") and the bulk / import drawer stays open so the user can press Lưu again.
- **Measured (lane DB, machine shared with other agents):** 200 × 62 = 12,400 days with audit rows took 6.6–32.7 s in 13 chunks, 6.5 s as a single transaction on a quiet run; the test's limit for the whole operation is 120 s (my choice, the app defines none).
- **Unverified:** the warning toast and the drawers staying open in a browser (viewports, dark mode); a real duplicate-key conflict on SQL Server in the middle of a bulk (the unit tests simulate the failing save); an unexpected database error mid-bulk still aborts with a 500 and keeps the chunks saved so far; the bulk drawer's stay-open line has no component test.
