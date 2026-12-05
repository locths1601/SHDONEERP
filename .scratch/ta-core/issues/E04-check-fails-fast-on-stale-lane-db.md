# E04: `check.ps1 -Database` fails fast when the lane database is behind the migration files

**What to build:** Before building or testing, `check.ps1` compares the migration files in `database/migrations/` with `dbo.__DbMigrationHistory` of the target test database. If any file is not applied, it stops within seconds with one line naming the missing migrations and the command that fixes it (`database/scripts/lane-db.ps1 -Name <db>`). Today it runs the full ~8-minute check and fails dozens of unrelated tests (T28 lost a 10-minute run, T32 saw 32 failures).

**Blocked by:** E01

**Lane:** env   **Package:** env

**Status:** done — 289f731

**Read first:** `check.ps1`, `scripts/README.md`, `database/scripts/lane-db.ps1`, `database/scripts/run-migrations.ps1` (how a file maps to a `MigrationId`), `docs/wiki/agent-playbook.md` ("The three commands").

- [x] With a lane database missing one migration file, `check.ps1 -Database <db>` exits non-zero in under 30 s, before any build, naming the missing file(s) and the `lane-db.ps1` command.
- [x] With an up-to-date database the check behaves as before (same steps, same summary), plus one summary line `migrations applied: up to date`.
- [x] Applied migrations that have no file (another branch's) do not fail the check; they are listed as a warning.
- [x] `-Frontend` alone skips the comparison (no database needed).
- [x] Works on Windows PowerShell 5.1; no new dependency.
- [x] `scripts/README.md` documents the new behaviour.
- [x] The check is green on a fresh lane database.

## Result

- `database/scripts/migration-status.ps1` (new, read-only): compares `database/migrations/*.sql` (MigrationId = file name without `.sql`) with `dbo.__DbMigrationHistory`; exit 0 up to date (extras listed as `warning`), 1 behind (one line: missing files + `lane-db.ps1 -Name <db>`; `run-migrations.ps1` for a non-lane name), 3 not compared. `-Database`/`-Server`, else `$env:SHD_TEST_DB_CONNECTION_STRING`.
- `check.ps1`: a backend non-`-Fast` run with `-Database` or the variable set calls it before building; behind → one red line + `RESULT: FAIL ...`, exit 1 (stale lane DB: 1 s). Summary gains `migrations applied: up to date[; warning: ...]` or `not compared (...)`; parameters and other lines unchanged.
- Not compared: `-Frontend`, `-Fast`, the default database (no `-Database`, no variable: the owner's dev DB is behind on purpose), unreachable server (check runs as before).
- Tests: `backend/ShdOneErp.Tests/Scripts/MigrationStatusScriptTests.cs` (behind / extra-only / up to date on a throw-away `ShdOneErp_Lane_MigStatusProbe_*` database, dropped after; unreachable server).
- Manual: one history row deleted → check exit 1 in 1 s via `-Database` and via the variable; `-Frontend` on the stale DB passed with the summary unchanged; the printed `lane-db.ps1` line repaired it.
- Full check on a fresh lane DB after merging `feature/ta-core`: PASS, backend 2396 passed / 2 skipped, frontend 1347 passed.
- Deviation: none. Unverified: a connection string with keywords System.Data.SqlClient (PS 5.1) does not know → `not compared`, not tested.
