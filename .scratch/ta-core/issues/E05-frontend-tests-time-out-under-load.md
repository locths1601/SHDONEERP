# E05: Frontend unit tests time out under load

**What to build:** Find out why some frontend unit tests fail with timeouts when several agents run checks at once, and fix the cause so `check.ps1` gives the same result on a busy machine as on a quiet one.

**Blocked by:** E01

**Lane:** env   **Package:** env

**Status:** ready-for-agent

**Read first:** `docs/wiki/ta-core-build.md` (entries for T35 and T26 on 2026-12-05: `GradeScalesPage.test.tsx`, an otScreens test and a comp-off test timed out under load and passed alone; one full frontend run took 974 s instead of 186–286 s); `check.ps1`; the Vitest config in `frontend/`.

- [ ] Root cause written in the ticket's Result with evidence (which waits time out and why: default test timeout, `findBy*` timeouts, worker count, fake timers, …).
- [ ] The fix addresses the cause (e.g. worker count bounded in the check, real waits replaced), not a blanket timeout raise; any timeout change is justified by measurement.
- [ ] Reproduce under artificial load (e.g. two frontend test runs at once) before and after; record both results.
- [ ] No test deleted or skipped.
- [ ] `check.ps1 -Frontend` green.
