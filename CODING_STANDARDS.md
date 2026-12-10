# Coding standards — the reviewer's checklist

For reviewing a diff of SHD OneERP. One flat list. Every line is marked:

- **review by reading** — a judgement call: read the diff and decide. The rule text is in the cited file under `.claude/rules/`.
- **enforced by** a named test — `check.ps1` fails when it is broken, so spend no review attention on it.

A rule that can be checked by a machine becomes a guard test and moves to the second part; it is never added as prose.
The guard `AgentDocsGuardTests.CodingStandards_EveryLineIsMarked_AndEveryNamedTestExists` keeps this file honest.

## Review by reading

1. A controller only maps HTTP to one application call; business logic sits in the Application layer — review by reading (rule 50 DON'T 1).
2. A new or changed endpoint: the service checks the caller's legal-entity / business-unit scope again, the policy on the action is only the first gate — review by reading (rule 50 DO 3, DON'T 5; rule 40 section 3).
3. A new permission code follows `{module}.{resource}.{action}` with a standard action, `.import` / `.export` stay separate from `.manage`, and the code is seeded and gated in the UI — review by reading (rule 40 section 1).
4. A business GET reads through a stored procedure; EF queries appear only as validation inside a write — review by reading (rule 15 section 1). Only the `ReadServices` folder is machine-checked (see the second part).
5. A new stored procedure: named `sp_{Module}_{Resource}_{Action}`, paged results return `TotalCount`, sorting and filtering use a whitelist, no concatenated dynamic SQL, scope parameters present — review by reading (rule 15 section 2).
6. A new migration can run twice without error, and its number comes from `docs/wiki/migration-ledger.md` — review by reading (rule 10 section 3).
7. A mutable entity that users edit concurrently carries a `rowversion`, and the write path answers a stale version with 409 — review by reading (rule 50 DO 4; rule 25 section 1).
8. Errors leave the API as `{ code, message, errors, traceId }`; 401 is used only for "no valid session" — review by reading (rule 50 DO 5). The permission-denial case is machine-checked (see the second part).
9. A bug fix names the root cause and comes with a test that fails without the fix — review by reading (rule 30 section 1).
10. A business rule the specification leaves open is marked `TBD`, not silently decided — review by reading (rule 50 DO 7).
11. A screen shows data from the real service and hook, never from static mock data — review by reading (rule 50 DON'T 6).
12. A data view handles all six states: loading, empty, error, data, forbidden (403), conflict (409) — review by reading (rule 25 section 1).
13. Above a data grid there are at most two rows (compact page header + one toolbar); filter chips stay inside the toolbar and the toolbar does not wrap — review by reading (rule 25 sections 4 and 5).
14. The screen holds at 1280×540, 1440×800, 900×600 and 375×812 without page-level horizontal scroll, uses `short:` variants instead of fixed pixel heights, and is readable in dark mode — review by reading (rule 25 sections 3 and 5). Needs a browser.
15. Feature code reuses the shared components (`PageContainer`, `ListToolbar`, `DataGrid`, `SideDrawer`, `ConfirmDialog`, `StatusBadge`) instead of a local variant — review by reading (rule 20 section 1).
16. Inputs and buttons take their size from the `size` prop, with no `h-*` / `py-*` / `text-*` overrides, and controls use `rounded-md` — review by reading (rule 20 section 4).
17. Every employee name on screen is rendered with `EmployeeNameTag` — review by reading (rule 20 section 4).
18. A destructive action asks through `ConfirmDialog`; list filters, search and paging survive navigation to a detail and back — review by reading (rule 25 section 2).
19. A diff that adds a line to a guard baseline or to a by-design list in a guard test: the stated reason is a recorded decision, not a way to get the check green — review by reading.
20. Each block on screen shows one main label and at most one sub-line, and that sub-line is per-record data the user acts on; static explanations, repeated totals, zero-value notes and decorative labels live in a tooltip (`title`), not as visible text — review by reading (rule 25 section 6).
21. A new notification event sets `IsMandatory = 1` only for a reason the specification records (users cannot switch it off), and its recipients are the people who must act — review by reading (rule 50 DO 8).

## Enforced by the check

22. Every controller action declares a permission policy, is `[AllowAnonymous]`, or is listed with a reason — enforced by `ControllerActionPolicyGuardTests.EveryAction_DeclaresAPermissionPolicy_OrIsAnonymous_OrIsListedWithAReason`.
23. No controller action is public without saying `[AllowAnonymous]` — enforced by `ControllerActionPolicyGuardTests.NoAction_IsReachableWithoutSigningIn_UnlessItSaysAllowAnonymous`.
24. Files in the `ReadServices` folder read through `ISpExecutor`, never through EF Core — enforced by `ReadServiceStoredProcedureGuardTests.EveryReadServiceFile_UsesISpExecutor_AndNoEfCore`.
25. Migration files are named `YYYYMMDD_NNNN_PascalCase.sql` and a number is used once — enforced by `MigrationGuardTests.MigrationFileNames_FollowTheConvention` and `MigrationGuardTests.MigrationNumbers_AreUsedOnce`.
26. A migration listed in `database/migrations.lock` never changes, and a new one is numbered after every locked one — enforced by `MigrationGuardTests.LockedMigrations_AreUnchanged` and `MigrationGuardTests.MigrationsNotYetLocked_ComeAfterEveryLockedOne`.
27. No EF Core migration and no schema creation at runtime — enforced by `MigrationGuardTests.NoEfCoreMigration_AndNoSchemaCreationAtRuntime`.
28. No password, connection-string credential or secret key in backend source, and no connection string in a test file — enforced by `SourceTextGuardTests.NoPasswordOrSecretLiteral_InBackendSource` and `TestSourceGuardTests.OnlyTestDatabase_HoldsAConnectionStringOrReadsTheDatabaseVariable`.
29. A permission denial is never answered with `UNAUTHORIZED` (401) — enforced by `SourceTextGuardTests.PermissionDenial_IsNeverAnsweredWithUnauthorized`.
30. A stored procedure never returns `RowVersion` through `CONVERT(VARCHAR, ..., 2)` — enforced by `StoredProcedureRowVersionGuardTests.LatestStoredProcedureDefinitions_DoNotConvertRowVersionWithHexStyle`.
31. The EF model and the database columns agree — enforced by `SchemaDriftGuardTests.EfModelColumns_MatchDatabaseSchema` (needs SQL; skipped when the test database is unreachable).
32. Frontend network calls go through `lib/apiClient.ts`; no `window.alert` / `window.confirm`; no `max-w-7xl` / `6xl` / `5xl` or `container mx-auto` around a page in `features/` and `pages/`; no work-area height guessed as `calc(100dvh - N)` in `features/` and `pages/` (measure with `useViewportFitHeight`) — enforced by `frontend/src/test/guards/ruleGuards.test.ts`.
33. A TA area imports only `shared` and other areas' `index.ts` — enforced by `frontend/src/features/ta/__tests__/boundaries.test.ts`.
34. The agent pointer files exist, stay short and point at files that exist; rule files are in the format Claude Code loads — enforced by `AgentDocsGuardTests.AgentPointerFiles_AreShort_AndPointAtExistingFiles` and `AgentDocsGuardTests.RuleFiles_AreInTheFormatClaudeCodeLoads`.
35. Notifications go through `INotificationService` so the per-event on/off configuration applies: only the gateway writes `Ntf_Notifications` / `Ntf_Deliveries`, no SQL writes them, every `NTF-` code is declared by a migration, and the gateway still checks event `IsActive`, user preferences and `IsMandatory` — enforced by `NotificationGuardTests.OnlyTheNotificationGateway_WritesTheInboxTables`, `NotificationGuardTests.StoredProcedures_NeverWriteTheInboxTables`, `NotificationGuardTests.EveryNotificationCodeInCode_IsDeclaredByAMigration` and `NotificationGuardTests.TheGateway_StillChecksTheConfiguration`.

Open violations each guard already knows about are listed in `backend/ShdOneErp.Tests/Architecture/Baselines/` and
`frontend/src/test/guards/baselines/`; `check.ps1` prints their counts. Those lists only shrink.
