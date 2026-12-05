# Scripts

Run from the repo root, Windows PowerShell 5.1. In Git Bash use `/` in the paths.

## check.ps1 — the one check command

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1                                 # backend build + tests, frontend typecheck + unit tests
powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1 -Backend                        # one side only
powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1 -Frontend
powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1 -Database ShdOneErp_Lane_E01    # SQL tests against that database (localhost)
powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1 -TempArtifacts                  # build into %TEMP% (checkout whose bin/ is locked by a running API)
```

Exit code 0 = every step passed, 1 = a step failed. The last lines are the summary (passed / failed / skipped per side).
Without `-Database` the SQL tests use `$env:SHD_TEST_DB_CONNECTION_STRING`, else the default in
`backend/ShdOneErp.Tests/TestSupport/TestDatabase.cs`. SQL tests that cannot connect are counted as skipped.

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
