# T07: Web check-in and "Công của tôi" shell

**What to build:** An employee opens "Công của tôi", sees today's schedule and their own logs, and presses check-in. The page becomes the host for the later personal tabs (requests, balance, confirmation).

**Blocked by:** T05 — Log list, manual add, void

**Lane:** logs   **Package:** TA-2

**Status:** ready-for-agent

**Read first:** notes 01 §9 (self-service pattern); notes 02 §A; notes 04 (Q-WEB) · spec §6 (self-service) · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] The employee is always derived from the signed-in user; no request field can target another employee (security test).
- [ ] Check-in is refused with a clear message when the profile does not allow web check-in or the user has no employee record.
- [ ] The log is stored with the web source, server time converted to the legal entity's local time; a second press inside the same minute is rejected.
- [ ] No restriction beyond the per-employee switch (no office-network or IP list) — default applied and marked `TBD – default applied` in the spec status section (Q-WEB).
- [ ] No TA permission is needed; the endpoint requires a signed-in user AND the service enforces "own employee only" and the profile switch — tests at both levels.
- [ ] The check-in raises the same "log changed" event as T05.
- [ ] Tests written first for the service rules and the page.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. The page is fully usable at 375×812.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
