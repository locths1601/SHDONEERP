# T13: Engine: card-count modes, rounding, exemption

**What to build:** The card count on the timecard follows the shift's general rule (Ratio, HalfStep, Threshold, PresenceFixed), working minutes and cards are rounded per rule, and exempt shifts or profiles get full cards without logs.

**Blocked by:** T12 — Engine: log windows, late/early, missing log

**Lane:** engine-sql   **Package:** TA-3

**Status:** ready-for-agent

**Read first:** spec §3.1, §3.1.1, §4.1 (CardCount, Rounding) · notes 10 (29.8 CardCount, General rounding, formula sheet); notes 11 §3 (card count, general rounding), §6 (X5, X24, X25), §7 (A8, A15, A22, A25, A28); notes 12 §6 (C-RATIO, C-HSF, C-HSR, C-TH, C-PF on scenarios Sa–Se), R1–R3, X1 · wiki: `docs/wiki/migration-ledger.md` · notes = exploration notes folder (location in the README, Sources)

- [ ] Every mode on the same five inputs: **C-RATIO, C-HSF, C-HSR, C-TH, C-PF** on scenarios **Sa–Se** pass (the threshold table has two steps); every mode is capped by the shift card count.
- [ ] **R1, R2, R3**: working-minute rounding (floor / round / ceiling to N minutes) changes only the working minutes; card decimals are applied last.
- [ ] **X1**: an exempt shift or an exempt profile gives a full card with no late, early or absent.
- [ ] Mode semantics (HalfStep is Ratio with half-step rounding; Threshold reads the card-count minutes; PresenceFixed needs a valid pair on a normal period) and the exempt status — default applied and marked `TBD – default applied` in the spec status section (engine design A8, A15, A22).
- [ ] G1, G2 and G4 still pass with the default rule.
- [ ] No new endpoint. Permission stays enforced at both levels already in place — the recalculation endpoint policy and service check from T11, plus the engine's own fail-closed scope (G19 and the missing-user test still pass).
- [ ] Only this ticket's phase procedures are re-issued, in a new migration whose number comes from the coordinator (migration ledger); the orchestrator-plus-phase structure from T11 is kept.
- [ ] All goldens owned by earlier engine tickets still pass. A golden whose expected value looks wrong is reported to the coordinator, never edited to fit: the values were derived by hand and had not been run.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
