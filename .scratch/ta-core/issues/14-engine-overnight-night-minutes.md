# T14: Engine: overnight shift and night minutes

**What to build:** Night shifts appear on the timecard under their start date, and night minutes are computed from the legal entity's night window.

**Blocked by:** T12 — Engine: log windows, late/early, missing log

**Lane:** engine-sql   **Package:** TA-3

**Status:** ready-for-agent

**Read first:** spec §4.1 (Night, D7) · notes 10 (Night); notes 11 §3 (P2 day bounds, P4), §7 (A26); notes 12 cases G14, N2; notes 02 §B, §E (S2) · wiki: `docs/wiki/migration-ledger.md` · notes = exploration notes folder (location in the README, Sources)

- [ ] **G14**: shift 22:00–06:00 → one row on the start date, Night 480.
- [ ] **N2**: leaving 30 minutes early on the overnight shift gives the expected early minutes and night minutes.
- [ ] Logs after midnight pair with the previous day's shift, not the next day's (test).
- [ ] The night window is read per legal entity; 22:00–06:00 is used when no setting exists (test).
- [ ] Day shifts keep Night 0.
- [ ] No new endpoint. Permission stays enforced at both levels already in place — the recalculation endpoint policy and service check from T11, plus the engine's own fail-closed scope (G19 and the missing-user test still pass).
- [ ] Only this ticket's phase procedures are re-issued, in a new migration whose number comes from the coordinator (migration ledger); the orchestrator-plus-phase structure from T11 is kept.
- [ ] All goldens owned by earlier engine tickets still pass. A golden whose expected value looks wrong is reported to the coordinator, never edited to fit: the values were derived by hand and had not been run.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
