# T20: Engine: leave phase + recalculation on decision

**What to build:** Approved leave shows up on the timecard as paid / unpaid / social-insurance minutes and cards, and approving or cancelling a request refreshes the affected days by itself.

**Blocked by:** T19 — Approval kernel + leave request; T12 — Engine: log windows, late/early, missing log; T17 — Background recalculation and run tracking

**Lane:** engine-sql   **Package:** TA-4

**Status:** ready-for-agent

**Read first:** spec §4.1 (P3 Leave, P5), §2.1 (D10) · notes 10 (phase 3, phase 5); notes 11 §3 (P3, P5, P6), §6 (X12, X23), §7 (A9, A10, A11, A23); notes 12 cases G5, G6, §8 (L1–L5), M7, C-PF-L, H4; notes 01 §4 (events / outbox), §0; notes 04 (Q-HOL-2) · wiki: `docs/wiki/ta-business-decisions.md`, `docs/wiki/ta-core-build.md` (log-rule finding), `docs/wiki/migration-ledger.md` · notes = exploration notes folder (location in the README, Sources)

- [ ] **G5**: paid leave in the morning + logs 13:25 / 17:30 → PaidLeave 240, Working 240, card 1.
- [ ] **G6**: full-day leave with logs present → leave counted, Working 0.
- [ ] **L1–L5** and **M7** pass: unpaid leave is neither absent nor paid; social-insurance leave has its own minutes and cards; hour leave; overlapping leave flagged with paid winning; leave on a day off ignored; one-sided log with half-day leave.
- [ ] Only approved requests are read; cancelling an approved request removes the effect after the automatic recalculation.
- [ ] The event handler queues a run with trigger RequestApproved for the request's employee and date range, executed as the service user from T17; reprocessing the same event creates no second run (test).
- [ ] Leave precedence is Paid > SocialInsurance > Unpaid, and leave on a holiday or a non-required day is ignored — default applied and marked `TBD – default applied` in the spec status section (engine design A23).
- [ ] Day, half-day and multi-day intervals are recomputed from the resolved shift; hour intervals are used as stored — default applied and marked `TBD – default applied` in the spec status section (engine design A10).
- [ ] G5 passes with the wide log rule of the golden fixture. The seeded standard log rule is too narrow for half-day leave (engine design A11); widening it is an owner/configuration decision — it is reported, not changed here.
- [ ] Cross-phase cases **C-PF-L** (needs T13) and **H4** (needs T15) are added here when those tickets are already merged; otherwise they stay owned by T25. For H4 with unpaid or social-insurance leave covering the whole holiday, notes 04 (Q-HOL-2) and notes 11 (A23) disagree and the owner has not answered: do not choose silently — report it.
- [ ] No new endpoint. Permission stays enforced at both levels already in place — the recalculation endpoint policy and service check from T11, plus the engine's own fail-closed scope (G19 and the missing-user test still pass).
- [ ] Only this ticket's phase procedures are re-issued, in a new migration whose number comes from the coordinator (migration ledger); the orchestrator-plus-phase structure from T11 is kept.
- [ ] All goldens owned by earlier engine tickets still pass. A golden whose expected value looks wrong is reported to the coordinator, never edited to fit: the values were derived by hand and had not been run.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
