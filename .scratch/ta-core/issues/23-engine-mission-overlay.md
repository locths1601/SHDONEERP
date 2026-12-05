# T23: Engine: mission overlay

**What to build:** Approved missions count on the timecard as mission minutes and cards on required, non-OT working periods.

**Blocked by:** T22 — Mission request; T20 — Engine: leave phase + recalculation on decision

**Lane:** engine-sql   **Package:** TA-4

**Status:** done — 4785245

**Read first:** spec §4.1 (P3 Mission), §2.1 (D12), §10 (G7) · `docs/hrm/ATTENDANCE_CORE_INHERITANCE_SURVEY.md` §3 ("Phát hiện thêm") · notes 10 (29.6 Mission overlay); notes 11 §3 (P3, P5), §6 (X14), §7 (A2); notes 12 cases G7, G7b, G12, G13, L6, MW1 · wiki: `docs/wiki/ta-business-decisions.md` (A2 / G7 default), `docs/wiki/migration-ledger.md` · notes = exploration notes folder (location in the README, Sources)

- [x] **G7** per the default recorded on 2026-12-05 (A2): mission 14:00–17:30 + logs 08:00 / 12:00 → Mission 210, Working 240, and the uncovered 30 minutes count as absent and early (RealEarly 30, CalcEarly 20). This replaces the "Late/Early 0" printed in spec §10.
- [x] **G7b**: the same day with the mission starting at the end of the break → Mission 240, Late/Early 0.
- [ ] A gap between the last log and the start of a mission is absent/early by the algorithm — default applied and marked `TBD – default applied` in the spec status section (A2). — **not ticked**: `IMPLEMENTER.md` forbids editing the spec status section; the default is applied (G7 test) and the sentence for the coordinator is in the Result below.
- [x] **G12**: a Saturday day off with a mission and no shift change → Mission 0.
- [x] **G13**: the same day with a required "weekend mission" shift assigned → Mission = the full shift.
- [x] **L6, MW1**: priority Leave > Mission > Working holds where they overlap.
- [x] A mission decision triggers recalculation of its days the same way as leave (T20), idempotently.
- [x] No new endpoint. Permission stays enforced at both levels already in place — the recalculation endpoint policy and service check from T11, plus the engine's own fail-closed scope (G19 and the missing-user test still pass).
- [x] Only this ticket's phase procedures are re-issued, in a new migration whose number comes from the coordinator (migration ledger); the orchestrator-plus-phase structure from T11 is kept.
- [x] All goldens owned by earlier engine tickets still pass. A golden whose expected value looks wrong is reported to the coordinator, never edited to fit: the values were derived by hand and had not been run.
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing. (2 skipped = `DevAgentAccountSeedTests`, skipped on every lane database, as for T20.)

## Result

- **Migration** `database/migrations/20261205_0155_TaEngineMissionPhase.sql` re-issues ONE phase, `sp_Ta_Timecard_Calc_Mission` (0108 stub); orchestrator, temp tables and every other phase untouched. Approved missions only; Day / MultiDay → `[ReqStart, ReqEnd]` of the resolved shift (A10), HalfDay / Hour → stored `StartAt/EndAt` (the interval table has no AM/PM column). Timeline (0108), PeriodCalc (0108), LateEarly (0119) and CardCount (0127) needed no change: priority Leave > Mission > Working, mission only on required non-OT periods, mission card = minutes ratio. **Later tickets start from the 0155 body of `Mission`.**
- `DebugNote` values: `MissionIgnored_NoRequiredPeriod` (no shift / no required period / interval touches no required period — D12, G12), `MissionIgnored_NoRequiredDay` (holiday or non-required day with a shift), `MissionUnderLeave` (approved leave wins on overlapping required time, L6).
- **Recalculation**: no new code — T20's `TaTimecardRequestRecalculationHandler` already queues runs for `RequestType = "Mission"`; proven by `TaMissionRecalculationSqlIntegrationTests` (approve → mission 480; cancel → absent; replay adds no run).
- **Tests**: `backend/ShdOneErp.Tests/Integration/TaEngine/TaEngineMissionGoldenTests.cs` — G7, G7b, G12, G13, L6, MW1 (removed from `TaGoldenCatalogue.Pending`) plus: non-approved statuses, Day/MultiDay recomputed after a shift change to NIGHT (debug set 4), HalfDay + late arrival, Hour on the break / OT period ignored, holiday, optional day, PresenceFixed, exempt employee.
- **TBD – default applied**, sentence for the spec status section (box 3 unticked: IMPLEMENTER.md forbids editing it): "Công tác: chỉ đơn đã duyệt; chỉ phủ period bắt buộc không OT (D12 — ngày không ca = 0, HR đổi ca 'công tác cuối tuần'); Day / MultiDay tính lại từ ca đã resolve, HalfDay / Hour giữ giờ đã lưu (A10); khoảng hở giữa log và công tác là vắng / về sớm theo thuật toán (A2, G7); công tác trên ngày lễ / ngày không bắt buộc bị bỏ qua — TBD – default applied."
- **Default beyond the notes**: mission on a holiday or optional day is ignored (mirrors A23 for leave; notes 11 filtered only `HasPeriods`) — the holiday keeps công lễ, presence stays Working/NonOt (A24). Exempt employee: the mission takes its share of the synthetic presence.
- **Deviations**: none. No golden value looked wrong; all T11–T15 and T20 goldens pass unchanged. Check: 2183 passed, 0 failed, 2 skipped. Migration **0156 is unused and returned**.
- **Unverified**: HalfDay missions do not follow a shift changed after approval (Day/MultiDay do); the live outbox → handler path end to end (as T20); performance (one pass over the range's approved intervals).
