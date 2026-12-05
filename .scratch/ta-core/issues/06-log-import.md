# T06: Log import (Excel/CSV preview + commit)

**What to build:** HR downloads a template, uploads a device export, sees a result per row (matched employee, duplicate, unknown code, outside employment), then commits; a batch history lists past imports.

**Blocked by:** T05 — Log list, manual add, void

**Lane:** logs   **Package:** TA-2

**Status:** ready-for-agent

**Read first:** notes 01 §1 (import with preview + commit); notes 02 §A (import batches, logs); notes 04 (Q-IMPORT) · spec §3.3 · rules `.claude/rules/20-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] Preview writes nothing; commit writes one batch row plus logs with the import source linked to the batch.
- [ ] The employee is matched by machine code within the chosen legal entity; unknown codes and duplicates are reported per row and skipped, not fatal.
- [ ] The file layout is the system template (xlsx/csv, machine code and date-time per row); vendor layouts come later — default applied and marked `TBD – default applied` in the spec status section (Q-IMPORT).
- [ ] The import permission is independent of the other log permissions and enforced by the endpoint policy, a service-level check per legal entity and a UI gate; security test: other log permissions but no import → 403.
- [ ] Row and file-size limits are enforced with the standard error codes; committing the same file again creates no duplicate logs.
- [ ] Committed logs raise the same "log changed" event as T05.
- [ ] Tests written first: unit tests for the row evaluator and one end-to-end test parse → preview → commit.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
