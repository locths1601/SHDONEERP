# T13: Engine: card-count modes, rounding, exemption

**What to build:** The card count on the timecard follows the shift's general rule (Ratio, HalfStep, Threshold, PresenceFixed), working minutes and cards are rounded per rule, and exempt shifts or profiles get full cards without logs.

**Blocked by:** T12 — Engine: log windows, late/early, missing log

**Lane:** engine-sql   **Package:** TA-3

**Status:** done — 915a25a

**Read first:** spec §3.1, §3.1.1, §4.1 (CardCount, Rounding) · notes 10 (29.8 CardCount, General rounding, formula sheet); notes 11 §3 (card count, general rounding), §6 (X5, X24, X25), §7 (A8, A15, A22, A25, A28); notes 12 §6 (C-RATIO, C-HSF, C-HSR, C-TH, C-PF on scenarios Sa–Se), R1–R3, X1 · wiki: `docs/wiki/migration-ledger.md` · notes = exploration notes folder (location in the README, Sources)

- [x] Every mode on the same five inputs: **C-RATIO, C-HSF, C-HSR, C-TH, C-PF** on scenarios **Sa–Se** pass (the threshold table has two steps); every mode is capped by the shift card count.
- [x] **R1, R2, R3**: working-minute rounding (floor / round / ceiling to N minutes) changes only the working minutes; card decimals are applied last.
- [x] **X1**: an exempt shift or an exempt profile gives a full card with no late, early or absent.
- [ ] Mode semantics (HalfStep is Ratio with half-step rounding; Threshold reads the card-count minutes; PresenceFixed needs a valid pair on a normal period) and the exempt status — default applied and marked `TBD – default applied` in the spec status section (engine design A8, A15, A22). — *the defaults are implemented and tested; box left open only because `IMPLEMENTER.md` forbids editing the spec status section (sentence for the coordinator is in the Result).*
- [x] G1, G2 and G4 still pass with the default rule.
- [x] No new endpoint. Permission stays enforced at both levels already in place — the recalculation endpoint policy and service check from T11, plus the engine's own fail-closed scope (G19 and the missing-user test still pass).
- [x] Only this ticket's phase procedures are re-issued, in a new migration whose number comes from the coordinator (migration ledger); the orchestrator-plus-phase structure from T11 is kept.
- [x] All goldens owned by earlier engine tickets still pass. A golden whose expected value looks wrong is reported to the coordinator, never edited to fit: the values were derived by hand and had not been run.
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **Migration** `database/migrations/20261205_0127_TaEngineCardCountRoundingExempt.sql` re-issues five phase procedures only (orchestrator and temp tables of 0108 untouched): `Context` (sets `#Day.IsExempt`), `Logs` (synthetic pair), `CardCount` (modes, half-step, absent card), `Rounding` (working-minute rounding), `Finalize` (`Exempt`). **Later tickets start from the 0127 bodies** of these five; `Allowance` and `LateEarly` stay at 0119.
- **Card count** (`sp_Ta_Timecard_Calc_CardCount`): `Ratio` / `HalfStep` = W ÷ card-period minutes × shift card; `Threshold` = card of the highest `minMinutes <= W` step (JSON key `cardCount`, X5); `PresenceFixed` = valid pair + work on a normal period → shift card − leave/mission cards. Rounding: decimals + formula, then half cards when `HalfCardCountRounding = 1` or mode `HalfStep`, same formula. Cap = shift card (Ratio) or shift card − leave/mission cards (other modes, missing-log credit). Absent card: plain Ratio keeps `(absent − grace) / Den`; every other path = rest of the shift card.
- **Rounding** (`sp_Ta_Timecard_Calc_Rounding`): `NonOtMinutes` rounded to `WorkingRoundingMinutes` by formula 0 ceiling / 1 round (half up) / 2 floor, capped at `TheoryNonOtMinutes` (else required minutes); `WorkingMinutes` = that + approved-OT work. Nothing else changes. Not applied to `InvalidPeriodBalance` rows.
- **Exemption**: shift OR employee time profile `IsAttendanceExempt`. No log window, punches ignored; on a day that can be absent a synthetic pair `[NonOtStart, NonOtEnd]` gives full minutes and card, no late/early/absent, `FirstIn/LastOut/RawLog` empty; status `Exempt` (last in the order) on any exempt day with a shift. Holidays and optional days get no synthetic presence.
- **Tests**: `backend/ShdOneErp.Tests/Integration/TaEngine/TaEngineCardCountRoundingExemptGoldenTests.cs` — the 25 cells C-RATIO/HSF/HSR/TH/PF × Sa–Se, R1–R3, X1 (removed from `TaGoldenCatalogue.Pending`) plus boundary tests (threshold step, cap on a 0.5 shift for every mode, half flag on Ratio, PresenceFixed without a pair / outside normal periods, debug set 6, exempt shift, exempt × every rule, exempt on off / optional days).
- **TBD – default applied (A8, A15, A22, A25, A28)**, sentence for the spec status section: "Quy công: HalfStep = Ratio làm tròn nửa công; Threshold đọc phút quy công (phút làm trên period quy công + phút châm chước), bậc là công tuyệt đối; PresenceFixed cần cặp vào/ra hợp lệ có giờ làm trên period thường; mọi chế độ không vượt công của ca. Miễn chấm công (ca hoặc hồ sơ): đủ giờ, đủ công, không đọc log, trạng thái `Exempt` (thiết kế engine A8, A15, A22) — TBD – default applied."
- **Defaults beyond the notes**: the theory cap applies only when a rounding step is set; an exempt day's `RawLogMinutes` is zeroed in `Rounding` (the per-period debug set still shows the synthetic presence, since `PeriodCalc` is not this ticket's phase).
- **For T25**: the synthetic pair covers the shift range, so an approved OT on a *centre* OT period (lunch as OT) would count for an exempt employee; A15 says "no OT" — decide there. **For T16**: `CalculationStatus` has the new value `Exempt` (no column changed shape).
- **No golden value looked wrong.** All T11 / T12 goldens pass unchanged. Migration **0128 is unused and returned**.
- **Unverified**: performance (nothing measured; `OPENJSON` runs once per Threshold day); half-step and non-Ratio caps next to leave / mission cards (no data reaches them before T20 / T23; C-PF-L stays pending there).
