# T31: Period lock enforcement across the module

**What to build:** Once a period is locked, nothing inside it changes: every write in the module that touches a locked date is refused with the same business error, and automatic runs skip it quietly.

**Blocked by:** T30 — Periods: list, create, transitions, reopen; T06 — Log import (Excel/CSV preview + commit); T17 — Background recalculation and run tracking; T19 — Approval kernel + leave request; T32 — Manual overrides (minimum set; in practice every write ticket merged by then — run it alone, with all lanes free)

**Lane:** periods (alone)   **Package:** TA-5

**Status:** ready-for-agent

**Read first:** spec §5.1 (Locked), §9.2 (hard delete / lock deferral), §9.3 (known issues), §10 (G16) · notes 02 §D; notes 11 §5 (item 3); notes 12 case G16; notes 03 §0 (this ticket edits guards in every lane) · rules `.claude/rules/40-…`, `50-do-and-dont.mdc` · notes = exploration notes folder (location in the README, Sources)

- [x] **G16**: approving a request with a date in a locked period is rejected with `TA_PERIOD_LOCKED`.
- [x] The same code is returned for: manual recalculation entirely inside locked periods, manual override, log add / void / import / push, explanation approval, and schedule assignment or daily-override edits that affect locked dates.
- [x] One security test per write endpoint of the module, table-driven, proves the block; the table lists every write endpoint merged at the time, and the report names any write ticket not yet merged (it must add the check and its table row itself).
- [x] Nightly and event-driven runs skip locked periods without failing and are marked as skipped.
- [x] The lock is checked in the service layer through T30's single check and re-checked inside the write transaction; endpoint permission policies are unchanged, so both the permission and the lock hold at endpoint and service level.
- [ ] No UI beyond a readable message for the lock error at the places that can raise it; those messages are checked at 1280×540 and 375×812 and in dark mode. — needs UI verifier
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- One check: `TaPeriodLock` + `ITaPeriodLockGuard.ListLockedAsync` (`Services/TaPeriodLockGuard.cs`) — `Error`, `RowMessage`, `Covering`, `CoversEveryDay`, `RefuseIfLockedAsync`, `ChangedRanges`. Every TA write service takes an optional `ITaPeriodLockGuard` (DI supplies it; null = default on the same DbContext). New write endpoints: add the check and a row in `Tests/Application/TaPeriodLockEnforcementTests.cs` (the reflection guard fails otherwise).
- Refused with `TA_PERIOD_LOCKED` (HTTP 400, as T32): log add/void/web check-in, log import commit when nothing is left (rows get result `PeriodLocked`; device push skips such rows, batch still succeeds), schedule assignment create/update (changed days only)/delete, daily override bulk/update/delete/import, requests in `TaApprovalKernel` (submit, approve incl. level, cancel of an approved request, re-check in `SaveAsync` for new drafts and status changes), Recalculate/StartRun wholly locked, overrides, comp-off `Adjust`, period sync/decide/resubmit/confirm/dispute/resolve.
- Runs: `TaCalcRunProcessor` / `TaTimecardCalculationService.RunAsync` end a run `Skipped` (ErrorJson `TA_PERIOD_LOCKED`) when every day is locked; `TaTimecardBatchWriter` drops locked days (and their comp-off postings) inside the timecard applock; `TaNightlyCalcJob.Segments` queues one run per lock segment, so locked segments show as Skipped. The `Locked` transition (`TaPeriodWriteService`) takes the same applock, so lock and timecard writes serialize.
- Table: 63 endpoint rows + 48 exemptions with reasons, matched by reflection against every `Ta*`/`MyTa*` write action; every write ticket was merged, none missing.
- UI: `isTaPeriodLocked`, lock variant of `TaMutationBanner`, `createTaErrorToast` title "Kỳ công đã khóa" + server message; logs import label `PeriodLocked`.
- TBD – default applied: a log belongs to its calendar date; requests: create/submit/approve/cancel-approved refused, reject and cancel of draft/pending allowed; a Global assignment checks every legal entity's locked periods; one locked day refuses the whole bulk/import; comp-off adjustment dated in a locked period refused.
- Deviations: guards edited in every lane (ticket scope); T33 nightly tests now expect a Skipped run per locked segment; T30 guard test equality includes `LegalEntityId`. No migration (0173, 0174 unused).
- Unverified: viewport/dark-mode check of the lock banner/toast (needs UI verifier). Strict in-transaction re-check exists for timecard writes (applock); other lanes re-check right before saving — a log saved into a just-locked day cannot change the locked timecard, since runs skip locked days.
