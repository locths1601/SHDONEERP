# T24: OT request

**What to build:** Employees and HR register overtime by time range or by hours (before / middle / after the normal hours), choose pay or comp-off, and may register late inside the configured window.

**Blocked by:** T19 — Approval kernel + leave request

**Lane:** requests   **Package:** TA-4

**Status:** done — 762b2e9

**Read first:** notes 02 §C (OT requests); notes 04 (Q-OT-2, Q-OT-3, Q-LEAVE-1) · spec §3.4 (TA-DEC-09), §3.1 (settings) · wiki: `docs/wiki/ta-business-decisions.md` (Q-OT-2) · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] Comp-off is selectable only when the legal entity enables it (server-side check, test).
- [x] Late registration is allowed only when the work date is no older than the configured number of days; it is flagged on the request and still needs approval.
- [x] Mode-specific validation mirrors the table's check constraint and returns field errors, never a server error.
- [x] OT requests use the same inbox, list and flow as the other types; approve and cancel raise events.
- [x] Legal OT caps are not enforced; the month-to-date total is shown on the request and in the approval drawer — default applied and marked `TBD – default applied` in the spec status section (Q-OT-3).
- [x] A request for a day without a shift gets no special handling (it yields zero OT until HR assigns a shift) — default applied and marked `TBD – default applied` in the spec status section (Q-OT-2).
- [x] Cancellation and past-date rules are the same as for leave — default applied and marked `TBD – default applied` in the spec status section (Q-LEAVE-1).
- [x] The type's view, create and approve permissions are each enforced by the endpoint policy AND a service-level check per legal entity; self-service calls never accept an employee id. Security tests for both paths.
- [x] Tests written first: comp-off switch, late-registration window at its boundary, validation per mode.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. — **needs UI verifier**
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- Backend: `TaOtRequest` (`Domain/Entities/Ta/TaOtRequest.cs`; `Check` = the rules of `CK_Ta_OtRequests_Mode` with a field name per error; `Clashes` = overlap), `TaOtRequestService` / `ITaOtRequestService` (comp-off only if `Ta_LegalEntitySettings.CompOffEnabled`, window `OtLateRegistrationDays` → `IsLateRegistration`, both re-checked on submit), validators `TaRequestsOtValidators.cs`, `TaOtRequestsController` (`api/v1/ta/ot-requests`, `ta.ot_request.*`) + OT actions of `MyTaRequestsController`. Flow only through T19's kernel; events carry `RequestType = "Ot"`, From = To = `WorkDate`. Kernel change: a type check's field details are forwarded on submit.
- Reads (0141): `fn_Ta_OtRequest_List` (`RequestedMinutes`), `sp_Ta_OtRequest_GetPaged`, `sp_Ta_OtRequest_GetById` (month-to-date: other approved / pending OT of the employee from the 1st of the month to `WorkDate`), `sp_Ta_OtRequest_Options_Get`. 0142: OT branch in `sp_Ta_Request_Inbox_GetList` and `sp_Ta_Request_GetMine` (Title = Pay/CompOff, Unit = mode).
- For T25/T26: read `Ta_OtRequests` where `Status = 'Approved'`; `Compensation` holds the pay/comp-off choice (conversion × OT rate is yours); `ByHour` rows have NULL times and hours per before/middle/after.
- Frontend: HR screen `/ta/ot-requests` (`TaOtRequestPage`, nav order 32), `OtRequestFormDrawer`, `OtRequestDetailDrawer` (+ `OtMonthToDate`), OT in `MyRequestsPanel`, the TA inbox tab and `HrRequestTypeSelect`; server field errors land under the field (`otServerFieldErrors`).
- `TBD – default applied` (recorded here, not in the spec status section, per IMPLEMENTER.md): Q-OT-3 (no caps; month-to-date = calendar month up to the work date, shown in the detail and approve dialog), Q-OT-2 (no shift check at all), Q-LEAVE-1 (cancel as leave, first day = work date). Also defaulted: the late window applies to HR creating on behalf too; "late" = work date before today (today itself is not late); overlap is checked only against the employee's other pending/approved OT (two time ranges by time, any by-hour request by work date); a request is at most 24 h; Q-PERM-2 grant of `hrm.employee.view` to OT groups as for leave/mission.
- Deviation: past dates are limited by the TA-DEC-09 window, which is stricter than leave (explicit rule of the spec). No period-lock check yet (T31). Unverified: UI not opened in a browser.
- Migrations used: 0141, 0142. None returned.
