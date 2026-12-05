# T34: Employee confirmation and auto-confirm

**What to build:** When HR opens confirmation, each employee confirms the period or disputes specific days on the personal page; HR resolves disputes; silent employees are auto-confirmed after the configured number of days; the period screen shows progress.

**Blocked by:** T30 — Periods: list, create, transitions, reopen; T07 — Web check-in and "Công của tôi" shell

**Lane:** periods   **Package:** TA-5

**Status:** ready-for-agent

**Read first:** notes 02 §D (confirmations), §E (S12); notes 01 §5 (timers); notes 04 (Q-CONF-1) · spec §5.1, TA-DEC-07 · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] Opening confirmation creates one pending row per employee who has day rows and sets the due date.
- [ ] Confirm and dispute act only on the signed-in user's own row; a dispute requires dates and a comment.
- [ ] Auto-confirmation fires once per period after the due date, is audited as automatic and survives a restart (test).
- [ ] Employees without a login account are auto-confirmed at the due date like silent employees — default applied and marked `TBD – default applied` in the spec status section (Q-CONF-1).
- [ ] The period cannot move on while a dispute is unresolved.
- [ ] Self-service needs no TA permission: the endpoint requires a signed-in user AND the service enforces "own row only". Resolving disputes and reading progress need the period manage permission at the endpoint policy AND in the service, per legal entity. Security tests for both.
- [ ] Tests written first: row creation, own-row rule, single auto-confirmation, blocked transition.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. The personal page is fully usable at 375×812.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
