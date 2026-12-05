# T29: Conditional extra approval levels

**What to build:** HR configures, per request type and legal entity, when a second approval level is required (for example leave longer than N days, an overseas mission, OT above N hours a month) and who approves it; matching requests then need that extra decision.

**Blocked by:** T22 — Mission request; T24 — OT request

**Lane:** requests   **Package:** TA-4

**Status:** done — ee5d53a

**Read first:** notes 01 §3 (engine limits, approval chain); notes 02 §E (S14); notes 04 (Q-APPR-2) · spec §3.4 (TA-DEC-04) · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [x] With no configuration, behaviour equals T19: one level, the direct manager.
- [x] A matching condition adds the configured level; the request is approved only after the last level; each level's decider is recorded in the history.
- [x] Changing the configuration does not alter requests already submitted (test).
- [ ] The mechanism ships with no extra level configured; HR configures thresholds and approvers per legal entity — default applied and marked `TBD – default applied` in the spec status section (Q-APPR-2). — **partial**: ships with no rule; default recorded in Result; the spec status section is not edited (IMPLEMENTER forbids it) — coordinator to record it.
- [x] Configuration needs the setup manage permission, enforced by the endpoint policy AND a service-level check per legal entity; the extra level's decider is enforced by the kernel like the first level. Security tests for both.
- [x] Tests written first: condition matching per request type, two-level completion, frozen configuration on submitted requests.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. — **needs UI verifier**
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- Domain: `TaApprovalLevelRule` + `TaRequestApprovalStep` (`Domain/Entities/Ta/TaApprovalLevelRule.cs`; conditions Always / LeaveDaysAbove / MissionOverseas / OtMonthHoursAbove, `Check`, `Matches`, `Describe`); `TaRequestBase.MarkLevelApproved` (own lane).
- Kernel (`TaRequestsApprovalKernel.cs`): at submit `ITaApprovalLevelPlanner` (`TaRequestsApprovalLevelPlanner.cs`) adds matching levels after the direct manager; a chain of >1 level is frozen in `Ta_RequestApprovalSteps`. Non-final levels decide with workflow action `ApproveLevel` (state `PendingExtraApproval`, definitions v2 in 0169) and reassign the instance; `TaRequestApprovedEvent` only at the last level. A user who decided an earlier level cannot decide a later one. New request types get levels for free through the kernel.
- Config: `TaApprovalLevelRulesController` (`api/v1/ta/approval-levels`, view `ta.setup.view`, write `ta.setup.manage` + service check per LE in `TaRequestsApprovalLevelRuleService.cs`); SP `sp_Ta_ApprovalLevelRule_GetPaged` (0170). 0170 also re-issues `sp_Ta_Request_Inbox_GetList` with `ApprovalLevel` / `ApprovalLevelCount` / `ApprovalLevelName`.
- Frontend: `/ta/approval-levels` (`TaApprovalLevelPage`, nav 71, `ApprovalLevelRuleDrawer`, `utils/approvalLevels.ts`); inbox shows "Cấp x/y"; history label `ApproveLevel`.
- Tests: `TaApprovalLevelRuleTests`, `TaRequestsApprovalLevelsTests`, `TaApprovalLevelRulesApiSecurityTests`, `TaApprovalLevelSqlIntegrationTests`, `requests/__tests__/approvalLevels.test.ts`.
- `TBD – default applied`: ships with no rule (Q-APPR-2, not written to the spec status section); no approver = HR (holders of the type's approve permission); approver without active account refused on save, and at submit falls back to HR; approver = requester → HR; an approver already in the chain is skipped; distinct deciders per level; thresholds strict ">"; OT month = approved + pending OT from month start to the work date incl. this request (T24 window); delete is a hard delete.
- Deviations: inbox SP re-issued (requests lane); workflow definitions of the five TA request types bumped to v2 (v1 instances keep v1; submit refuses `APPROVAL_LEVELS_UNSUPPORTED` only if a chain >1 meets a v1 pin).
- Unverified: UI not opened in a browser. Known limit: after forwarding, the level-1 manager no longer sees the request through the self-service detail (detail SPs follow the current assignee). Migrations used: 0169, 0170. None returned.
