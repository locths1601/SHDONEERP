# T23: Engine: mission overlay

**What to build:** Approved missions count on the timecard as mission minutes and cards on required, non-OT working periods.

**Blocked by:** T22 — Mission request; T20 — Engine: leave phase + recalculation on decision

**Lane:** engine-sql   **Package:** TA-4

**Status:** ready-for-agent

**Read first:** spec §4.1 (P3 Mission), §2.1 (D12), §10 (G7) · `docs/hrm/ATTENDANCE_CORE_INHERITANCE_SURVEY.md` §3 ("Phát hiện thêm") · notes 10 (29.6 Mission overlay); notes 11 §3 (P3, P5), §6 (X14), §7 (A2); notes 12 cases G7, G7b, G12, G13, L6, MW1 · wiki: `docs/wiki/ta-business-decisions.md` (A2 / G7 default), `docs/wiki/migration-ledger.md` · notes = exploration notes folder (location in the README, Sources)

- [ ] **G7** per the default recorded on 2026-12-05 (A2): mission 14:00–17:30 + logs 08:00 / 12:00 → Mission 210, Working 240, and the uncovered 30 minutes count as absent and early (RealEarly 30, CalcEarly 20). This replaces the "Late/Early 0" printed in spec §10.
- [ ] **G7b**: the same day with the mission starting at the end of the break → Mission 240, Late/Early 0.
- [ ] A gap between the last log and the start of a mission is absent/early by the algorithm — default applied and marked `TBD – default applied` in the spec status section (A2).
- [ ] **G12**: a Saturday day off with a mission and no shift change → Mission 0.
- [ ] **G13**: the same day with a required "weekend mission" shift assigned → Mission = the full shift.
- [ ] **L6, MW1**: priority Leave > Mission > Working holds where they overlap.
- [ ] A mission decision triggers recalculation of its days the same way as leave (T20), idempotently.
- [ ] No new endpoint. Permission stays enforced at both levels already in place — the recalculation endpoint policy and service check from T11, plus the engine's own fail-closed scope (G19 and the missing-user test still pass).
- [ ] Only this ticket's phase procedures are re-issued, in a new migration whose number comes from the coordinator (migration ledger); the orchestrator-plus-phase structure from T11 is kept.
- [ ] All goldens owned by earlier engine tickets still pass. A golden whose expected value looks wrong is reported to the coordinator, never edited to fit: the values were derived by hand and had not been run.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
