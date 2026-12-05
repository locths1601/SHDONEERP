# SHD OneERP — start here

Multi-company ERP for SHD Corp. This file only points: the binding text lives where each pointer leads.

## Stack

- Backend `backend/`: .NET 10, ASP.NET Core, Clean Architecture modular monolith (`ShdOneErp.{Domain,Application,Infrastructure,Api,Tests}`).
- Data: SQL Server. Writes go through EF Core, business reads through stored procedures (`ISpExecutor`).
- Schema: hand-written SQL files in `database/migrations/`, applied by `database/scripts/run-migrations.ps1`.
- Frontend `frontend/`: React 18, TypeScript strict, Vite, Tailwind, TanStack Query; one folder per feature under `frontend/src/features/`.

## Where things are

- **Binding rules:** `.claude/rules/`. Claude Code loads them by path. Any other agent reads
  `.claude/rules/99-reference-index.md` first, then: backend or database work — 00, 10, 15, 40, 50; frontend work — 20, 25;
  any bug fix — 30.
- **Reviewing a diff, or asking which rule a test already holds:** `CODING_STANDARDS.md`.
- **Commands, databases, worktrees, signing in as an agent, known traps:** `docs/wiki/agent-playbook.md`.
  Every other wiki page (owner's working agreement, TA decisions, environment gaps): `docs/wiki/index.md`.
- **Implementing a ticket of the TA core build:** `.scratch/ta-core/IMPLEMENTER.md`.

## Commands

Run from the repo root; parameters and examples are in `scripts/README.md`.

- Check, before reporting anything as done: `powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1`
- Make a new worktree usable: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/bootstrap-worktree.ps1 -Database ShdOneErp_Lane_<ticket>`
- Disposable, fully migrated database: `powershell -NoProfile -ExecutionPolicy Bypass -File database/scripts/lane-db.ps1 -Name ShdOneErp_Lane_<ticket>` (add `-Drop` when done)
- Signing in on localhost as the dev-only agent account: section "Signing in as an agent" of `docs/wiki/agent-playbook.md`.
