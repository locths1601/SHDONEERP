# T08: Devices and device push API

**What to build:** HR registers attendance devices and issues an API key that is shown once; a machine or middleware then pushes logs with that key and they appear in the log list.

**Blocked by:** T05 — Log list, manual add, void

**Lane:** logs   **Package:** TA-2

**Status:** ready-for-agent

**Read first:** notes 02 §A (devices); notes 01 §13 (anonymous / machine endpoints); notes 04 (Q-PERM-1) · spec §3.3 (TA-DEC-05) · rules `.claude/rules/40-…`, `25-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] Only a hash of the key is stored; regenerating invalidates the old key; an inactive device is refused.
- [ ] A push accepts a batch, maps machine codes like the import, is idempotent on (device, employee, minute) and returns accepted and rejected counts.
- [ ] A wrong or missing key gets a 401 without detail; no user session is required; no other endpoint becomes anonymous (test).
- [ ] Device management is enforced by the endpoint policy AND a service-level check per legal entity; security tests show 403 without the permission.
- [ ] Devices are managed with the log create permission — default applied and marked `TBD – default applied` in the spec status section (Q-PERM-1).
- [ ] The device's last-seen time is updated; pushes raise the same "log changed" event as T05.
- [ ] Tests written first: key hashing and rotation, push idempotency, key rejection.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
