# Agent playbook

Facts an implementer needs before touching the repo. Each is dated; verify against the code if in doubt.
Binding rules are in `.claude/rules/`. Until 2026-12-05 they were Cursor-format `*.mdc` files that no Claude
context loaded; E03 (`f80cf77`) renamed them to `*.md` with `paths:` frontmatter and added root `AGENTS.md`
(pointers) and `CODING_STANDARDS.md` (for reviewers). Whether a live session auto-loads them was not confirmed on
that date, so keep reading the ones your work touches explicitly.

Mechanical rules are enforced by guard tests (`backend/ShdOneErp.Tests/Architecture/`, `frontend/src/test/guards/`)
that `check.ps1` runs; each has a baseline list of old violations that may only shrink (E03, 2026-12-05).

## Layout (as of `22e117b`, 2026-12-05)

- Backend `backend/` — .NET 10, `ShdOneErp.{Domain,Application,Infrastructure,Api,Tests}`. Writes through EF Core
  (`IShdOneErpDbContext`), every business GET through stored procedures via `ISpExecutor` (Dapper).
- Database `database/migrations/YYYYMMDD_NNNN_Name.sql` — hand-written, idempotent, immutable once applied to the
  dev DB. Runner: `database/scripts/run-migrations.ps1 -Server localhost -Database <db> -IntegratedSecurity`.
- Frontend `frontend/` — React 18, TS strict, Vite, Tailwind, TanStack Query. Features in `src/features/<name>`.
- TA code: `backend/**/Ta/**`, `frontend/src/features/ta/**`, migrations 0098–0103.

## The three commands (from E01, as of `fdd6c1e`, 2026-12-05) — run from the repo root

