# T32: Manual overrides

**What to build:** HR overrides a whitelisted numeric field of a day with a reason; the grid marks overridden cells; removing the override restores the engine value.

**Blocked by:** T16 — Monthly timecard grid and day drawer

**Lane:** timecard   **Package:** TA-5

**Status:** done — 9078f2b

**Read first:** notes 02 §D (overrides), §E (S10); notes 11 §5 (items 4, 5); notes 12 case G17 · spec §2.1 (D11), §3.5, §10 (G17) · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] **G17**: override the card count, recalculate → the override is still effective and the engine value is kept underneath.
- [x] The field whitelist is enforced server-side; a reason is mandatory; at most one active override per field (the old one is deactivated, history kept).
- [x] Overriding needs the timecard edit permission, enforced by the endpoint policy AND a service-level check per legal entity; it is audited; a stale version is rejected with a conflict. Security test: view without edit → 403.
- [x] The drawer shows the engine value, the override value, who and when.
- [x] Tests written first: whitelist, single active override, survival across recalculation, removal.
- [ ] (needs UI verifier) UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist.
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **Write path:** `ITaTimecardOverrideService` (`Modules/Ta/Services/TaTimecardOverrideService.cs`) → `PUT /api/ta/timecards/{dayId}/overrides` `{fieldName, value, reason, rowVersionBase64}` and `DELETE …/overrides/{fieldName}?rowVersion=`. Policy `Permission:ta.timecard.edit` + service check at the day's legal entity; same legal-entity applock as recalculation (`TA_TIMECARD_BUSY`); stale day version → 409; audited by the EF interceptor. Whitelist and value bounds: `TaTimecardOverrideFields` (`Domain/Entities/Ta/TaTimecardDayOverride.cs`, 22 minute + 8 card fields); `TaTimecard.RecordOverrideChange` keeps `HasOverride` and bumps the day version.
- **Storage:** `Ta_TimecardDayOverrides` (D11), filtered unique `UX_Ta_TimecardDayOverrides_Active`; a change deactivates the old row and inserts a new one. The engine/`TaTimecardBatchWriter` never touches overrides (G17 SQL test: `TaEngine/TaTimecardOverrideSqlIntegrationTests.cs`).
- **Unit approval (T35):** `TaTimecardDayOverride` implements `ITaTimecardDayDependent`, so setting, changing or removing an override sends an approved unit back to pending through `TaPeriodsApprovalResetOnSave` (SQL test `ChangingOrRemovingAnOverride_SendsTheApprovedUnitBackToPending`). Write overrides only through EF change tracking — `ExecuteUpdate` / raw SQL skip the reset.
- **Effective value:** migration 0151 re-issues `fn_Ta_Timecard_DayEffective` from the 0134 body (keeps `HolidayCardCount`); still the only place; grid/detail/Mine procedures unchanged. **0152 unused, returned.**
- **Locked periods:** refused through T30's `ITaPeriodLockGuard` inside the write transaction (`TA_PERIOD_LOCKED`, HTTP 400). Enforcement on the other write paths remains T31.
- **UI:** drawer rows get "Sửa tay" / "Gỡ sửa tay" (`components/TimecardOverrideDialogs.tsx`, `utils/timecardOverride.ts`), a "Sửa tay chỉ số khác" picker for hidden zero rows; buttons only with `ta.timecard.edit`; 403/409/locked shown in the dialog.
- **TBD – default applied:** effective công hưởng (Recognized) follows overridden components (Working, LeavePaid, Mission, Holiday) unless Recognized itself is overridden; bounds minutes 0…1440, card 0…10 with 3 decimals; reason ≤ 1000 chars, removal needs no reason (audit records who); `TA_PERIOD_LOCKED` → 400.
- **Deviations:** G17 adds a 19:00 log besides the OT request because the OT phase is still a stub (T25); three T16 grid SQL tests now expect the derived Recognized; the T11 column tooltip read `hasOverride` as "Ngày có đổi ca", now "Có giá trị sửa tay". Tests were written before the code but in batches per layer, not one red slice at a time.
- **Unverified:** browser check (viewports, dark mode) — needs UI verifier. The 2 skipped backend tests are the opt-in dev-seed utilities, not TA tests.
