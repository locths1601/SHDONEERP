# T22: Mission request

**What to build:** Employees and HR create business-trip / work-from-home requests (kind, unit, place, purpose, cost, contact, attachments) that go through the same submit / approve / cancel flow as leave.

**Blocked by:** T19 — Approval kernel + leave request

**Lane:** requests   **Package:** TA-4

**Status:** ready-for-agent

**Read first:** notes 02 §C (mission requests and intervals), §E (S9, S16); notes 01 §6 (file attachments); notes 04 (Q-LEAVE-1) · spec §3.4 · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] Intervals are generated per day from the schedule for day, half-day and multi-day units and from the entered times for the hour unit.
- [x] A cost requires a currency; an overseas mission requires a country; attachments are stored through the document storage service and listed on the request.
- [x] Missions appear in the same inbox tab and "my requests" list as leave, with their own type filter.
- [x] Approve and cancel raise events; there is no engine effect yet (T23).
- [x] Cancellation and past-date rules are the same as for leave — default applied and marked `TBD – default applied` in the spec status section (Q-LEAVE-1).
- [x] The type's view, create and approve permissions are each enforced by the endpoint policy AND a service-level check per legal entity; self-service calls never accept an employee id. Security tests for both paths.
- [x] Tests written first: interval generation per unit, field rules, attachment listing.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. — **needs UI verifier**
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- Backend: `TaMissionRequest` (`Domain/Entities/Ta/TaMissionRequest.cs`, field rules + normalisation), `TaRequestsMissionService` / `ITaRequestsMissionServices`, controllers `TaMissionRequestsController` (HR, `ta.mission_request.*` policies) and the mission + shared actions of `MyTaRequestsController`. Intervals: schedule-based for Day/HalfDay/MultiDay, entered times for Hour (may run past midnight or fall on a day off). All flow goes through T19's kernel; events carry `RequestType = "Mission"` (T23 consumes them).
- Shared for later types (T24/T27/T28): `sp_Ta_Request_GetMine` and the inbox `UNION ALL` (0126) take a `@RequestType` filter; attachments are listed and downloaded through `ITaRequestAttachmentService.ListAsync/OpenAsync` + `sp_Ta_Request_Attachment_GetList` (who sees the request sees its files), storage read via `IDocumentStorageService.GetDocumentStreamForModuleAsync`. Add a branch per new type.
- Prefactor `20a1fde`: `IWorkflowInstanceOwner` — the generic workflow endpoints refuse TA-owned instances (closes T19's open platform gap).
- Frontend: HR screen `/ta/mission-requests` (`TaMissionRequestPage`, type switch `HrRequestTypeSelect` to `/ta/requests`); `MyRequestsPanel` (leave + mission, type/status filter; `MyLeaveRequestsPanel` kept as alias for T07); missions in the TA inbox tab with a type filter; `RequestAttachmentList` downloads files.
- Self-service actions stay signed-in only: each new entry in `ControllerActionPolicyGuardTests.SignedInOnlyByDesign` cites a test proving another user is refused.
- `TBD – default applied` (recorded here, not in the spec status section, per IMPLEMENTER.md): Q-LEAVE-1 same as leave (employee cancels pending, or approved only before the first day; past dates allowed, then only HR cancels). Also defaulted: overlap is checked only against the employee's other pending/approved missions (not leave); WFH needs no place; Day/HalfDay/MultiDay on a day off is refused (use Hour); country is a free 2–3 letter code (no country master); currency picker offers 10 fixed codes.
- Unverified: UI not opened in a browser. Migrations used: 0125, 0126.
