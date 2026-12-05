# Environment gaps

Source: read-only audit of 2026-12-05, `ta-core/notes/20-environment-audit.md` (evidence with file:line there).
Each line gets a dated follow-up when something is done about it.

| # | Finding (2026-12-05) | Planned as | Follow-up |
|---|---|---|---|
| 1 | Nothing committed since 2026-11-02; worktrees started a month stale | baseline commit | 2026-12-05 done: `22e117b` on `feature/ta-core` |
| 2 | SPA never refreshes its token, so sessions drop to `/login` after 60 minutes; agents cannot sign in | ticket E02 | 2026-12-05 merged `0632f71`: single-flight refresh on 401, permission denials answer 403, dev account `dev-agent-ui` seeded on `ShdOneErpDb`. Verified in a browser by a UI verifier subagent on 2026-12-05 (refresh PASS; 403 state simulated only). Seven raw-`fetch` download call sites still bypass the API client and do not refresh. |
| 3 | Two tests locate source files relative to the build output and fail under `--artifacts-path`; six test files hard-code a connection string to the dev DB; no disposable-database command | ticket E01 | 2026-12-05 merged `fdd6c1e`: `RepoPaths` and `TestDatabase` test helpers, no connection string or password left in test files, `database/scripts/lane-db.ps1`, `scripts/bootstrap-worktree.ps1`. The old password is still in git history and in `run-migrations.ps1`. |
| 4 | No lint, no test script, no CI, no pre-commit hook | ticket E01 (one check command), E03 (guardrail) | 2026-12-05 `check.ps1` at the repo root merged in `fdd6c1e`; nothing runs it automatically yet (E03) |
| 5 | No root `CLAUDE.md` / `AGENTS.md` / `CODING_STANDARDS.md`; `.claude/rules/*.mdc` are Cursor-format and not loaded into an agent's context | ticket E03 | — |
| 6 | Tracked files hold credentials: `backend/ShdOneErp.Api/appsettings.json` (SQL password, JWT secret), `.env.example`, `docs/09_SETUP_AND_RUN.md`, `backend/ShdOneErp.Infrastructure/DependencyInjection.cs`, `docker-compose.yml`, `database/scripts/run-migrations.ps1`, and test files under `backend/ShdOneErp.Tests` | owner decision needed before any push | reported to the owner 2026-12-05 |
| 7 | About 148 of 703 controller actions without a permission policy attribute (regex estimate, unverified) | ticket E03 (guard test establishes the real number) | — |
| 8 | Three Vite dev servers share one dependency cache; likely cause of the stale-module blank page | note in playbook | — |
| 9 | Replaying all migrations on an empty database was called "unverified" by the audit | — | 2026-12-04/05 it had been done successfully for 101 migrations (see playbook); keep it verified by E01's script |
