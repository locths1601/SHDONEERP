# T12: Engine: log windows, late/early, missing log

**What to build:** Day rows on the timecard show real and calculated late/early minutes; logs outside the shift's log window are ignored; a day with only one log follows the configured policy and is flagged.

**Blocked by:** T11 — Engine walking skeleton: recalculate one employee end to end

**Lane:** engine-sql   **Package:** TA-3

**Status:** ready-for-agent

**Read first:** spec §4.1 (P4, ShiftAllowTimeRule, Late/Early) · notes 10 (phase 4, Late / Early — final, formula sheet); notes 11 §3 (P2 allowance, P4, P6), §7 (A3, A7, A11, A12); notes 12 cases G2, G4, §5 (M1–M6), O1–O3, LE1, LE2, Z1; notes 02 §B · wiki: `docs/wiki/ta-business-decisions.md` (A7), `docs/wiki/migration-ledger.md` · notes = exploration notes folder (location in the README, Sources)

- [ ] **G2**: 08:15 / 17:30 with a 10-minute allowance → RealLate 15, CalcLate 5.
- [ ] **G4** (= M1) and **M2–M5**: a day with exactly one of check-in / check-out is flagged as missing in or missing out; the card comes from the "card if missing log" setting (capped by the shift card), the minutes stay absent.
- [ ] Owner decision A7 — **M6**: with no log at all the setting does not apply; the day is absent with zero credit.
- [ ] Log window before/after in and out and the duplicate window come from the shift's log rule, or from the day override's rule; there is a test at each boundary, and **O1, O2, O3** pass.
- [ ] **LE1, LE2**: with the end-points flag on, the allowance is deducted once per day; with it off, once per period — default applied and marked `TBD – default applied` in the spec status section (engine design A3).
- [ ] **Z1**: an out-of-zone log marks the day as needing explanation.
- [ ] Debug mode returns the log-pair and period-calculation result sets (shown to HR by the debug tab of T16's drawer).
- [ ] No new endpoint. Permission stays enforced at both levels already in place — the recalculation endpoint policy and service check from T11, plus the engine's own fail-closed scope (G19 and the missing-user test still pass).
- [ ] Only this ticket's phase procedures are re-issued, in a new migration whose number comes from the coordinator (migration ledger); the orchestrator-plus-phase structure from T11 is kept.
- [ ] All goldens owned by earlier engine tickets still pass. A golden whose expected value looks wrong is reported to the coordinator, never edited to fit: the values were derived by hand and had not been run.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
