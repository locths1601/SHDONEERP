# T08: Devices and device push API

**What to build:** HR registers attendance devices and issues an API key that is shown once; a machine or middleware then pushes logs with that key and they appear in the log list.

**Blocked by:** T05 — Log list, manual add, void

**Lane:** logs   **Package:** TA-2

**Status:** done — 6d6d365

**Read first:** notes 02 §A (devices); notes 01 §13 (anonymous / machine endpoints); notes 04 (Q-PERM-1) · spec §3.3 (TA-DEC-05) · rules `.claude/rules/40-…`, `25-…` · notes = exploration notes folder (location in the README, Sources)

- [x] Only a hash of the key is stored; regenerating invalidates the old key; an inactive device is refused.
- [x] A push accepts a batch, maps machine codes like the import, is idempotent on (device, employee, minute) and returns accepted and rejected counts.
- [x] A wrong or missing key gets a 401 without detail; no user session is required; no other endpoint becomes anonymous (test).
- [x] Device management is enforced by the endpoint policy AND a service-level check per legal entity; security tests show 403 without the permission.
- [ ] Devices are managed with the log create permission — default applied and marked `TBD – default applied` in the spec status section (Q-PERM-1). — default applied and marked in Result below and in code; the spec status section is not edited by implementers (IMPLEMENTER §2): needs coordinator.
- [x] The device's last-seen time is updated; pushes raise the same "log changed" event as T05.
- [x] Tests written first: key hashing and rotation, push idempotency, key rejection.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist. — needs UI verifier (six states exist and are unit-tested).
- [x] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.

## Result

- **Backend (19fc6ba):** entity `TaDevice` (`Ta_Devices`; key hash in property `TokenHash`, column `ApiKeyHash`, so the audit interceptor masks it), `TaAttendanceLog.CreateFromDevice` (source `Device`, raises the change event, EF save). `TaDevicesController` (`api/v1/ta/logs/devices`: list `ta.log.view`; create / update / `regenerate-key` / `status` `ta.log.create`) → `TaLogsDeviceService` (re-checks the device's legal entity). `TaDevicePushController.Push` (`POST api/v1/ta/logs/device-push`) is `[AllowAnonymous]` + `TaDeviceKeyAuthorizationFilter`: header `X-Device-Key`, key `shdta_` + 32 random bytes, stored as SHA-256 only, looked up by hash; missing / unknown / rotated / inactive key → the same 401 body, no detail. Listed in the guard's new `AnonymousByDesign` list (every other anonymous action now listed with a reason; a stale or unlisted entry fails).
- **Push:** `TaLogsDevicePushService` reuses the import's code lookup (`TaLogsEmployeeCodeLookup`) and row evaluator; duplicates (device re-push or race on the T06 index) are counted, not errors; returns accepted / rejected counts + up to 100 skipped rows. Last-seen saved separately (throttled to 1 min) so it never fails a push.
- **SQL:** 0149 `UX_Ta_Devices_ApiKeyHash` + `sp_Ta_Device_GetPaged` (scope `ta.log.view`, no hash returned). **0150 unused — returned.**
- **Frontend (6d6d365):** tab `devices` on `/ta/logs` (`DevicesTab`, `DeviceDrawer`, `DeviceKeyDialog`); key shown once in component state only (mutations `gcTime: 0`, reset after reading), gone on close.
- **TBD – default applied:** Q-PERM-1 (devices managed with `ta.log.create`, listed with `ta.log.view`). Chosen here: ≤ 1,000 logs and 1 MB per push; time is ISO local time of the legal entity (or with an offset, converted); revoking = deactivate or regenerate (no separate revoke endpoint); legal entity fixed after creation; device logs have no creating user.
- **Unverified:** browser check (box 8); a real machine / middleware pushing against a running API.
