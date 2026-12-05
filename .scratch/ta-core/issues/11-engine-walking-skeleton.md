# T11: Engine walking skeleton: recalculate one employee end to end

**What to build:** HR picks an employee and a date range on the timecard screen, presses "Tính lại" and sees the day rows. The engine covers employee and date context, schedule and shift periods, active logs paired first-in / last-out, working versus absent minutes and the ratio card count; the application stores the result and records the run.

**Blocked by:** T01 — Prefactor: backend TA composition seams; T02 — Prefactor: frontend TA composition seams; T03 — Prefactor: SP executor table parameters + per-call timeout, GUID list type; E01 — Test and lane isolation with one check command; E02 — SPA token refresh and dev-only agent account

**Lane:** engine-sql + timecard   **Package:** TA-3

**Status:** ready-for-agent

**Read first:** spec `docs/hrm/TA_CORE_SPEC_V1.md` §2, §4, §10; ADR-013 in `docs/10_ADR.md` · notes 10 (phases 1, 2, 4, 5, 6, 8, save); notes 11 §2 (contract), §3 (P0–P2, P4–P6, card count), §4 (output columns), §5 (wrapper), §6 (X1–X25), §7 (A1, A13, A14, A18, A19, A31); notes 12 §0–§2 and cases G1, G11a, G11b, G18, G18b, G19, E1–E3, AP1–AP3; notes 01 §0 (legacy source copy), §10, §12; notes 02 §B, §E (S2); notes 04 (Q-CORE) · wiki: `docs/wiki/ta-business-decisions.md` (A1, Q-CORE), `docs/wiki/migration-ledger.md` · rules `.claude/rules/10-…`, `15-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] The engine is read-only (temporary tables only), takes the spec parameters, rejects ranges over 62 days and is structured as one orchestrator plus one procedure per phase — binding for every later engine ticket.
- [x] Owner decision A1: time inside an OT period without approved OT is not working time. **G1** gives Working 480, Late 0, card 1, OT 0 (not the legacy engine's 485); raw logged minutes are still reported.
- [x] A golden harness with the shared fixture exists and these cases pass: **G1, G11a, G11b, G18, G18b, G19**.
- [x] Employment and schedule edges pass: **E1, E2, E3** (before joining / after leaving / no schedule produce no working day).
- [x] The application writes results by upsert on (employee, date), revives soft-deleted rows, never touches overrides and records a run with trigger Manual, counts, duration and error: **AP1, AP2, AP3**.
- [x] Recalculating needs the timecard manage permission and reading the timecard view permission, each enforced by the endpoint policy AND a service-level check, fail-closed per legal entity; the engine itself returns nothing for a missing user or an out-of-scope legal entity. Security tests cover all three.
- [ ] The spec status section records "CORE parity: NOT_VERIFIED": no reference run of the legacy engine exists and the golden tests are the proof (Q-CORE default applied and marked `TBD – default applied`).
- [x] A golden whose expected value looks wrong is reported to the coordinator, never edited to fit: the values were derived by hand and had not been run.
- [x] Database changes arrive in new idempotent migrations whose numbers are handed out by the coordinator (migration ledger); no applied migration is edited.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. — **needs UI verifier** (the six states exist and are unit-tested; no browser was opened)
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **Engine** (`database/migrations/20261205_0108_TaTimecardEngineSkeleton.sql`): orchestrator `sp_Ta_Timecard_Calculate` owns every temp table and calls 16 phase procedures `sp_Ta_Timecard_Calc_<Phase>`, all with the same signature; the file header lists which ticket re-issues which. Done: Context, Periods, Logs, Timeline, PeriodCalc, CardCount (plain ratio, 3 decimals), Finalize. Stubs that leave zeros: Allowance, LateEarly (T12), Leave (T20), Mission (T23), OtIntervals, OtBuckets (T25), Night (T14), HolidayCard (T15), Rounding (T13). A later ticket re-issues only its phase procedure (`CREATE OR ALTER`, new migration); the temp tables already carry the design's columns.
- **Golden harness** (`backend/ShdOneErp.Tests/Integration/TaEngine/`): `TaGoldenFixture` (F0 of notes 12 + builders for logs, shift changes, leave / mission / OT / late-early requests), `GoldenExpected` + `GoldenAssert.ShouldMatch` (every result column), `TaGoldenCatalogue.Pending` (case → owning ticket). Switching a case on = one `[GoldenCase("…")]` test + deleting the id from `Pending`; a guard test fails otherwise.
- **Application**: `TaTimecardCalculationService` (upsert on employee + date, revive, soft delete, run record), `ITaTimecardEngine`, `ITaTimecardReadService`, entities `TaTimecardDay` / `TaCalcRun` (`Domain/Entities/Ta/TaTimecard.cs`), `TaTimecardController` (`GET api/v1/ta/timecards/days`, `POST …/recalculate`), read procedure `sp_Ta_Timecard_Day_GetList` (migration 0109). Frontend area `frontend/src/features/ta/timecard/`.
- **TBD – default applied**: Q-CORE — **CORE parity: NOT_VERIFIED** (no reference run of the legacy engine exists; the golden tests are the proof). A13, A14, A18, A31 as notes 11 recommends. A19: the engine checks `ta.timecard.view`, so the service asks for view as well as manage.
- **Box 7 is not ticked**: `IMPLEMENTER.md` forbids editing the spec status section; the sentence above is ready for the coordinator to copy there.
- **Deviations**: result set 2 has an extra `RatePercent` column (comp-off decision of 2026-12-05); the "giờ ca" bounds use the formula of `fn_Ta_ResolveSchedule` (periods with `OtIndex = 0`), not notes 11's `IsWorking = 1 AND OtIndex = 0`; the read side's service-level check is the procedure's per-row `fn_Ta_CanSee`; E1 / E2 do not assert day type, pattern or shift (the golden does not give them).
- **Not done here**: two runs on the same employee are not serialised (T17); locked periods are not checked (T31); `HolidayCardCount` is returned by the engine but has no column yet (T15).
- **Unverified**: the UI in a browser; performance (nothing measured); the leave / mission / OT branches of the Timeline phase (no data reaches them before T20 / T23 / T25); E3 is strict only on a database without a Global schedule assignment covering 2099 (true on the lane database).
- Migration numbers 0110 and 0111 are unused and returned. No golden value looked wrong.
