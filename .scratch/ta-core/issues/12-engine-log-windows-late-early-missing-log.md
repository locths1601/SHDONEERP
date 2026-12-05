# T12: Engine: log windows, late/early, missing log

**What to build:** Day rows on the timecard show real and calculated late/early minutes; logs outside the shift's log window are ignored; a day with only one log follows the configured policy and is flagged.

**Blocked by:** T11 — Engine walking skeleton: recalculate one employee end to end

**Lane:** engine-sql   **Package:** TA-3

**Status:** ready-for-agent

**Read first:** spec §4.1 (P4, ShiftAllowTimeRule, Late/Early) · notes 10 (phase 4, Late / Early — final, formula sheet); notes 11 §3 (P2 allowance, P4, P6), §7 (A3, A7, A11, A12); notes 12 cases G2, G4, §5 (M1–M6), O1–O3, LE1, LE2, Z1; notes 02 §B · wiki: `docs/wiki/ta-business-decisions.md` (A7), `docs/wiki/migration-ledger.md` · notes = exploration notes folder (location in the README, Sources)

- [x] **G2**: 08:15 / 17:30 with a 10-minute allowance → RealLate 15, CalcLate 5.
- [x] **G4** (= M1) and **M2–M5**: a day with exactly one of check-in / check-out is flagged as missing in or missing out; the card comes from the "card if missing log" setting (capped by the shift card), the minutes stay absent.
- [x] Owner decision A7 — **M6**: with no log at all the setting does not apply; the day is absent with zero credit.
- [x] Log window before/after in and out and the duplicate window come from the shift's log rule, or from the day override's rule; there is a test at each boundary, and **O1, O2, O3** pass.
- [ ] **LE1, LE2**: with the end-points flag on, the allowance is deducted once per day; with it off, once per period — default applied and marked `TBD – default applied` in the spec status section (engine design A3). — *LE1 and LE2 pass; box left open only because `IMPLEMENTER.md` forbids editing the spec status section (sentence for the coordinator is in the Result).*
- [x] **Z1**: an out-of-zone log marks the day as needing explanation.
- [x] Debug mode returns the log-pair and period-calculation result sets (shown to HR by the debug tab of T16's drawer).
- [x] No new endpoint. Permission stays enforced at both levels already in place — the recalculation endpoint policy and service check from T11, plus the engine's own fail-closed scope (G19 and the missing-user test still pass).
- [x] Only this ticket's phase procedures are re-issued, in a new migration whose number comes from the coordinator (migration ledger); the orchestrator-plus-phase structure from T11 is kept.
- [x] All goldens owned by earlier engine tickets still pass. A golden whose expected value looks wrong is reported to the coordinator, never edited to fit: the values were derived by hand and had not been run.
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **Migration** `database/migrations/20261205_0119_TaEngineLogLateEarlyMissingLog.sql` re-issues five phase procedures only (orchestrator and temp tables of 0108 untouched): `Allowance` (rule allowance into `#Allow`; T27 re-issues it to add approved late/early requests), `Logs` (duplicate window, `HasOutOfZoneLog`), `LateEarly` (`#PeriodCalc.LateMinutes/EarlyMinutes`, day Real/Calculated, `#DayCalc.GraceMinutes`), `CardCount` (missing-log card, rule decimals + rounding formula for the working card), `Finalize` (`NeedsExplanation` after `MissingIn/MissingOut`).
- **T13 starts from the 0119 bodies** of `CardCount`, `Logs` and `Finalize`, not from 0108. `CardCount` already applies `CardCountDecimals` / `CardCountRoundingFormula` (step C1 of notes 11); still T13: modes HalfStep / Threshold / PresenceFixed, half-step rounding, the non-Ratio absent card.
- **Tests**: `backend/ShdOneErp.Tests/Integration/TaEngine/TaEngineLogLateEarlyGoldenTests.cs` — goldens G2, G4, M2–M6, O1–O3, LE1, LE2, Z1 (removed from `TaGoldenCatalogue.Pending`) plus boundary tests (each end of both log windows via an override's log rule, duplicate window, allowance limit, early, no rule, missing-log cap, zone flag, debug sets 1–2). `TaGoldenFixture.LogRuleAsync` gained `rejectDuplicateWithin`.
- **TBD – default applied (A3)**, sentence for the spec status section: "Trễ / sớm: `BasedOnShiftEndPoints = 1` trừ ngưỡng miễn một lần mỗi ngày, `= 0` trừ theo từng period (thiết kế engine A3) — TBD – default applied."
- **TBD – default applied (duplicate window in the engine)**: notes 11 call `RejectDuplicateWithinMinutes` an ingest rule; the ticket asks the engine to honour it. Applied: a log no more than N minutes after check-in is the same punch and cannot be the check-out (`0` = legacy "out after in"); no rule = table default 1. The earliest in / latest out are otherwise unchanged.
- **Missing-log card**: applies only for `CardCountIfMissingLog > 0` with exactly one side logged (A7); card = `min(setting, shift card − leave/mission cards)`, absent card = the rest; minutes stay absent; no rounding of the setting beyond the rule's decimals.
- **Deviations**: (1) card decimals/formula implemented here although the 0108 header gives them to T13 — golden O2 (0.97) cannot pass without them. (2) `Recalculating_NeverTouchesManualOverrides` (T11, not a golden) expected 0.5 for logs 08:00 / 12:00 under the late/early stub; now 0.52 = scenario Sc of notes 12. (3) Approved late/early requests are not read (T27, golden G3 stays pending).
- **No golden value looked wrong.** All T11 goldens still pass unchanged.
- **Unverified**: performance (nothing measured); `ApplyOnHoliday` is carried in `#Allow` but unused (A17); late/early next to leave / mission segments (no data reaches them before T20 / T23).
- Migration number **0120 is unused and returned**.
