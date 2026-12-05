# Working agreement with the owner

The owner is the Product Owner and the only human in the loop. He writes in Vietnamese.

## Git

- Until 2026-12-05 the standing rule was: no commit, no branch, no stash, no reset, no worktree.
  **Superseded 2026-12-05**: the owner chose "branch `feature/ta-core`, commit per ticket, agents may use
  worktrees, do NOT push, do not touch `main`".
- 2026-12-05: baseline commit `22e117b` on `feature/ta-core` recorded everything uncommitted since 2026-11-02
  (1527 files). `main` stayed at `9127376`.
- Never push without a new explicit instruction. Before any push, the credentials listed in
  [environment-gaps.md](environment-gaps.md) must be dealt with.
- 2026-12-05 afternoon: uncommitted edits that were not the coordinator's appeared in the main checkout — theme
  engine, dashboard, layout, `index.css`, `.claude/rules/20-frontend-component-rules.md`, plus untracked
  `.impeccable/`, `DESIGN.md`, `PRODUCT.md` (a design/UI pass by the owner or a tool he runs). The coordinator
  never stages them: it commits only `.scratch/` and `docs/wiki/` by explicit path and merges TA branches around
  them. A TA branch that touches one of those files will fail to merge; resolve with the owner, never by
  stashing or discarding his edits.
- Two foreign worktrees existed on 2026-12-05 and are not ours: `C:/Users/LOCLE/orca/workspaces/SHDONEERP/coho`,
  `.kilo/worktrees/green-output`. Leave them alone.

## Database

- `ShdOneErpDb` on `localhost` is the owner's main dev database. Until 2026-12-05 migrations on it were forbidden.
  **Superseded 2026-12-05**: the owner said to connect to it directly and "code freely"; migrations 0080–0086 and
  0098–0103 were applied that day. A COPY_ONLY backup taken before:
  `…\MSSQL15.MSSQLSERVER\MSSQL\Backup\ShdOneErpDb_before_TA1_20261205.bak`.
- The harness permission classifier once denied the migration runner on the dev DB (2026-12-05) and allowed it
  after the owner asked again in his own words. A denial is never worked around; report it and let him decide.
- Sample data: the owner asked for "as much as possible" (2026-12-05). It is loaded by
  `database/scripts/seed-ta-sample-data.sql` (idempotent, keyed by code).

## Credentials and browser

- Never read or print `frontend/.env*.local`. Never repeat a password in chat.
- Agents may not type the owner's password. 2026-12-05: the owner approved a **dedicated dev-only test account**
  for automated UI verification on localhost; its test credentials live in a tracked example/seed file, not in chat.
- On the dev database, browser checks open forms and cancel; they do not save, delete or approve real records
  unless the task is to exercise a flow on data the agent created.
- Do not log the owner out; restore UI preferences (theme) after checking dark mode.

## Decisions that belong to the owner

Business rules that change pay or entitlement, anything outward-facing (push, issues on GitHub), and anything
destructive. Everything else: decide, note it in the wiki, tell him in the report.

## Tracker and wiki (2026-12-05)

- Tickets are local files: `.scratch/ta-core/issues/NN-slug.md` (owner's choice over GitHub Issues).
- Wiki location `docs/wiki/` (owner's choice).
