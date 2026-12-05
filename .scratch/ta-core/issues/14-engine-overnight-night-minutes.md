# T14: Engine: overnight shift and night minutes

**What to build:** Night shifts appear on the timecard under their start date, and night minutes are computed from the legal entity's night window.

**Blocked by:** T12 — Engine: log windows, late/early, missing log

**Lane:** engine-sql   **Package:** TA-3

**Status:** done — (commit pending)

**Read first:** spec §4.1 (Night, D7) · notes 10 (Night); notes 11 §3 (P2 day bounds, P4), §7 (A26); notes 12 cases G14, N2; notes 02 §B, §E (S2) · wiki: `docs/wiki/migration-ledger.md` · notes = exploration notes folder (location in the README, Sources)

- [x] **G14**: shift 22:00–06:00 → one row on the start date, Night 480.
- [x] **N2**: leaving 30 minutes early on the overnight shift gives the expected early minutes and night minutes.
- [x] Logs after midnight pair with the previous day's shift, not the next day's (test).
- [x] The night window is read per legal entity; 22:00–06:00 is used when no setting exists (test).
- [x] Day shifts keep Night 0.
- [x] No new endpoint. Permission stays enforced at both levels already in place — the recalculation endpoint policy and service check from T11, plus the engine's own fail-closed scope (G19 and the missing-user test still pass).
- [x] Only this ticket's phase procedures are re-issued, in a new migration whose number comes from the coordinator (migration ledger); the orchestrator-plus-phase structure from T11 is kept.
- [x] All goldens owned by earlier engine tickets still pass. A golden whose expected value looks wrong is reported to the coordinator, never edited to fit: the values were derived by hand and had not been run.
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **Migration** `database/migrations/20261205_0131_TaEngineNightMinutes.sql` re-issues ONE phase procedure, `sp_Ta_Timecard_Calc_Night` (0108 stub); orchestrator, temp tables and every other phase untouched. It writes the legal entity's night window into `#Day.NightStartMin/NightEndMin` (`Ta_LegalEntitySettings`, no row → 1320/360) and `#Seg.NightMinutes` = overlap of each `Working` segment with the three windows anchored at WorkDate −1 / 0 / +1 (F16). `PeriodCalc` (0108) already sums `NightMinutes` (all periods) and `NightNonOtMinutes` (`OtIndex = 0`). **Later tickets start from the 0131 body of `Night`.**
- **Overnight needed no other phase**: period offsets from 00:00 of the work date already put the row on the start date and anchor the log windows on the real shift ends; the tests prove it on the existing 0108 / 0119 / 0127 bodies.
- **Tests**: `backend/ShdOneErp.Tests/Integration/TaEngine/TaEngineNightGoldenTests.cs` — G14, N2 (removed from `TaGoldenCatalogue.Pending`) plus: two night shifts in a row (after-midnight logs pair with the previous day), night shift then day off, window from the setting (23:00–05:00, 00:00–05:00), default 22:00–06:00 without a setting row, day shift Night 0 (G1), day shift vs a 17:00–06:00 window (30), 04:00–12:00 shift (D−1 anchor, 120), exempt employee on the night shift.
- **TBD – default applied**: an attendance-exempt day's synthetic presence (A15) earns night minutes like real presence (exempt night shift → Night 480).
- **For T25**: `#OtInt.NightRawMinutes` (night split of OT on holidays / off days) is not filled here; `Night` only fills `#Seg`.
- **Deviations**: none. The 0108 header still lists Night as "T14" (that file is immutable).
- **No golden value looked wrong.** All T11 / T12 / T13 goldens pass unchanged. Migration **0132 is unused and returned**.
- **Unverified**: performance (nothing measured; the night update is one pass over `#Seg` with a 3-row apply); night next to leave / mission / approved-OT segments (no data reaches them before T20 / T23 / T25).
