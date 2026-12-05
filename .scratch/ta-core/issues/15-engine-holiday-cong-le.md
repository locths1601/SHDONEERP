# T15: Engine: holiday and "công lễ"

**What to build:** Holidays come from the business calendar. A holiday whose scheduled shift defines hours or cards earns the shift's work credit as holiday cards, counted into the standard total; a holiday on a scheduled day off earns none. An employee who works on such a holiday keeps the full công lễ.

**Blocked by:** T13 — Engine: card-count modes, rounding, exemption

**Lane:** engine-sql   **Package:** TA-3

**Status:** done — 73f0881

**Read first:** spec §9.2 (Công lễ), §2.1 (D2) · notes 11 §6 (X3, X10), §7 (A5, A17, A24); notes 12 cases G10, H1, H2, H3, H5; notes 02 §E (S1); notes 01 §12 (UI holiday-card rule); notes 04 (Q-HOL-1, Q-HOL-2, Q-HOL-3) · wiki: `docs/wiki/ta-business-decisions.md` (Công lễ, Q-HOL-1 / A5), `docs/wiki/migration-ledger.md` · notes = exploration notes folder (location in the README, Sources)

- [x] **G10 (day part)** and **H5**: a calendar holiday gets day type Holiday; a compensatory working day does not, and the calendar flag alone does not schedule work.
- [x] **H1**: a holiday with a shift and no logs → holiday cards = the shift's card count, no absent, no late/early.
- [x] **H2**: a holiday falling on a day off → 0 holiday cards.
- [x] Owner decision Q-HOL-1 / A5 — **H3** and the card part of **G10**: working on a holiday that has a shift keeps the full công lễ; the time worked adds no normal work credit and no OT without an approved request (the holiday-rate OT itself is T25).
- [x] The day-result schema gains a holiday-card field through a new migration; the drift guard passes.
- [ ] Holiday cards have their own field and are also included in the recognised total — default applied and marked `TBD – default applied` in the spec status section (Q-HOL-3). — *implemented and tested; box left open only because `IMPLEMENTER.md` forbids editing the spec status section (sentence for the coordinator is in the Result).*
- [ ] The rule flag "apply on holiday" is ignored in v1: a holiday has no late/early — default applied and marked `TBD – default applied` in the spec status section (engine design A17). — *implemented and tested; box left open for the same reason.*
- [ ] Q-HOL-2 (who is eligible) has no owner answer and affects pay: the note-04 default is applied for employment dates (probation included), marked `TBD – default applied` in the spec status section, and named as pay-affecting in the report. The leave part of that question belongs to H4 (T20 / T25). — *employment-date default implemented and tested; box left open for the same reason.*
- [x] For the same employee and month, the engine's holiday cards equal the totals already shown by the roster and the employee-schedule screens (cross-check test on shared fixtures).
- [ ] Holiday cards are available to readers of day results; the timecard grid total shows them separately (whichever of T15 and T16 merges second adds the column, its test and its rule-25 check, with the timecard lane free). — *engine + stored column done; the read procedure and grid belong to the timecard lane (T16 runs in parallel; the brief forbids touching them here) — open for whichever merges second.*
- [x] No new endpoint. Permission stays enforced at both levels already in place — the recalculation endpoint policy and service check from T11, plus the engine's own fail-closed scope (G19 and the missing-user test still pass).
- [x] Only this ticket's phase procedures are re-issued, in a new migration whose number comes from the coordinator (migration ledger); the orchestrator-plus-phase structure from T11 is kept.
- [x] All goldens owned by earlier engine tickets still pass. A golden whose expected value looks wrong is reported to the coordinator, never edited to fit: the values were derived by hand and had not been run.
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **Migration** `database/migrations/20261205_0133_TaEngineHolidayCard.sql`: (1) adds **`Ta_TimecardDays.HolidayCardCount DECIMAL(6,3) NOT NULL DEFAULT 0`** (constraint `DF_Ta_TimecardDays_HolidayCard`) — the column the grid shows; (2) re-issues ONE phase, `sp_Ta_Timecard_Calc_HolidayCard` (0108 stub): công lễ = shift card when holiday + employed that day + shift + (card > 0 or NonOtEnd > NonOtStart) = `holidayShiftCards`. Nothing else needed: `CardCount` (0127) already adds it to `RecognizedCardCount`; `Context` (0127) already makes a holiday non-absent (no working card, no late/early, presence still in Working/NonOt — A24). **Later tickets start from the 0133 body of `HolidayCard`.**
- **Backend**: `HolidayCardCount` moved into `TaTimecardDayValues` + `TaTimecardDay` (EF precision 6,3), so the calculation service stores it; removed from `TaTimecardEngineDayRow`. Follow-up T15b (approved by the coordinator, migration `20261205_0134_TaTimecardReadHolidayCard.sql`): `fn_Ta_Timecard_DayEffective` reads the engine column, `sp_Ta_Timecard_Day_GetList` and `sp_Ta_Timecard_Day_GetDetail` (result set 1) return it, the frontend `TaTimecardDay` type has `holidayCardCount`; grid and day drawer now show công lễ (tests in `TaTimecardGridSqlIntegrationTests`, `timecardDetail.test.ts`).
- **Tests**: `backend/ShdOneErp.Tests/Integration/TaEngine/TaEngineHolidayGoldenTests.cs` — G10-day (day + card columns only; OT columns are G10-ot, T25), H1, H2, H3, H5 (removed from `Pending`) plus: half-day shift 0.5, optional pattern, Saturday holiday with a shift, zero-card shift with hours (0), card without periods (1), probation, join on / after / leave before the holiday, exempt employee, `ApplyOnHoliday = 1` ignored, half day worked; a month cross-check of engine vs `fn_Ta_ResolveSchedule` + the roster rule for 7 employees. Stored column: `HolidayCard_IsStoredInItsOwnColumn_…` in `TaTimecardCalculationSqlIntegrationTests`.
- **TBD – default applied**, sentence for the spec status section: "Công lễ: cột riêng `HolidayCardCount`, cộng vào công hưởng (Q-HOL-3); cờ ApplyOnHoliday bỏ qua ở v1, ngày lễ không có trễ / sớm (A17); được công lễ khi có hợp đồng hiệu lực ngày đó, kể cả thử việc (Q-HOL-2, phần ngày làm việc) — TBD – default applied." **Q-HOL-2 is pay-affecting.**
- **Hook for T20 (Q-HOL-2, leave part) — `TBD – owner decision pending`**: default "approved unpaid or social-insurance leave covering the whole holiday removes công lễ". T20 re-issues `sp_Ta_Timecard_Calc_HolidayCard` and adds that exclusion to its `WHERE`; since the leave phase drops leave on holidays (A23, `CanBeAbsent = 0`), T20 must read those intervals itself (or keep them aside) — H4 stays pending for T20/T25.
- **Defaults beyond the notes**: an optional (non-required) pattern on a holiday earns công lễ, as the screens do, while `ShiftCardCount`/`RequiredMinutes` stay 0 there (A13).
- **Known divergence (not changed)**: an employee with no employment rows at all is "employed" in the engine (A18, T11) but "NotEmployed" on the roster; "Lịch nhân viên" (`summarizeResolvedDays`) does not check employment at all. The cross-check uses employees employed all month.
- **No golden value looked wrong.** All T11–T14 goldens pass unchanged. Migration 0134 was used by the follow-up T15b.
- **Unverified**: performance (one UPDATE pass); existing stored holiday rows keep 0 until recalculated; the grid (needs UI verifier after T16).

