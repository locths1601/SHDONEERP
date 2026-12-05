# E02: SPA token refresh and dev-only agent account

**What to build:** A signed-in user keeps working past the lifetime of the access token instead of being thrown to the login page, and an agent can sign in on a local lane by itself with a dedicated dev-only account whose test credentials come from a tracked example file — never the owner's password.

**Blocked by:** None (can start immediately)

**Lane:** env   **Package:** env

**Status:** done — commits `8524ce2`, `bd87734`, `18cc9df`, merged `0632f71` (2026-12-05); session refresh verified in a browser 2026-12-05

**Read first:** notes 20 §2 (causes 1–9; fix a is in scope, fixes b and c are not), §3 (design steps 1–6), "What was not verified" · wiki: `docs/wiki/working-agreement.md` (Credentials and browser), `docs/wiki/environment-gaps.md` (finding 2), `docs/wiki/agent-playbook.md` (Preview servers and UI verification) · rules `.claude/rules/20-frontend-component-rules.mdc`, `30-bug-fix-protocol.mdc`, `40-permission-codes.mdc` · notes = exploration notes folder (location in the README, Sources)

- [ ] With an expired access token and a valid refresh token, the application refreshes once, retries the original request and the user stays on the page.
- [ ] Several requests that hit the expired token at the same time cause exactly one refresh, and all of them are retried.
- [ ] When the refresh itself fails the user is logged out once and sent to the login page; the login and refresh calls are never retried through this path.
- [ ] Frontend tests, written first, cover: expired access with valid refresh, both expired, concurrent expiry.
- [ ] A dev-only seed (a script, not a migration; idempotent) creates one agent account that needs no password change and belongs to a dedicated group holding the permissions UI verification of the TA screens needs — not the administrators group. The seed refuses to run on a database whose name is not on a dev/test allow-list.
- [ ] The account's test credentials exist only in a tracked example config file: nothing is written to local env files, and no credential value appears in chat, tickets, reports or commit messages.
- [ ] A unit test proves that the seeded password hash verifies against the example file's value with the application's own hasher.
- [ ] The seed runs against a named dev/test database with one documented command, and through the seed option of E01's disposable-database command once both tickets are merged.
- [ ] Proved live on a lane: an agent signs in with the account, outlives one token lifetime (shortened by lane configuration if needed) and continues without a login redirect; the report says what was done.
- [ ] Out of scope and left alone: permission denials answered as "unauthorised" instead of "forbidden" (E03 puts a ratchet on them). The token lifetime is not raised as a workaround.
- [ ] The report gives the coordinator the dated lines for the playbook (sign-in procedure) and finding 2.
