# E04: `check.ps1 -Database` fails fast when the lane database is behind the migration files

**What to build:** Before building or testing, `check.ps1` compares the migration files in `database/migrations/` with `dbo.__DbMigrationHistory` of the target test database. If any file is not applied, it stops within seconds with one line naming the missing migrations and the command that fixes it (`database/scripts/lane-db.ps1 -Name <db>`). Today it runs the full ~8-minute check and fails dozens of unrelated tests (T28 lost a 10-minute run, T32 saw 32 failures).

**Blocked by:** E01

**Lane:** env   **Package:** env

**Status:** ready-for-agent

**Read first:** `check.ps1`, `scripts/README.md`, `database/scripts/lane-db.ps1`, `database/scripts/run-migrations.ps1` (how a file maps to a `MigrationId`), `docs/wiki/agent-playbook.md` ("The three commands").

- [ ] With a lane database missing one migration file, `check.ps1 -Database <db>` exits non-zero in under 30 s, before any build, naming the missing file(s) and the `lane-db.ps1` command.
- [ ] With an up-to-date database the check behaves as before (same steps, same summary), plus one summary line `migrations applied: up to date`.
- [ ] Applied migrations that have no file (another branch's) do not fail the check; they are listed as a warning.
- [ ] `-Frontend` alone skips the comparison (no database needed).
- [ ] Works on Windows PowerShell 5.1; no new dependency.
- [ ] `scripts/README.md` documents the new behaviour.
- [ ] The check is green on a fresh lane database.
