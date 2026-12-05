# Scripts

Run from the repo root, Windows PowerShell 5.1. In Git Bash use `/` in the paths.

## check.ps1 — the one check command

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1                                 # backend build + tests, frontend typecheck + unit tests
powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1 -Backend                        # one side only
powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1 -Frontend
powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1 -Database ShdOneErp_Lane_E01    # SQL tests against that database (localhost)
powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1 -TempArtifacts                  # build into %TEMP% (checkout whose bin/ is locked by a running API)
powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1 -Fast -TempArtifacts            # fast part: build + rule guards, typecheck + rule guards; no SQL, no full suites
```

Exit code 0 = every step passed, 1 = a step failed. The last lines are the summary (passed / failed / skipped per side,
the number of known violations per guard baseline, how many migrations are locked, and whether the test database has
every migration applied).
Without `-Database` the SQL tests use `$env:SHD_TEST_DB_CONNECTION_STRING`, else the default in
`backend/ShdOneErp.Tests/TestSupport/TestDatabase.cs`. SQL tests that cannot connect are counted as skipped.

Before building, a backend run with `-Database` (or the variable set) compares `database/migrations/*.sql` with
`dbo.__DbMigrationHistory` of that database (`database/scripts/migration-status.ps1`):

- A file not applied: the check stops within seconds, exit code 1, one line naming the missing files and the command
  that applies them (`database\scripts\lane-db.ps1 -Name <db>`). Nothing is built or tested.
- Up to date: the check runs as before; the summary adds `migrations applied: up to date`. Applied migrations that have
  no file here (another branch's) do not fail; the summary names them as a warning.
- The database cannot be reached: `migrations applied: not compared (...)` and the check runs as before.
- Not compared at all with `-Frontend`, `-Fast`, or without `-Database` and the variable (the default database).

Run the comparison alone: `powershell -NoProfile -ExecutionPolicy Bypass -File database\scripts\migration-status.ps1 -Database ShdOneErp_Lane_E01`
(exit code 0 up to date, 1 behind, 3 not compared).

## Rule guards — mechanical rules as tests

A rule a machine can check is a guard test, not prose. Every `check.ps1` run includes the guards; `-Fast` runs only them
(plus build and typecheck).

- Backend guards: every test class tagged `[Trait("Category", "Guard")]`, most of them in `backend/ShdOneErp.Tests/Architecture/`.
- Frontend guards: `frontend/src/test/guards/`.
- Which rule is held by which test: `CODING_STANDARDS.md`.
- Violations that existed when a guard was written are listed, one `key | note` line each, in
  `backend/ShdOneErp.Tests/Architecture/Baselines/*.txt` and `frontend/src/test/guards/baselines/*.txt`.
  A guard fails on a violation that is not listed and on a listed line that no longer matches, so a list only
  shrinks, and its number of lines (printed in the check summary) is the number of open violations.

## scripts/hooks/pre-commit — stop a commit that breaks the fast checks

Off by default. Turn it on once per clone (it then applies to every worktree whose checkout has the file):

```powershell
git config core.hooksPath scripts/hooks
```

Before each commit it runs `check.ps1 -Fast -TempArtifacts` for the sides the commit touches (backend, frontend or
both; a commit that touches neither is not checked). It also refuses a commit that makes a guard baseline longer or
changes an existing line of `database/migrations.lock`.

## database/scripts/lock-migrations.ps1 — record applied migrations as immutable

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File database\scripts\lock-migrations.ps1          # append every migration not listed yet to database/migrations.lock
powershell -NoProfile -ExecutionPolicy Bypass -File database\scripts\lock-migrations.ps1 -Check   # only count locked / not locked
```

Run it right after new migrations were applied to the shared dev database, and commit `database/migrations.lock`.
From then on the guard `MigrationGuardTests` fails when one of those files changes. A migration that is not locked
yet (a lane's new file) may still be edited; it must be numbered above every locked one.

## scripts/bootstrap-worktree.ps1 — make a new worktree usable

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\bootstrap-worktree.ps1                                # junction frontend/node_modules to the main checkout
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\bootstrap-worktree.ps1 -Database ShdOneErp_Lane_E01   # ... and create + migrate the lane database
cmd /c rmdir frontend\node_modules                                                                                # unlink the junction before deleting a worktree folder by hand
```

## database/scripts/lane-db.ps1 — disposable, fully migrated database

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File database\scripts\lane-db.ps1 -Name ShdOneErp_Lane_E01         # create + migrate, prints the line below
powershell -NoProfile -ExecutionPolicy Bypass -File database\scripts\lane-db.ps1 -Name ShdOneErp_Lane_E01 -Drop   # drop it
$env:SHD_TEST_DB_CONNECTION_STRING = 'Server=localhost;Database=ShdOneErp_Lane_E01;Integrated Security=True;TrustServerCertificate=True;'
```

Only `ShdOneErp_Lane_<ticket>` names are accepted; `ShdOneErpDb` is refused (exit code 2).
