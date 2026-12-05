# T11: Engine walking skeleton: recalculate one employee end to end

**What to build:** HR picks an employee and a date range on the timecard screen, presses "Tính lại" and sees the day rows. The engine covers employee and date context, schedule and shift periods, active logs paired first-in / last-out, working versus absent minutes and the ratio card count; the application stores the result and records the run.

**Blocked by:** T01 — Prefactor: backend TA composition seams; T02 — Prefactor: frontend TA composition seams; T03 — Prefactor: SP executor table parameters + per-call timeout, GUID list type; E01 — Test and lane isolation with one check command; E02 — SPA token refresh and dev-only agent account

**Lane:** engine-sql + timecard   **Package:** TA-3

**Status:** ready-for-agent

**Read first:** spec `docs/hrm/TA_CORE_SPEC_V1.md` §2, §4, §10; ADR-013 in `docs/10_ADR.md` · notes 10 (phases 1, 2, 4, 5, 6, 8, save); notes 11 §2 (contract), §3 (P0–P2, P4–P6, card count), §4 (output columns), §5 (wrapper), §6 (X1–X25), §7 (A1, A13, A14, A18, A19, A31); notes 12 §0–§2 and cases G1, G11a, G11b, G18, G18b, G19, E1–E3, AP1–AP3; notes 01 §0 (legacy source copy), §10, §12; notes 02 §B, §E (S2); notes 04 (Q-CORE) · wiki: `docs/wiki/ta-business-decisions.md` (A1, Q-CORE), `docs/wiki/migration-ledger.md` · rules `.claude/rules/10-…`, `15-…`, `25-…`, `40-…` · notes = exploration notes folder (location in the README, Sources)

- [ ] The engine is read-only (temporary tables only), takes the spec parameters, rejects ranges over 62 days and is structured as one orchestrator plus one procedure per phase — binding for every later engine ticket.
- [ ] Owner decision A1: time inside an OT period without approved OT is not working time. **G1** gives Working 480, Late 0, card 1, OT 0 (not the legacy engine's 485); raw logged minutes are still reported.
- [ ] A golden harness with the shared fixture exists and these cases pass: **G1, G11a, G11b, G18, G18b, G19**.
- [ ] Employment and schedule edges pass: **E1, E2, E3** (before joining / after leaving / no schedule produce no working day).
- [ ] The application writes results by upsert on (employee, date), revives soft-deleted rows, never touches overrides and records a run with trigger Manual, counts, duration and error: **AP1, AP2, AP3**.
- [ ] Recalculating needs the timecard manage permission and reading the timecard view permission, each enforced by the endpoint policy AND a service-level check, fail-closed per legal entity; the engine itself returns nothing for a missing user or an out-of-scope legal entity. Security tests cover all three.
- [ ] The spec status section records "CORE parity: NOT_VERIFIED": no reference run of the legacy engine exists and the golden tests are the proof (Q-CORE default applied and marked `TBD – default applied`).
- [ ] A golden whose expected value looks wrong is reported to the coordinator, never edited to fit: the values were derived by hand and had not been run.
- [ ] Database changes arrive in new idempotent migrations whose numbers are handed out by the coordinator (migration ledger); no applied migration is edited.
- [ ] UI checked in a browser per rule 25, signed in with the dev-only agent account: no page-level horizontal scroll at 1440×800, 1280×540, 900×600 and 375×812, at least five grid rows visible at 1280×540, dark mode readable (theme restored afterwards); the six UI states of rule 20 exist.
- [ ] The check command from E01 is green on the lane's own database: build 0 errors, no database test skipped, schema drift guard passing.