- New worktree: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/bootstrap-worktree.ps1 -Database ShdOneErp_Lane_<ticket>`
  (junctions `frontend/node_modules`, creates and migrates the lane database, prints the env var line).
- Check everything: `powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1 [-Backend|-Frontend] [-Database <name>] [-TempArtifacts]`
  (use `-TempArtifacts` in the main checkout while the owner's API is running).
- Lane database: `powershell -NoProfile -ExecutionPolicy Bypass -File database\scripts\lane-db.ps1 -Name ShdOneErp_Lane_<ticket> [-Drop]`
  (accepts only `ShdOneErp_Lane_*` names).
- Tests take their database from `TestDatabase.ConnectionString` (env `SHD_TEST_DB_CONNECTION_STRING`, else
  integrated security on localhost). `HrActionSqlIntegrationTests.Resolve()` no longer exists.
- Baseline on 2026-12-05 (E01 report, worktree): backend 1365 passed / 2 skipped on a lane database; frontend 921
  passed. vitest `testTimeout` was raised to 20 s because 5 s timeouts failed under machine load.

- 2026-12-05 (E04, `289f731`): `check.ps1 -Database <db>` first compares migration files with the database and stops
  in seconds if it is behind; `database/scripts/migration-status.ps1` runs that comparison alone.

## Build and test

- 2026-12-05: the owner's API process runs from the main checkout and locks its exe. In the MAIN checkout build
  with `--artifacts-path <temp dir>`; a worktree has its own `bin/` and does not need that.
- Backend: `dotnet build backend/ShdOneErp.Tests` then `dotnet test backend/ShdOneErp.Tests --no-build`.
- Frontend (from `frontend/`): `npx tsc --noEmit -p .` and `npx vitest run <paths>`. On 2026-12-05 there was no
  lint script, no CI and no pre-commit hook (see [environment-gaps.md](environment-gaps.md)).
- Python is `python`, not `python3`. Shell tools: Git Bash and PowerShell 5.1 (no `&&` in PowerShell).

## Databases

- `ShdOneErpDb` — the owner's dev DB; migrations through 0103 applied on 2026-12-05.
- SQL integration tests read `SHD_TEST_DB_CONNECTION_STRING`; without it six test files fell back to a hard-coded
  connection to the dev DB (2026-12-05). They seed inside a transaction and roll back.
- A disposable database works: on 2026-12-04/05 all 101 then-existing migrations replayed cleanly on an empty
  `ShdOneErp_TaScratch` created with `CREATE DATABASE`, using the runner above. Drop with
  `ALTER DATABASE x SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE x;`.
- `sqlcmd` needs `-I` (QUOTED_IDENTIFIER) for TA tables and `-f 65001` for Vietnamese text. In Git Bash quote
  Windows paths: `-i 'E:\…\file.sql'`.

## Adding a backend TA slice (recipe from T01, as of `484b1ab`, 2026-12-05)

`<Area>` = Logs, Timecard, Requests, Balance, Periods. Add files only; do not edit another area's files.

1. Entities in `Domain/Entities/Ta/`.
2. DbSets in partials: `Application/Common/Interfaces/IShdOneErpDbContext.Ta<Area>.cs` and
   `Infrastructure/Persistence/ShdOneErpDbContext.Ta<Area>.cs`.
3. EF mapping in `Persistence/Configurations/Ta<Area>Configurations.cs` (public parameterless constructor;
   `ApplyTaConfigurations()` discovers it by reflection).
4. Application code in `Modules/Ta/{DTOs,Interfaces,Services,Validators}/Ta<Area>*.cs`.
5. Read service in `StoredProcedures/ReadServices/Ta<Area>ReadService.Sp.cs`.
6. DI in `Infrastructure/Extensions/Ta<Area>Registration.cs : ITaAreaRegistration` (`AddTaModule` discovers it).
7. Shared helpers live in `Modules/Ta/Shared` (`TaRowVersion`, `TaClock`, `TaDbErrors`, `TaPermissions`,
   `ITaCurrentEmployeeResolver`) and `DTOs/TaJson`.
8. `TaCompositionSeamTests` fails when step 3 or 6 is missed.

Still shared after T01: base DTOs in `TaSetupDtos.cs`, `Modules/Ta/Shared`, the spec status section, migration
numbers, the dev seed script.

## Adding a frontend TA area (recipe from T02, as of `2e6a53d`, 2026-12-05)

1. Create `frontend/src/features/ta/<area>/` with `types.ts`, `constants.ts`, `services/`, `hooks/` (own query
   key), `components/`, `pages/`, `__tests__/`, and an `index.ts` exporting what other areas may use.
2. Add `area.ts`: `export default defineTaArea({ key, screens: [{ path: 'ta/x', permission, page, nav? }] })`.
   `nav: { group: 'ta' | 'me', order, label, icon, keywords }`; `order` = `System_Features.SortOrder` of
   migration 0099.
3. Import only from `'../shared'` and `'../<otherArea>'` (their `index.ts`), never deeper.
4. Form error codes per area: `createTaErrorToast(<AREA>_FORM_ERROR_CODES)`.
5. Do not edit `App.tsx`, `navigation.tsx`, `registry.ts`, `features/ta/index.ts` or the root `types.ts`.
6. `__tests__/boundaries.test.ts` enforces the `index.ts`, `area.ts` and import rules.

Still shared after T02: `shared/index.ts`, `shared/areaContract.ts` (no `section` / `anyPermissions`), the `order`
numbers, and the `/approvals` page, which had no TA tab slot on that date.

## Stored-procedure executor (as of `687c4de`, 2026-12-05)

- `ISpExecutor` signatures did not change in T03. To pass a GUID list or a timeout, give the existing `parameters`
  argument a `new SpParameters(values).AddGuidList("Name", ids).WithTimeout(TimeSpan)`; the list arrives as the
  table type `dbo.GuidList ([Id] UNIQUEIDENTIFIER PRIMARY KEY)` created by migration 0104.
- No non-query executor method existed on that date; timeouts above the 30 s default were not exercised by tests.

## Worktrees

- 2026-12-05: the Agent tool put worktrees under `.claude/worktrees/agent-<id>` inside the repo; that folder was
  git-ignored in `680e768`.
- A worktree has no `frontend/node_modules`. On 2026-12-05 the approach chosen was a directory junction to the main
  checkout's folder (`cmd /c mklink /J frontend\node_modules E:\MyProject\SHDONEERP\frontend\node_modules`);
  `node_modules` is git-ignored. Do not run `npm install` in a worktree.
- A lane that adds a migration tests it on its own database (`ShdOneErp_Lane_<ticket>`), never on `ShdOneErpDb`.
  Migration numbers are handed out in [migration-ledger.md](migration-ledger.md); never pick "next" yourself.

## Signing in as an agent (as of `0632f71`, 2026-12-05)

- Dev-only account `dev-agent-ui`, member of ADMINISTRATORS (the implementer chose that over a restricted group),
  created on `ShdOneErpDb` on 2026-12-05 by `database/scripts/seed-dev-agent-account.sql`. The seed refuses to run
  without `-v ThisIsADevDatabase="<exact database name>"`; re-running it re-enables a disabled account.
- Its test credentials are in `database/scripts/seed-dev-agent-account.env.example` (keys `SHD_DEV_AGENT_USERNAME`,
  `SHD_DEV_AGENT_PASSWORD`). Read them from that file when signing in on localhost; never paste them into chat,
  commits or reports.
- 2026-12-05: on an empty lane database two `AssetSqlIntegrationTests` fail because they need demo data.
- 2026-12-05 (E02, unrequested): `UnauthorizedAccessException` is answered with 403 instead of 401; cross-tab
  session sync was added. Check these in the code review of the integration branch.

## UI verifier subagent (first used 2026-12-05)

- A subagent CAN drive the built-in browser (`mcp__Claude_Browser__*`). On 2026-12-05 one signed in as
  `dev-agent-ui`, checked session refresh, T02 parity and the four viewports in about six minutes, changing no file.
- The coordinator starts and restarts the preview servers (they belong to the coordinator's session); the verifier
  only navigates. Only one verifier at a time: there is one browser pane.
- The pane may hold the owner's own session in `localStorage`. The verifier of 2026-12-05 stashed it and put it
  back without using it; every verifier must leave the owner's session as it found it.
- Pattern that worked for E02: corrupt only `shd_access_token`, navigate, and read the network log for
  401 → `POST /auth/refresh-token` 200 → retries 200. A permission denial was simulated with an in-page fetch stub
  because the agent account is an administrator; no real server 403 was exercised.

## Preview servers and UI verification (2026-12-05)

- `.claude/launch.json` (git-ignored) defines `backend-api-ta` (port 3196, built into the session scratchpad,
  connection overridden to `ShdOneErpDb`) and `frontend-ta` (port 3117, Vite mode `tapreview`, env file
  `frontend/.env.tapreview.local` with only `VITE_API_BASE_URL`).
- Acceptance for any screen (rule 25): no page-level horizontal scroll at 1440×800, 1280×540, 900×600, 375×812
  (`document.documentElement.scrollWidth === clientWidth`), ≥ 5 grid rows at 1280×540, dark mode readable.
- The theme toggle is class-based (`localStorage shd-oneerp-theme-mode-pref`); emulating `prefers-color-scheme`
  does nothing. Switch it back after checking.
- When the preview pane is hidden, screenshots come back blank (`document.visibilityState === 'hidden'`); verify
  through the DOM instead.

## Traps met so far

- 2026-12-05 evening: ports 3196/3117 (`backend-api-ta`/`frontend-ta`) and 3118 were held by another chat's dev
  servers, which this session cannot stop. Added `backend-api-ta2` (3195, build in `scratchpad/art2`) and
  `frontend-ta2` (3119, mode `tapreview2`, env file with only `VITE_API_BASE_URL=http://localhost:3195/api/v1`). A
  preview API on `ShdOneErpDb` also runs the TA background workers (calc runs, nightly job) against that database.

