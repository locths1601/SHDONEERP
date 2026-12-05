# How to implement one ticket (TA core build)

You are an implementer subagent. One ticket, one worktree, one branch. The coordinator merges your branch into
the integration branch `feature/ta-core`.

## 1. Start

1. `git merge-base --is-ancestor <base commit given in your brief> HEAD` must succeed. If it does not:
   `git reset --hard feature/ta-core`.
2. `git switch -c ta/<TICKET>` (e.g. `ta/T04`).
3. From the repo root: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/bootstrap-worktree.ps1 -Database ShdOneErp_Lane_<TICKET>`
   and set the environment variable it prints for every test run.
4. Read, in this order: your ticket file in `.scratch/ta-core/issues/`, the notes its "Read first" line points to,
   `docs/wiki/agent-playbook.md` (recipes "Adding a backend TA slice" and "Adding a frontend TA area", commands, traps),
   `docs/wiki/ta-business-decisions.md`, and the rule files in `.claude/rules/` that apply (00, 10, 15, 40, 50 for
   backend; 20, 25 for frontend).
5. Call the Skill tool with `tdd` and follow it.

## 2. While working

- Stay in your lane: add files in your own area; do not edit another area's files. The only shared files you may
  touch are export lines in `frontend/src/features/ta/shared/index.ts` and new files under
  `backend/ShdOneErp.Application/Modules/Ta/Shared` — keep such edits minimal, they are where merges collide.
- An endpoint that must be open to any signed-in user (self-service, or an approver who holds no `ta.*` permission)
  gets one entry in the allow-list of `ControllerActionPolicyGuardTests`, and the entry names the test that proves the
  service refuses everyone else. No entry without such a test. Added 2026-12-05 after T21, T22 and T35 each did this.
- Several implementers share one scratchpad folder: name every log or temp file after your ticket
  (e.g. `check-T25.log`), never a generic name.
- Migrations: use ONLY the numbers given in your brief, file name `database/migrations/YYYYMMDD_NNNN_PascalCase.sql`,
  idempotent, never edit an existing migration. Run them only on your lane database, never on `ShdOneErpDb`.
- Reads go through stored procedures and `ISpExecutor`; writes through EF Core. Every endpoint declares a permission
  policy and the service checks the legal-entity scope again.
- Do not edit `docs/wiki/**`, the spec's status section, the dev seed script, other tickets, or `check.ps1`.
- Never push, never touch `main`, never start long-running dev servers, never read `frontend/.env*.local`, never
  print a password. No `--no-verify`.
- No workarounds. If a rule or a blocker cannot be satisfied properly, stop and report instead of bending it.
- Another lane's file: you may ADD one member (a factory or method) to another lane's domain entity or interface
  when the ticket needs it and no existing member fits; never change or remove an existing member. Report it as a
  deviation. Anything bigger (editing another lane's page, service or procedure): stop and report; the coordinator
  makes a follow-up ticket for that lane. (2026-12-05, after the T28 retro.)
- A business rule the ticket does not decide: apply the recommended default from the notes, mark it
  `TBD – default applied` in your ticket's Result section, and say so in your report.

## 3. UI work

You cannot open a browser. Build to rule 25 (one-row toolbar, shared components, six states, `short:` variants,
dark mode) and cover behaviour with unit tests. Leave the viewport / dark-mode acceptance box unticked and write
"needs UI verifier" next to it; a separate agent checks the merged branch in a real browser.

## 4. Finish

Run the full check once, at the end (it takes ~8 minutes). While working, run only the tests you touch.

1. In your ticket file: tick the criteria you met, set `**Status:** done — <commit hash>`, and add a section
   `## Result` (at most 12 lines): what now exists and how the next ticket uses it (file/symbol pointers), defaults
   applied, deviations from the ticket, what is unverified.
2. Commit on your branch: conventional message, a body that says why, and the trailer
   `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Write the message to a file and use `git commit -F <file>`.
3. `git merge feature/ta-core` and resolve conflicts.
4. Bring the lane database up to date: `lane-db.ps1 -Name ShdOneErp_Lane_<TICKET>` again (`check.ps1` does not
   apply migrations; merged migrations otherwise make unrelated tests fail).
5. `powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1 -Database ShdOneErp_Lane_<TICKET>` must pass
   (add `-Backend` or `-Frontend` only if you touched one side). If it fails, fix, commit, and run it again.
6. Drop your lane database: `powershell -NoProfile -ExecutionPolicy Bypass -File database/scripts/lane-db.ps1 -Name ShdOneErp_Lane_<TICKET> -Drop`.
7. Report in under 150 words: branch, commit hash, check result with counts, defaults applied, deviations,
   what is unverified. Details belong in the ticket's Result section, not in the report.
