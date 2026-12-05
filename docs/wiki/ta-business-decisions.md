# TA — Product Owner decisions on attendance rules

Dated decisions by the owner. The spec (`docs/hrm/TA_CORE_SPEC_V1.md` §11) holds TA-DEC-01…10 of 2026-12-03;
this page records what was decided afterwards and where it was applied. Question tags (A#, Q-…) refer to
`ta-core/notes/11-engine-design.md` §7 and `04-open-questions.md`.

## 2026-12-05

- **Shift time range excludes OT periods.** "Giờ ca" shows 08:00–17:30 for a shift with an OT period to 20:00.
  Applied in migration `20261205_0101` (`22e117b`).
- **Org-unit schedules inherit down the tree; nearest ancestor wins.** Tier order: daily override > employee >
  org unit > branch > legal entity > global. Applied in `fn_Ta_ResolveSchedule` (`22e117b`).
- **Công lễ.** A holiday whose scheduled shift defines hours or work-days still earns the shift's work credit; a
  holiday on a scheduled day off earns none. Applied to roster and calendar totals (`holidayShiftCards`, `22e117b`);
  the engine must apply the same.
- **A1 — time inside an OT period without approved OT is NOT working time.** Golden G1 = 480 minutes, as the spec
  says; the legacy engine gave 485.
- **Q-HOL-1 / A5 — working on a holiday that has a shift:** the employee keeps the full công lễ; time worked adds
  no normal work credit and is paid only through an approved OT request at the holiday rate.
- **Q-COMP-1 / A4 — comp-off:** OT taken as comp-off is converted **multiplied by the OT rate** (90 minutes at
  150 % = 135 minutes) and is NOT counted in the payable OT buckets. The owner chose this over the 1 : 1 the
  exploration recommended.
- **A7 — `CardCountIfMissingLog`** applies only when exactly one of check-in / check-out exists. No log at all =
  absent, zero credit.

## Defaults applied without asking (2026-12-05) — revisit if the owner objects

- **A2 / G7** — a gap between the last log and the start of a mission counts as absent/early by the algorithm;
  the spec's "Late/Early 0" holds only when the mission starts at the break end (golden case G7b).
- **Q-OT-2** — OT on a day with no shift yields zero unless HR assigns a shift through a daily shift change,
  consistent with decision D12 in the survey.
- **A19** — nightly and event-driven runs need a real service user with the timecard permission; the engine
  procedure stays fail-closed on a NULL user.
- **Q-CORE** — no reference run of the legacy engine exists; parity is recorded as NOT_VERIFIED and the golden
  tests are the proof until the owner supplies data.

- **T23 (mission), applied 2026-12-05 by the implementer, see ticket 23 `## Result`** — Day and MultiDay
  missions follow the shift as it stands that day, HalfDay and Hour missions keep their saved times; a Saturday
  mission without a daily shift change counts nothing (D12); a mission on a holiday or optional day is ignored, as
  leave is. The holiday rule was the implementer's own call and changes pay: ask the owner.

- **T25 (OT), applied 2026-12-05 by the implementer, see ticket 25 `## Result`** — an attendance-exempt employee
  gets no OT even with an approved request (A15); when approved OT overlaps, the older request keeps the shared
  minutes and an auto-approve period comes last; workday night OT stays at the period's own level (Q-OT-1 / A6).
  A15 changes pay: ask the owner.

- **T08 (devices), applied 2026-12-05, see ticket 08 `## Result`** — Q-PERM-1: devices managed with
  `ta.log.create`, listed with `ta.log.view`; at most 1000 logs and 1 MB per push; a device's legal entity is fixed
  at creation.

- **T32 (overrides), applied 2026-12-05, see ticket 32 `## Result`** — the recognised working value follows the
  overridden components unless it is overridden itself; minutes 0–1440, cards 0–10 with 3 decimals; removing an
  override needs no reason.

- **T28 (explanation), applied 2026-12-05, see ticket 28 `## Result`** — no explanation for future dates; the
  employee cannot cancel an approved explanation, HR can; "needs explanation" days pre-fill as missing both in
  and out.

- **T33 (nightly job), applied 2026-12-05, see ticket 33 `## Result`** — Q-PERIOD-1: days in no period are
  calculated; inactive legal entities or ones without employees get no run; a missed 02:00 run is caught up the
  same day when the server starts.

- **T09 (log export), applied 2026-12-05, see ticket 09 `## Result`** — at most 20,000 rows per export, refused
  above with `EXPORT_TOO_LARGE` (never truncated); both dates required; fixed order employee code, log time.

- **T34 (confirmation), applied 2026-12-05, see ticket 34 `## Result`** — Q-CONF-1: employees without a login are
  auto-confirmed at the due date; due date = today + ConfirmationDays (3 if unset); one answer per employee; when
  HR moves the period on, remaining pending rows are auto-confirmed (an open dispute still blocks).

- **T27 (late/early), applied 2026-12-05, see ticket 27 `## Result`** — reason required only for "Other"; at most
  366 days per request; overlapping approved requests add up; a day with no late/early rule gets the request
  minutes alone; holidays unaffected; past dates and cancelling as for leave (Q-LEAVE-1). Q-PERM-2: every TA
  request type's migration grants `hrm.employee.view` to the groups holding that type's permissions.

- **T26 (comp-off ledger), applied 2026-12-05, see ticket 26 `## Result`** — ledger rounds half-up, a missing rate
  counts 1:1; Q-COMP-2: a comp-off leave request the ledger cannot cover is blocked, pending and approved-but-
  unposted requests reserve minutes; expiry warned 30 days ahead, used FIFO by expiry date; HR adjustments may take
  the balance negative.

- **T29 (conditional levels), applied 2026-12-05, see ticket 29 `## Result`** — Q-APPR-2: ships with no rule; a level
  without an approver, or whose approver is the requester, falls to HR; each level needs a different decider;
  thresholds are strictly "above"; the OT month uses T24's month-to-date window.

- **T31 (lock), applied 2026-12-05, see ticket 31 `## Result`** — a log counts on its calendar date; on a locked date
  requests cannot be created, submitted, approved or have an approved one cancelled, but reject and cancelling a
  draft or pending one still work; a Global schedule assignment is checked against every legal entity; one locked
  day refuses a whole bulk edit or import; comp-off adjustments dated in a locked period are refused.

- **T38 (segregation of duties), applied 2026-12-05, see ticket 38 `## Result`** — a member of a unit, or whoever
  decided an earlier level, cannot decide that unit's timecard (it goes to the next head or HR); HR paths refuse
  manual logs or overrides on the user's own record; the schedule-day read returns days only to the owner or to a
  user who may create leave or mission requests at that legal entity.

## Documents that lag behind these decisions (2026-12-05, ticket publisher's report)

- Spec §10 (G9) and notes 12 (G9, AP4) and notes 04 still said comp-off +90; tickets T25/T26 use +135. 2026-12-05: spec §10 G9 fixed to +135; spec §9.4–9.7 now list every default applied by the build
  (notes 12 and 04 live outside the repo and were not changed).
- Notes 04 Q-OT-1 and notes 11 A6 disagree on workday night OT; tickets follow A6.

## Still open (2026-12-05)

- **Q-HOL-2 vs A23** — is an employee on unpaid or social-insurance leave covering a holiday still entitled to
  công lễ? Pay-affecting, unanswered.

- **Q-UNIT-1** — org-unit level at which a period's timecards are approved (needed by the period-approval ticket).
- Remaining "safe" defaults listed in `04-open-questions.md` are applied as `TBD – default applied`.
