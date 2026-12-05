# T05: Log list, manual add, void

**What to build:** HR browses attendance logs (filters: legal entity, employee, date range, source, status, out-of-zone), adds a log by hand and voids a log with a reason.

**Blocked by:** T04 — Attendance profiles

**Lane:** logs   **Package:** TA-2

**Status:** done — f3c53a9

**Read first:** notes 02 §A (attendance logs), §E (S5); notes 01 §10; notes 04 (Q-LOGSRC, Q-PERM-2) · spec §3.3 · wiki: `docs/wiki/migration-ledger.md` · rules `.claude/rules/10-…`, `15-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] Logs are never edited or deleted. Voiding requires a reason and its own permission and is audited; voided rows stay visible with their status.
- [x] A manual log stores local time truncated to the minute with a distinguishable source; an exact duplicate (same employee, same minute, active) is rejected.
- [ ] A manual source value is added by a new migration and shown as "HR nhập tay" — default applied and marked `TBD – default applied` in the spec status section (Q-LOGSRC). — done in migration 0117, code and UI, marked in Result below; the spec status section is not edited by implementers (IMPLEMENTER §2): needs coordinator.
- [ ] TA HR roles also receive the HR employee view permission so the employee picker works; no new lookup endpoint — default applied and marked `TBD – default applied` in the spec status section (Q-PERM-2). — done in migration 0117 for groups holding `ta.log.view` / `ta.log.create`, marked in Result below; spec status section: needs coordinator.
- [x] The list is a paged procedure with whitelist sorting and a total count; a user without scope on the legal entity gets no rows.
- [x] View, create and void permissions are each enforced by the endpoint policy AND by a service-level check per legal entity; security tests: no create permission → 403 on add, no delete permission → 403 on void. (View: per legal entity inside the procedure, as in T04.)
- [x] Every add and void raises a "log changed" domain event carrying employee and date (consumed later by T18); a test asserts the event.
- [x] Tests written first for the write service and the list procedure.
- [x] Database changes arrive in new idempotent migrations whose numbers are handed out by the coordinator (migration ledger); no applied migration is edited.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. — needs UI verifier (six states exist and are unit-tested).
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **Backend:** entity `TaAttendanceLog` (all columns mapped; factory `CreateManual`, method `Void`; constants `TaLogSources`, `TaLogStatuses`), DbSet `TaAttendanceLogs`. `ITaLogsWriteService` (`AddManualAsync`, `VoidAsync`), `ITaLogsReadService.GetLogsAsync`. Endpoints on `TaLogsController`: `GET api/v1/ta/logs`, `POST api/v1/ta/logs`, `POST api/v1/ta/logs/{id}/void` (`ta.log.view` / `.create` / `.delete`). T06–T08 add their own factory on the entity (Import / Web / Device) and reuse the duplicate rule of `TaLogsWriteService`.
- **Event (for T18):** `ShdOneErp.Domain.Events.TaAttendanceLogChangedEvent` (`EmployeeId`, `LegalEntityId`, `LogDate`, `LogTime`, `LogId`, `Change` = `Added` | `Voided`, `ActorUserId`), raised by the entity, written to the outbox in the same save. One event per log: grouping an import is T18's job.
- **SQL:** 0117 adds source `Manual` to `CK_Ta_AttendanceLogs_Source` and grants `hrm.employee.view`; 0118 `sp_Ta_Log_GetPaged` (scope `ta.log.view` on the log's legal entity, filters, whitelist sort, `@TotalCount`). Both numbers used, none returned.
- **Frontend:** second tab `logs` on `/ta/logs?tab=logs` (`LogsTab`, `AddLogDrawer`, `LogBadges`, `utils/logTime.ts`); hooks `useTaAttendanceLogs`, `useAddTaLog`, `useVoidTaLog`. `logTime` is a local wall-clock string and is never passed through `Date`.
- **Defaults (`TBD – default applied`):** Q-LOGSRC — source `Manual`, shown "HR nhập tay". Q-PERM-2 — one-time grant to groups that hold `ta.log.view` or `ta.log.create` when 0117 runs; a group created later must be given `hrm.employee.view` by the administrator (the add drawer says so when the lookup fails). Chosen here, not in the notes: a manual log dated after today (Vietnam time) is rejected (`LOG_TIME_IN_FUTURE`); a log time sent with a time zone is rejected by the validator; any active log can be voided whatever its source.
- **Deviations:** the two defaults are not marked in the spec status section (boxes 3 and 4). The audit of a void is the automatic entity audit row (`Update`, old/new status, reason, actor), not a separate audit action. `DUPLICATE_LOG` is mapped to 409 inside `TaLogsController` because the shared `FromResult` does not know the code.
- **Unverified:** browser check (viewports, dark mode). Two concurrent adds of the same minute can both pass: the table has no unique index (notes 02 §A) and none was added. The Q-PERM-2 grant was checked by hand on the lane database (probe group, run twice), not by an automated test.
