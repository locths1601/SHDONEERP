# TA core — ticket graph

Published 2026-12-05 on `feature/ta-core`. 40 tickets: three environment tickets (E01–E03) and the 37 tracer-bullet
tickets T01–T37 for packages TA-2 … TA-5 of `docs/hrm/TA_CORE_SPEC_V1.md`. One file per ticket in `issues/`
(`E0N-slug.md`, and `NN-slug.md` for T-tickets; the numbers are the draft's and other documents refer to them).
Tickets are short on purpose: they say what must work and how it is proven, and point at what to read.

## Sources

- Exploration notes ("notes NN" in the tickets) live outside the repo in
  `C:\Users\LOCLE\.claude\projects\E--MyProject-SHDONEERP\ta-core\notes\`: `01-codebase-map`, `02-schema-ta`,
  `03-ticket-graph` (the draft of this graph), `04-open-questions`, `10-legacy-engine`, `11-engine-design`,
  `12-golden-tests`, `20-environment-audit`, plus the legacy source copy in `legacy-src/`.
- Spec `docs/hrm/TA_CORE_SPEC_V1.md`; its status sections (§9.x) are where defaults are marked `TBD – default applied`.
- Wiki `docs/wiki/` — owner decisions (`ta-business-decisions.md`), playbook, migration ledger, environment gaps.
- Binding rules `.claude/rules/*.md` (renamed from `*.mdc` on 2026-12-05; read the ones a ticket names).

## How to take a ticket

1. Take a ticket only when its status is `ready-for-agent`, every "Blocked by" ticket is `done`, and its lane is free; the coordinator dispatches it and hands out migration numbers (`docs/wiki/migration-ledger.md`).
2. In your own branch, set `**Status:** in-progress` in the ticket file, then read everything under "Read first" before writing code.
3. Work test-first; tick a `- [ ]` box only when a test or a recorded check proves it. Criteria are not edited — a criterion that looks wrong is reported to the coordinator.
4. When every box is ticked and the check command is green, set `**Status:** done (<hash of the last implementation commit>)` in a final commit on the same branch.
5. Status values are `ready-for-agent` → `in-progress` → `done (<commit>)`. Touch only your own ticket file; the coordinator updates the table below when the branch is merged.

## Graph

| Id | Title | Package | Lane | Blocked by | Status |
|---|---|---|---|---|---|
| [E01](issues/E01-test-lane-isolation-check-command.md) | Test and lane isolation with one check command | env | env | — | done `fdd6c1e` |
| [E02](issues/E02-spa-token-refresh-agent-account.md) | SPA token refresh and dev-only agent account | env | env | — | done `0632f71` |
| [E03](issues/E03-guardrails-agent-docs-guard-tests.md) | Guardrails: agent pointers, coding standards, guard tests, pre-commit check | env | env | E01, E02 | done `f80cf77` |
| [E04](issues/E04-check-fails-fast-on-stale-lane-db.md) | check.ps1 fails fast on a stale lane database | env | env | E01 | done `289f731` |
| [E05](issues/E05-frontend-tests-time-out-under-load.md) | Frontend unit tests time out under load | env | env | E01 | done `1f38144` |
| [T01](issues/01-prefactor-backend-ta-composition-seams.md) | Prefactor: backend TA composition seams | pre | all backend | — | done `484b1ab` |
| [T02](issues/02-prefactor-frontend-ta-composition-seams.md) | Prefactor: frontend TA composition seams | pre | all frontend | — | done `713db67` |
| [T03](issues/03-prefactor-sp-executor-table-parameters.md) | Prefactor: SP executor table parameters + per-call timeout, GUID list type | pre | platform | — | done `687c4de` |
| [T04](issues/04-attendance-profiles.md) | Attendance profiles | TA-2 | logs | T01, T02, E01, E02 | done `26b7d65` |
| [T05](issues/05-log-list-manual-add-void.md) | Log list, manual add, void | TA-2 | logs | T04 | done `f3c53a9` |
| [T06](issues/06-log-import.md) | Log import (Excel/CSV preview + commit) | TA-2 | logs | T05 | done `26a4bf8` |
| [T07](issues/07-web-check-in-my-attendance.md) | Web check-in and "Công của tôi" shell | TA-2 | logs | T05 | done `a22046c` |
| [T08](issues/08-devices-device-push-api.md) | Devices and device push API | TA-2 | logs | T05 | done `19fc6ba` |
| [T09](issues/09-log-export.md) | Log export | TA-2 | logs | T05 | done `97fb44c` |
| [T10](issues/10-daily-override-excel-import.md) | Daily-override Excel import | TA-2 | schedule | T01, T02, E01, E02 | done `ced9bcd` |
| [T11](issues/11-engine-walking-skeleton.md) | Engine walking skeleton: recalculate one employee end to end | TA-3 | engine-sql + timecard | T01, T02, T03, E01, E02 | done `02079bd` |
| [T12](issues/12-engine-log-windows-late-early-missing-log.md) | Engine: log windows, late/early, missing log | TA-3 | engine-sql | T11 | done `9f8eb97` |
| [T13](issues/13-engine-card-count-rounding-exemption.md) | Engine: card-count modes, rounding, exemption | TA-3 | engine-sql | T12 | done `915a25a` |
| [T14](issues/14-engine-overnight-night-minutes.md) | Engine: overnight shift and night minutes | TA-3 | engine-sql | T12 | done `f8117b0` |
| [T15](issues/15-engine-holiday-cong-le.md) | Engine: holiday and "công lễ" | TA-3 | engine-sql | T13 | done `73f0881` |
| [T16](issues/16-timecard-grid-day-drawer.md) | Monthly timecard grid and day drawer | TA-3 | timecard | T11 | done `378ba59` |
| [T17](issues/17-background-recalculation-run-tracking.md) | Background recalculation and run tracking | TA-3 | timecard | T11 | done `eb320ca` |
| [T18](issues/18-recalculate-when-logs-change.md) | Recalculate when logs change | TA-3 | timecard | T17, T05 | done `3004b44` |
| [T19](issues/19-approval-kernel-leave-request.md) | Approval kernel + leave request | TA-4 | requests | T01, T02, E01, E02 | done `15f54c4` |
| [T20](issues/20-engine-leave-phase-recalc-on-decision.md) | Engine: leave phase + recalculation on decision | TA-4 | engine-sql | T19, T12, T17 | done `cdf1b44` |
| [T21](issues/21-leave-balance-mvp.md) | Leave balance MVP | TA-4 | balance | T19 | done `91fa849` |
| [T22](issues/22-mission-request.md) | Mission request | TA-4 | requests | T19 | done `4eb1808` |
| [T23](issues/23-engine-mission-overlay.md) | Engine: mission overlay | TA-4 | engine-sql | T22, T20 | done `4785245` |
| [T24](issues/24-ot-request.md) | OT request | TA-4 | requests | T19 | done `762b2e9` |
| [T25](issues/25-engine-ot-phase.md) | Engine: OT phase | TA-4 | engine-sql | T24, T23, T14, T15 | done `a43fb49` |
| [T26](issues/26-comp-off-ledger.md) | Comp-off ledger | TA-4 | balance | T25, T21 | done `4844082` |
| [T27](issues/27-late-early-request-engine-threshold.md) | Late/early request + threshold shift in engine | TA-4 | requests + engine-sql | T19, T20 | done `3a35423` |
| [T28](issues/28-attendance-explanation-to-logs.md) | Attendance explanation → logs | TA-4 | requests | T19, T18 | done `8615090` (link placed by T28b) |
| [T28b](issues/28b-explanation-link-placement.md) | Place the explanation link | TA-4 | logs + timecard | T28, T09, T33 | done `ede8c77` |
| [T29](issues/29-conditional-extra-approval-levels.md) | Conditional extra approval levels | TA-4 | requests | T22, T24 | done `ee5d53a` |
| [T30](issues/30-periods-list-create-transitions-reopen.md) | Periods: list, create, transitions, reopen | TA-5 | periods | T16 | done `0f388d0` |
| [T31](issues/31-period-lock-enforcement.md) | Period lock enforcement across the module | TA-5 | periods (alone) | T30, T06, T17, T19, T32 + every write ticket merged by then | done `4c0dfee`; in-transaction re-check only for timecard writes |
| [T32](issues/32-manual-overrides.md) | Manual overrides | TA-5 | timecard | T16 | done `9078f2b` |
| [T33](issues/33-nightly-calculation-job.md) | Nightly calculation job | TA-5 | timecard | T17, T30 | done `0598e4b` |
| [T34](issues/34-employee-confirmation-auto-confirm.md) | Employee confirmation and auto-confirm | TA-5 | periods | T30, T07 | done `290708c` |
| [T35](issues/35-unit-approval-of-period.md) | Unit approval of the period | TA-5 | periods | T30, T19, T17 | implemented `659686b`; done when the owner answers Q-UNIT-1 |
| [T36](issues/36-excel-export-payroll-feed.md) | Excel export and payroll feed | TA-5 | timecard | T30, T32 | done `2613a69` |
| [T36b](issues/36b-numeric-cells-in-ta-excel-exports.md) | Numbers as numeric cells in TA Excel exports | TA-5 | timecard | T09, T36 | done `225557b` |
| [T37](issues/37-schedule-hardening.md) | Schedule hardening (overlap race, bulk chunking) | TA-5 | schedule | T01, E01 | done `93f4784` |
| [T38](issues/38-ta-hardening-after-review.md) | TA hardening after the branch security review | TA-5 | several (alone) | T31, T35, T32, T05 | ready-for-agent |

**Frontier on 2026-12-05 after E01, E02, T01, T02, T03: T04, T10, T11, T19, T37, E03.**

Gating by the environment tickets follows the audit (`20-environment-audit`, "BEFORE" = must be done before more
feature work). E01 (isolation, one check command) gates every feature ticket: it is listed on the tickets whose other
blockers are only prefactors (T04, T10, T11, T19, T37) and reaches the rest through them. E02 (token refresh, agent
account) gates the tickets that need a browser check, the same way (T04, T10, T11, T19). E03 gates nothing: the audit
ranks rule loading BEFORE and the guards FOLLOW, so start it as soon as E01 and E02 are merged, next to feature work;
until then every ticket names the rule files to read. Prefactors T01–T03 are not gated.

## Lanes

One ticket per lane at a time; different lanes run in parallel.

| Lane | Owns | Tickets |
|---|---|---|
| `env` | test support, check and database scripts, SPA auth client, dev account seed, agent docs, guard tests, hook | E01, E02, E03 |
| `all backend` / `all frontend` / `platform` | the prefactors: TA composition seams, SP executor | T01 / T02 / T03 |
| `logs` | profiles, logs, import, check-in, devices | T04–T09 |
| `schedule` | existing schedule area | T10, T37 |
| `engine-sql` | engine procedures + golden tests | T11*, T12, T13, T14, T15, T20, T23, T25, T27* |
| `timecard` | calc service, runs, grid, overrides, export | T11*, T16, T17, T18, T32, T33, T36 |
| `requests` | approval kernel + 5 request types | T19, T22, T24, T27*, T28, T29 |
| `balance` | entitlements, comp-off | T21, T26 |
| `periods` | periods, confirmation, unit approval, lock guard | T30, T31, T34, T35 |

`*` = touches two lanes; both must be free. E01 and E02 own disjoint files and run in parallel; E03 runs after both.
`engine-sql` is strictly serial: each engine ticket re-issues its phase procedures in a new migration, so the last
file applied wins. T28 calls the `logs` lane's write service and must not edit its files. T31 edits guards in every
lane: run it alone. Still shared after the prefactors, assigned at dispatch: migration numbers, the dev seed script,
the spec status section.

## Waves

A valid schedule with maximum parallelism that respects blockers and lanes (lowest id first inside a lane):

1. E01 ∥ E02 ∥ T01 ∥ T02 ∥ T03
2. E03 ∥ T04 ∥ T10 ∥ T11 ∥ T19
3. T05 ∥ T12 ∥ T16 ∥ T21 ∥ T22 ∥ T37
4. T06 ∥ T13 ∥ T17 ∥ T24 ∥ T30
5. T07 ∥ T14 ∥ T18 ∥ T29 ∥ T35
6. T08 ∥ T15 ∥ T28 ∥ T32 ∥ T34
7. T09 ∥ T20 ∥ T33
8. T23 ∥ T36
9. T25
10. T26 ∥ T27
11. T31

T31 is placed last on purpose: it guards every write endpoint that exists when it runs, and a write ticket merged
after it must add the lock check and its row in the table-driven test itself.

## Golden cases — who owns which

Case ids are those of `12-golden-tests` (94 cases). Expected values were derived by hand and had not been run when
the tickets were published: a mismatch is reported, not "fixed" in the expectation.

| Ticket | Cases |
|---|---|
| T11 | G1, G11a, G11b, G18, G18b, G19, E1–E3, AP1–AP3 |
| T12 | G2, G4 (= M1), M2–M6, O1–O3, LE1, LE2, Z1 |
| T13 | C-RATIO, C-HSF, C-HSR, C-TH, C-PF on scenarios Sa–Se, R1–R3, X1 |
| T14 | G14, N2 |
| T15 | G10 (day and card part), H1, H2, H3, H5 |
| T20 | G5, G6, L1–L5, M7 (+ C-PF-L, H4 when T13 / T15 are already merged) |
| T23 | G7, G7b, G12, G13, L6, MW1 |
| T25 | G8, G9 (engine part), G10 (OT part), G15, G15b, G15c, G20, H6, N3, OTB1–OTB3, OTA, OTC, OTD, and C-PF-L, H4 if still open |
| T26 | G9 (ledger part), AP4 |
| T27 | G3 |
| T31 | G16 |
| T32 | G17 |

## Where the tickets differ from the draft and the printed goldens

- **Comp-off (T25, T26).** The owner decided on 2026-12-05 that comp-off OT is multiplied by the OT rate and kept out
  of the payable levels: G9 posts +135, not the +90 printed in spec §10, `12-golden-tests` (G9, AP4) and
  `04-open-questions`. Rounding of fractions and "worked or converted minutes on the day row" were not decided; the
  tickets apply a default and flag it.
- **G7 (T23).** The default recorded on 2026-12-05 keeps the algorithm: the 30 uncovered minutes are absent/early
  (30 / 20). Spec §10 and the draft said "Late/Early 0", which holds only for G7b.
- **Service user (T17).** System-triggered runs need a real user with the timecard permission (A19). T17 creates it
  because T18, T20 and T33 all depend on T17.
- **OT level (T25).** `04-open-questions` (Q-OT-1) and `11-engine-design` (A6) describe the level of night minutes on
  a workday differently; the goldens (N3) follow A6 and so does the ticket, marked TBD.
- **Leave on a holiday (T15, T20).** Q-HOL-2 is unanswered and pay-affecting; `04` and `11` (A23) disagree for unpaid
  and social-insurance leave covering a holiday. The tickets say to report, not to choose.
- **Unit approval (T35).** Q-UNIT-1 is still open; `02-schema-ta` (S13) and `04` suggest different defaults.
- **"Apply on holiday" flag (T15).** The draft kept it as an exception; the engine design ignores it in v1 (A17). The
  ticket follows the engine design, marked TBD.
- **Environment gating.** T04, T10, T11, T19 gain E01 and E02 as blockers, T37 gains E01; nothing else in the draft's
  graph changed.
