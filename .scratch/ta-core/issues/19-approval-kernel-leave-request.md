# T19: Approval kernel + leave request

**What to build:** An employee creates a leave request (day / half-day / hours) and submits it; the direct manager sees it under "Chờ tôi duyệt" and approves or rejects; HR lists requests, creates on behalf and can decide instead. The submit / decide / cancel mechanics are reusable by the other request types.

**Blocked by:** T01 — Prefactor: backend TA composition seams; T02 — Prefactor: frontend TA composition seams; E01 — Test and lane isolation with one check command; E02 — SPA token refresh and dev-only agent account

**Lane:** requests   **Package:** TA-4

**Status:** done — a9b288f

**Read first:** notes 01 §3 (all — the workflow engine enforces neither assignees nor conditions), §7, §8, §9; notes 02 §C (leave requests and intervals), §E (S14); notes 04 (Q-APPR-1, Q-APPR-3, Q-LEAVE-1, Q-LEAVE-2, Q-PERM-2) · spec `docs/hrm/TA_CORE_SPEC_V1.md` §3.4, §6 · wiki: `docs/wiki/ta-core-build.md` (findings), `docs/wiki/migration-ledger.md` · rules `.claude/rules/15-…`, `20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] Intervals are generated from the resolved schedule at submit (minutes per day; days off and holidays yield none); overlapping leave for the same employee is rejected; the leave type's rules (allowed units, attachment required, maximum days) are enforced.
- [x] Only the assigned approver, or a user holding the approve permission for that legal entity, can decide — the kernel enforces the assignee itself. The requester cannot approve their own request; a rejection requires a comment.
- [x] Request status, workflow instance and history are saved in one transaction; a stale row version is rejected with a conflict.
- [x] Approving, and cancelling after approval, raise domain events (consumed by T20); nothing is recalculated yet.
- [x] A workflow definition for TA requests is seeded by migration.
- [x] A requester without a direct manager (or whose manager has no account) is routed to the holders of the approve permission in the legal entity — default applied and marked `TBD – default applied` in the spec status section (Q-APPR-1).
- [x] No delegation or substitute approver in v1; HR decides instead — default applied and marked `TBD – default applied` in the spec status section (Q-APPR-3).
- [x] An employee may cancel while pending and, after approval, only before the first day of the request; otherwise HR cancels. Past dates are allowed while the period is not locked — default applied and marked `TBD – default applied` in the spec status section (Q-LEAVE-1).
- [x] A half-day splits at the first break of the shift, or at the midpoint of the standard hours when there is no break — default applied and marked `TBD – default applied` in the spec status section (Q-LEAVE-2).
- [x] TA HR roles also receive the HR employee view permission for the employee picker — default applied and marked `TBD – default applied` in the spec status section (Q-PERM-2).
- [x] Leave view, create and approve permissions are each enforced by the endpoint policy AND a service-level check per legal entity; self-service calls never accept an employee id. Security tests for the self-service path, the HR path and "approver who is not the assignee".
- [x] The self-service list and form live under the personal attendance entry point from T02 (as a tab of T07's page once it exists); pending items appear in the TA slot of the approvals inbox.
- [x] Tests written first: interval generation, overlap, type rules, assignee enforcement, one-transaction save.
- [x] Database changes arrive in new idempotent migrations whose numbers are handed out by the coordinator (migration ledger); no applied migration is edited.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. — **needs UI verifier**
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- Kernel (generic, reused by T22/T24/T27/T28): `ITaApprovalKernel` / `TaApprovalKernel` (`Modules/Ta/Services/TaRequestsApprovalKernel.cs`) — `ResolveOwnerAsync`, `SubmitAsync` (with a `typeChecks` hook), `DecideAsync`, `CancelAsync`, `SaveAsync`. A new type = entity deriving `TaRequestBase` + `TaRequestMapping.MapRequest` + its line in `TaRequestTypes` (all five descriptors and their workflow definitions `TA_*_APPROVAL` already exist, migration 0112) + a `UNION ALL` branch in `sp_Ta_Request_Inbox_GetList`. Intervals: `TaRequestIntervalGenerator`; attachments: `ITaRequestAttachmentService` (upload only — download/listing is left to T22).
- Events for T20: `TaRequestApprovedEvent` / `TaRequestCancelledAfterApprovalEvent` (`Domain/Events/TaRequestEvents.cs`, `RequestType = "Leave"`, employee, legal entity, from/to date) written to the outbox in the same save.
- Frontend: `features/ta/requests/` (`MyLeaveRequestsPanel` is exported for T07 to host as a tab; until then it has its own screen `/me/leave-requests`), HR screen `/ta/requests`. Inbox extension point: `features/approval-inbox` — a module adds `approvalInboxTab.tsx`; TA tab = `/approvals?tab=ta`.
- `TBD – default applied` (recorded here, not in the spec status section, per IMPLEMENTER.md): Q-APPR-1, Q-APPR-3, Q-LEAVE-1, Q-LEAVE-2, Q-PERM-2 (one-off grant of `hrm.employee.view` to groups holding a leave-request permission when 0112 runs). Also defaulted: HR cancel needs the approve permission and a reason; half-day = 0.5 day, hour leave = minutes ÷ the shift's standard minutes; half-day and hour requests are single-day; drafts cannot be edited (cancel and recreate); HR who created on behalf may also approve (only the employee is barred).
- Deviations: one workflow definition PER request type instead of one shared, so each carries its own `requiredPermission` and the generic workflow endpoint cannot be used by non-HR users on TA instances. Approve/reject/cancel transition the instance inside the kernel (as HRM does), because the engine would reject a manager who lacks the HR permission.
- Open / unverified: UI not opened in a browser. Platform gap: an HR/admin user calling `api/v1/workflows/instances/{id}/actions` directly would complete the instance without updating the request (request then can only be cancelled). No period-lock check yet (T31), no balance check (T21), no notification to the approver, overlap check is not race-proof.
- Migrations used: 0112, 0113. Returned: 0114, 0115.
