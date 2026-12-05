# T31: Period lock enforcement across the module

**What to build:** Once a period is locked, nothing inside it changes: every write in the module that touches a locked date is refused with the same business error, and automatic runs skip it quietly.

**Blocked by:** T30 — Periods: list, create, transitions, reopen; T06 — Log import (Excel/CSV preview + commit); T17 — Background recalculation and run tracking; T19 — Approval kernel + leave request; T32 — Manual overrides (minimum set; in practice every write ticket merged by then — run it alone, with all lanes free)

**Lane:** periods (alone)   **Package:** TA-5

**Status:** ready-for-agent

**Read first:** spec §5.1 (Locked), §9.2 (hard delete / lock deferral), §9.3 (known issues), §10 (G16) · notes 02 §D; notes 11 §5 (item 3); notes 12 case G16; notes 03 §0 (this ticket edits guards in every lane) · rules `.claude/rules/40-…`, `50-do-and-dont.mdc` · notes = exploration notes folder (location in the README, Sources)

- [ ] **G16**: approving a request with a date in a locked period is rejected with `TA_PERIOD_LOCKED`.
- [ ] The same code is returned for: manual recalculation entirely inside locked periods, manual override, log add / void / import / push, explanation approval, and schedule assignment or daily-override edits that affect locked dates.
- [ ] One security test per write endpoint of the module, table-driven, proves the block; the table lists every write endpoint merged at the time, and the report names any write ticket not yet merged (it must add the check and its table row itself).
- [ ] Nightly and event-driven runs skip locked periods without failing and are marked as skipped.
- [ ] The lock is checked in the service layer through T30's single check and re-checked inside the write transaction; endpoint permission policies are unchanged, so both the permission and the lock hold at endpoint and service level.
- [ ] No UI beyond a readable message for the lock error at the places that can raise it; those messages are checked at 1280×540 and 375×812 and in dark mode.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
