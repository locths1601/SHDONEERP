# T25: Engine: OT phase

**What to build:** Overtime on the timecard is registered ∩ logged ∩ OT periods, split into OT levels by the shift's scale set, with real versus approved minutes; OT taken as comp-off is shown apart from payable overtime.

**Blocked by:** T24 — OT request; T23 — Engine: mission overlay; T14 — Engine: overnight shift and night minutes; T15 — Engine: holiday and "công lễ"

**Lane:** engine-sql   **Package:** TA-4

**Status:** ready-for-agent

**Read first:** spec §4.1 (P7), §2.1 (D5, D9) · `docs/hrm/ATTENDANCE_CORE_INHERITANCE_SURVEY.md` §3 rows 1 and 4 · notes 10 (phase 7); notes 11 §3 (P7a, P7b), §6 (X15), §7 (A4, A6, A16, A24, A27); notes 12 cases G8, G9, G10, G15, G15b, G15c, G20, H6, N3, §7 (OTB1–OTB3, OTA, OTC, OTD), §11 (case count), §12; notes 02 §E (S3); notes 04 (Q-OT-1, Q-OT-2, Q-HOL-1, Q-COMP-1) · wiki: `docs/wiki/ta-business-decisions.md` (Q-HOL-1 / A5, Q-COMP-1 / A4, Q-OT-2), `docs/wiki/migration-ledger.md` · notes = exploration notes folder (location in the README, Sources)

- [ ] **G8**: registered 17:30–19:30, out-log 19:00 → OtReal = OtApproved = 90 in level 1.
- [ ] Owner decision Q-HOL-1 / A5 — **G10 (OT part)** and **H6**: work with approved OT on a holiday lands in the holiday-rate levels (day and night split), while the công lễ of T15 stays whole.
- [ ] **G15, G15b, G15c**: lunch declared as an OT period counts with a middle-hours request, and not without one.
- [ ] **G20**: OT falling on level 9 is stored in level 9 and total OT = the sum of levels 1–10.
- [ ] No OT without an approved request (G1 stays 0) unless the period is auto-approve (**OTC**); minimum and block rounding from the general rule apply (**OTB1, OTB2, OTB3, OTA**).
- [ ] Owner decision Q-COMP-1 / A4 — **G9 (engine part)**: OT taken as comp-off is in none of the payable levels (level 1 stays 0); the 90 worked minutes are reported as comp-off OT together with the level and rate they would have had, so T26 can convert them.
- [ ] Level assignment follows engine design A6 as the goldens do (**N3, OTD**, H6): the period's own level on a workday, the scale-set line by day type and night on a holiday or optional day. Notes 04 (Q-OT-1) words this differently for night minutes on a workday — default applied and marked `TBD – default applied` in the spec status section (Q-OT-1 / A6).
- [ ] OT registered on a day with no shift yields zero unless HR assigns a shift through a daily shift change — default applied and marked `TBD – default applied` in the spec status section (Q-OT-2).
- [ ] An auto-approve OT period needs no request — default applied and marked `TBD – default applied` in the spec status section (engine design A16).
- [ ] Completeness: every engine-level case of notes 12 §11 whose phases are merged passes, including the cross-phase cases **C-PF-L** and **H4** if T20 did not already add them.
- [ ] No new endpoint. Permission stays enforced at both levels already in place — the recalculation endpoint policy and service check from T11, plus the engine's own fail-closed scope (G19 and the missing-user test still pass).
- [ ] Only this ticket's phase procedures are re-issued, in a new migration whose number comes from the coordinator (migration ledger); the orchestrator-plus-phase structure from T11 is kept.
- [ ] All goldens owned by earlier engine tickets still pass. A golden whose expected value looks wrong is reported to the coordinator, never edited to fit: the values were derived by hand and had not been run.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