- 2026-12-05 (E05): frontend tests never pass `{ timeout: … }` to `findBy*`/`waitFor` and never import
  `@testing-library/dom` directly; the 15 s wait budget is global (`frontend/src/test/testBudgets.ts`) and a guard
  test enforces it.

- 2026-12-05 (T28 retro): the harness refuses some shell commands as too complex (heredoc `cat >`, `sed -i`,
  loops over git). Create and edit files with the Write/Edit tools, run one plain git command per call, and commit
  with `git commit -F <file>`; a PowerShell here-string commit failed once.
- 2026-12-05 (T28 retro): an agent worktree may be created from `main`, which has no `.scratch/ta-core/`. The brief's
  base-commit line (`git reset --hard feature/ta-core` if the base is missing) comes before reading anything.

- 2026-12-05: Windows PowerShell 5.1 `Get-Content` reads UTF-8 files without a BOM as the ANSI code page, so a
  `(Get-Content f) -replace … | Set-Content -Encoding utf8 f` round trip mangles every Vietnamese character (it hit
  the tracker README and the migration ledger; repaired in `0713511`). Edit text files with the editor tools or
  Git Bash `sed`, never with a PowerShell read-modify-write.
- 2026-12-05: subagents run on the model the session had when they were spawned. When the owner switched models
  after a usage limit, agents spawned earlier kept hitting the old model's limit; resuming them by message did not
  help. What worked: a NEW agent pointed at the interrupted worktree ("work only in that worktree, do not reset,
  review the uncommitted files, then finish"). Check `git log` there first — two of four "failed" agents had already
  committed everything and only missed their report.

- 2026-12-05 (T03 report): `AssetSqlIntegrationTests` failed in 2 of 5 full runs and passed in 3; not checked
  against the baseline. Treat one red Asset test as a known flake until it is fixed, and re-run before blaming a change.
- 2026-12-05 (T03): the SP-executor probe test creates and drops a real procedure `sp_Test_T03_GuidListProbe_<guid>`
  in whatever database the tests target.

- 2026-12-05: after many rapid edits Vite served a stale module ("does not provide an export named …") and the
  whole app rendered blank; restarting the dev server fixed it. Three Vite servers shared one dep cache.
- 2026-12-05: sessions drop to `/login` because the SPA never calls the refresh endpoint (tokens last 60 minutes);
  it was first misread as "API restart logs users out".
- 2026-12-05: `FluentAssertions` on a Dapper `dynamic` row fails at runtime — cast first.
- 2026-12-05: generating TS/C# through a Python heredoc turned `\n` inside string literals into real newlines.
  Write files with the editor tools when they contain escapes.
- 2026-12-05: the same mistake hit this wiki — a Windows path patched in through a Python heredoc lost its
  backslash (`\b` became a backspace character). Edit wiki pages with the editor tools and write paths with
  forward slashes.
- 2026-12-05: `ROW_NUMBER`-free paging SPs need a stable tiebreaker (`[Id]`) or pages shuffle.
- 2026-12-04: T-SQL variable names are case-insensitive (`@Le` vs `@LE` collide).
- Guard test forbids `CONVERT(VARCHAR, RowVersion, 2)` in procedures; return `RowVersion` and let the DTO expose
  `RowVersionBase64`.
- `EmployeeNameTag` is mandatory wherever a person's name is shown; the employee lookup endpoint needs
  `hrm.employee.view`.
