# E03: Guardrails: agent pointers, coding standards, guard tests, pre-commit check

**What to build:** For the next agent: opening the repo is enough to learn where the binding rules are, how to build, test and sign in, and which document a reviewer checks against. Mechanical rules fail a test instead of depending on someone remembering them, and a commit that breaks the fast checks is stopped before it lands.

**Blocked by:** E01 — Test and lane isolation with one check command; E02 — SPA token refresh and dev-only agent account

**Lane:** env   **Package:** env

**Status:** ready-for-agent

**Read first:** notes 20 §7 (fixes b–e), §8 (table a–g and the zero-violation table), §5 (fix d), "Ranked top 5" item 5 · wiki: `docs/wiki/environment-gaps.md` (findings 4, 5, 7), `docs/wiki/agent-playbook.md`, `docs/wiki/index.md` · rules `.claude/rules/99-reference-index.mdc`, `40-permission-codes.mdc` §3, `15-backend-stored-procedure.mdc`, `10-migration-workflow.mdc`, `20-…`, `25-…` · deliverable names: root `AGENTS.md` and `CLAUDE.md` (one imports the other), root `CODING_STANDARDS.md` · gating: the audit ranks rule loading BEFORE and the guards FOLLOW, so this ticket blocks no feature ticket · notes = exploration notes folder (location in the README, Sources)

- [ ] Root agent instruction files exist (one imports the other) and stay under about 100 lines: the stack in five lines, the check and disposable-database commands, the lane/worktree bootstrap, the agent sign-in procedure, and "for these paths read these rules" pointers to the existing rule files and the wiki. They point; they do not copy rule text.
- [ ] The existing rule files are reachable from an agent's context (imported or path-scoped), and stale references to the old rules location are corrected.
- [ ] A coding-standards file for reviewers exists as a flat numbered checklist; each line is marked either "enforced by" a named test or "review by reading".
- [ ] Guard test: every controller action declares a permission policy, is explicitly anonymous, or is on an allow-list with a reason per entry. The test fails for any action that is not listed, so new actions cannot join silently. The exact number of unprotected actions is established and reported (the audit's 148 was an estimate).
- [ ] Guard tests for the other mechanical rules that are cheap today: read services use stored procedures only (documented exceptions on an allow-list), migrations are immutable and correctly named, no EF migrations or auto-migrate, no direct network calls from components, no narrow page containers on list pages, no connection-string or password literals in backend source, no "unauthorised" answer for a permission denial.
- [ ] Where violations already exist the guard stores a baseline and fails only on an increase.
- [ ] The guards find files through E01's helper and run inside the check command.
- [ ] A pre-commit hook runs the fast part of the check command (type check and guards); it is installed by one documented step, and a deliberately broken commit is shown to be stopped. Nothing documents or uses a bypass.
- [ ] No controller, permission or UI behaviour changes: fixing the allow-listed actions is reported as follow-up work with per-controller counts.
- [ ] The report gives the coordinator the dated lines for findings 4, 5 and 7.
