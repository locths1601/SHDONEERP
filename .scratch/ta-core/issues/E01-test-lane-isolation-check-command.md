# E01: Test and lane isolation with one check command

**What to build:** For the next agent: in the main checkout or in a worktree, one command gives one verdict — green, or a list of what failed together with the number of skipped tests — without touching the owner's running API, its build output or the dev database. A lane creates its own disposable database with one command, runs every database test against it and drops it afterwards.

**Blocked by:** None (can start immediately)

**Lane:** env   **Package:** env

**Status:** done — commits `7cb4ecb`, `b138650`, `4821b2f`, merged `fdd6c1e` (2026-12-05)

**Read first:** notes 20 §1 (repo-path helper, 1b build command, 1c fixed lanes), §4 (4a test-database helper, 4b no default to the dev DB, 4c disposable-DB wrapper), §5 (fix a and c), "Ranked top 5" items 3–4, "What was not verified" · wiki: `docs/wiki/environment-gaps.md` (findings 3, 4, 9), `docs/wiki/agent-playbook.md` (Build and test, Databases, Worktrees), `docs/wiki/working-agreement.md` (Database, Credentials) · rules `.claude/rules/10-migration-workflow.mdc`, `30-bug-fix-protocol.mdc` · notes = exploration notes folder (location in the README, Sources)

- [ ] Tests that locate repository files do so through one shared helper that works with a redirected build-output folder and inside a worktree; the source-scanning test that was permanently red passes in both layouts.
- [ ] Database tests take their connection from one place. No test source holds a connection string or password literal, and nothing falls back to the owner's dev database.
- [ ] With no test database configured, database tests skip with a message naming the command that creates one; in "database required" mode a missing or unreachable database fails the run instead of skipping.
- [ ] One command creates a disposable database, replays every migration from empty, can run named dev seed scripts afterwards (the agent-account seed of E02 will be one of them) and prints how to point the tests at it. The same command drops the database and refuses any name outside the disposable naming pattern.
- [ ] A full replay of all migrations on an empty database succeeds on the day of the ticket; the result and date are handed to the coordinator for finding 9.
- [ ] One check command at the repo root runs backend build and tests (lane build output, lane database), frontend type check and frontend tests, and prints a single summary: pass/fail per step, skipped-test count, non-zero exit code on any failure. Frontend type check and tests also exist as package scripts.
- [ ] The check command succeeds while the owner's API is running from the main checkout (no locked-file failure).
- [ ] Fixed lanes are defined once and documented (name, ports, build-output folder, database name); starting a lane's API and frontend needs no edit to shared files and no per-session scratch paths.
- [ ] No linter is introduced here; the summary reports lint as "not configured", never as green.
- [ ] No product behaviour changes. Credentials in tracked files outside the test project are the owner's pending decision (finding 6) and are not touched.
- [ ] The report gives the coordinator the dated lines for the playbook (the two commands) and for findings 3, 4 and 9.
