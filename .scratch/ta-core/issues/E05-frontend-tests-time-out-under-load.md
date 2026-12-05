# E05: Frontend unit tests time out under load

**What to build:** Find out why some frontend unit tests fail with timeouts when several agents run checks at once, and fix the cause so `check.ps1` gives the same result on a busy machine as on a quiet one.

**Blocked by:** E01

**Lane:** env   **Package:** env

**Status:** ready-for-agent

**Read first:** `docs/wiki/ta-core-build.md` (entries for T35 and T26 on 2026-12-05: `GradeScalesPage.test.tsx`, an otScreens test and a comp-off test timed out under load and passed alone; one full frontend run took 974 s instead of 186–286 s); `check.ps1`; the Vitest config in `frontend/`.

- [x] Root cause written in the ticket's Result with evidence (which waits time out and why: default test timeout, `findBy*` timeouts, worker count, fake timers, …).
- [x] The fix addresses the cause (e.g. worker count bounded in the check, real waits replaced), not a blanket timeout raise; any timeout change is justified by measurement.
- [x] Reproduce under artificial load (e.g. two frontend test runs at once) before and after; record both results.
- [x] No test deleted or skipped.
- [x] `check.ps1 -Frontend` green.

## Result

- **Root cause:** every `findBy*`/`waitFor` had Testing Library's 1 s default budget (`asyncUtilTimeout`), measured in wall-clock time while React + jsdom render a heavy page — CPU work that stretches several-fold on a busy machine. E01's `testTimeout` 20 s never applied: the failure is `Unable to find role="button" and name "Ngừng thang"` after 1.5 s (GradeScalesPage, first test of the file). Not fake timers (those tests do not use them).
- **Evidence (probe timing every wait):** two full runs at once, old budget: 1417/1417 passed each, but 17 waits took over 1 s (max 5.6 s), passing only when the render landed before the timeout timer; with a 24-thread CPU burner a run went red as above. Scaling the budget down to 150–250 ms on a quieter machine turns GradeScalesPage red with the same message.
- **Worker count ruled out by measurement:** two runs at once with `--maxWorkers=50%` took 470 s instead of 348 s and still had 16 waits over 1 s, so `check.ps1` is unchanged.
- **Fix:** `frontend/src/test/testBudgets.ts` (`WAIT_BUDGET_MS` 15 s, `TEST_TIMEOUT_MS` 20 s), applied in `src/test/setup.ts` through `@testing-library/react`'s `configure` (it bundles its own `@testing-library/dom` 9.3.4; configuring the root `@testing-library/dom` 10.4.2 has no effect) and in `vitest.config.ts`. 15 s because the longest *whole test* at the heaviest load measured was 12.0 s. Removed the five per-call `{ timeout: 2000|5000 }` patches (compOff, confirmations, appRoutes).
- **After:** two full runs at once + 24-thread burner (1030 s per run, heavier than the 974 s sighting): 1421/1421 passed in both.
- **Guard:** `src/test/guards/testWaitBudget.test.ts` (runs in `-Fast`): the budget is in effect for `@testing-library/react`, below `testTimeout`, no test sets its own `timeout:`, no test imports `@testing-library/dom` directly. It fails on the pre-fix setup (`expected 1000 to be 15000`).
- **Cost / unverified:** a genuinely failing wait now reports after 15 s instead of 1 s. Beyond ~4x slowdown the 20 s `testTimeout` is the next limit (heaviest test 12.0 s).
