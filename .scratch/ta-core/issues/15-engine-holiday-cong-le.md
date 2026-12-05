# T15: Engine: holiday and "công lễ"

**What to build:** Holidays come from the business calendar. A holiday whose scheduled shift defines hours or cards earns the shift's work credit as holiday cards, counted into the standard total; a holiday on a scheduled day off earns none. An employee who works on such a holiday keeps the full công lễ.

**Blocked by:** T13 — Engine: card-count modes, rounding, exemption

**Lane:** engine-sql   **Package:** TA-3

**Status:** ready-for-agent

**Read first:** spec §9.2 (Công lễ), §2.1 (D2) · notes 11 §6 (X3, X10), §7 (A5, A17, A24); notes 12 cases G10, H1, H2, H3, H5; notes 02 §E (S1); notes 01 §12 (UI holiday-card rule); notes 04 (Q-HOL-1, Q-HOL-2, Q-HOL-3) · wiki: `docs/wiki/ta-business-decisions.md` (Công lễ, Q-HOL-1 / A5), `docs/wiki/migration-ledger.md` · notes = exploration notes folder (location in the README, Sources)

- [ ] **G10 (day part)** and **H5**: a calendar holiday gets day type Holiday; a compensatory working day does not, and the calendar flag alone does not schedule work.
- [ ] **H1**: a holiday with a shift and no logs → holiday cards = the shift's card count, no absent, no late/early.
- [ ] **H2**: a holiday falling on a day off → 0 holiday cards.
- [ ] Owner decision Q-HOL-1 / A5 — **H3** and the card part of **G10**: working on a holiday that has a shift keeps the full công lễ; the time worked adds no normal work credit and no OT without an approved request (the holiday-rate OT itself is T25).
- [ ] The day-result schema gains a holiday-card field through a new migration; the drift guard passes.
- [ ] Holiday cards have their own field and are also included in the recognised total — default applied and marked `TBD – default applied` in the spec status section (Q-HOL-3).
- [ ] The rule flag "apply on holiday" is ignored in v1: a holiday has no late/early — default applied and marked `TBD – default applied` in the spec status section (engine design A17).
- [ ] Q-HOL-2 (who is eligible) has no owner answer and affects pay: the note-04 default is applied for employment dates (probation included), marked `TBD – default applied` in the spec status section, and named as pay-affecting in the report. The leave part of that question belongs to H4 (T20 / T25).
- [ ] For the same employee and month, the engine's holiday cards equal the totals already shown by the roster and the employee-schedule screens (cross-check test on shared fixtures).
- [ ] Holiday cards are available to readers of day results; the timecard grid total shows them separately (whichever of T15 and T16 merges second adds the column, its test and its rule-25 check, with the timecard lane free).
- [ ] No new endpoint. Permission stays enforced at both levels already in place — the recalculation endpoint policy and service check from T11, plus the engine's own fail-closed scope (G19 and the missing-user test still pass).
- [ ] Only this ticket's phase procedures are re-issued, in a new migration whose number comes from the coordinator (migration ledger); the orchestrator-plus-phase structure from T11 is kept.
- [ ] All goldens owned by earlier engine tickets still pass. A golden whose expected value looks wrong is reported to the coordinator, never edited to fit: the values were derived by hand and had not been run.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
