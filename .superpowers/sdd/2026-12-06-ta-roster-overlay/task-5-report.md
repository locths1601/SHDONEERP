# Task 5 report: roster view modes, request markers, per-mode cells and legend

Branch `ta/RO5`, cut from `feature/ta-core@87c2f16`. The worktree started at `639a776`, which does not contain 87c2f16, so the branch was created from `feature/ta-core`. Bootstrapped with lane DB `ShdOneErp_Lane_RO5`.

## What was implemented

- **Types** (`types.ts`):
  - `TaRosterDay.requiredMinutes: number`
  - `TaRosterRequestType`, `TaRosterRequest` (camelCase of `TaRosterRequestDto`, with `rowVersionBase64` and no `rowVersion`), `TaRosterRequestsQuery`
  - `TaRosterSummaryQuery = Omit<TaRosterQuery, sort/paging>`, plus `TaRosterSummaryDay`, `TaRosterShiftCount` and `TaRosterSummary`
- **Service:** `getRosterRequests` and `getRosterSummary`. Both pass the ids through the existing `employeeIdsQuery`.
- **Hooks:**
  - `useTaRosterRequests(q, enabled)`: key `[...TA_SCHEDULE_QUERY_KEY,'roster-requests',q]`; enabled only with at least one id.
  - `useTaRosterSummary(q, enabled)`: key `[...,'roster-summary',q]`.
  - Both use `keepPreviousData`, and both sit under the schedule root key, so every schedule mutation refreshes them.
- **`utils/rosterOverlay.ts`:**
  - Everything in the brief: `RosterMode`, `ROSTER_MODE_OPTIONS` (verbatim labels and short labels), `ROSTER_MODE_STORAGE_KEY`, `parseRosterMode`, `resolveRosterMode`, `rosterRequestKey` (date part only, id lowercased), `groupRosterRequests`, `rosterDayHours`, `rosterDayMarkers`, `RosterMarker`, `formatHoursShort`.
  - `rosterDayHours` mirrors 0183: R = required; A = MIN(R, Σ approved leave); P = Σ pending leave. A holiday, or R ≤ 0, gives 0/0. Otherwise planned = R − A and at risk = MIN(planned, P). Mission, OT and late/early never count.
  - Helpers added: `rosterDayDots` (one dot per kind for narrow cells), `rosterMarker`, `rosterModeRequests`, `rosterOtAmount`, `rosterRequestClockRange`, `describeRosterRequests` (full text for aria-label and tooltip, including the "+N" part), `ROSTER_KIND_LABELS`, `ROSTER_STATUS_LABELS`, `ROSTER_OT_COMPENSATION_LABELS`.
  - Marker labels: `Phép` / `Phép AM|PM` / `Phép 2h`, `CT`, `OT 2h`, `Trễ` / `Sớm` / `Trễ/sớm`.
  - Titles: `<leaveTypeName ?? 'Nghỉ phép'> · <cả ngày | nửa ngày (buổi chiều) | 2h (08:00–10:00)> · <Đã duyệt|Chờ duyệt>`, and similar for the other kinds.
  - In `leave` mode the label shows the leave type name when the server sent one (spec §6.4 "loại nếu được xem"). In `overview` the type name is only in the title.
- **`components/RosterMarkers.tsx`:** `RosterMarkerChip` (week), `RosterMarkerDot` (2 weeks / month), `RosterMarkerRow` ("+N") and `RosterMarkerSwatch` (legend). Every marker carries `data-roster-marker`, `data-kind`, `data-pending` and a `title`.
- **`RosterGrid`:**
  - New props `mode` and `requestsByKey`.
  - `shifts`: identical to before.
  - `overview` / `leave`: the shift cell's main line is unchanged. When the day has requests, the second line holds the markers instead of the shift time range (the range stays in the aria-label/tooltip). Rule 25 §6: one main label plus one data sub-line.
  - `ot`: line 1 is the shift chip plus the OT time range or hours (dashed if pending, "+N" for more OTs); line 2 is "Trả lương / Nghỉ bù" plus `RequestStatusBadge` (imported via the `requests` public index; boundaries test passes). Narrow cells show the chip plus the hours marker.
  - `hours`: "8h" plus "có thể −2h" (narrow cells: "−2h"). Holiday shows "Lễ". A non-required day shows "0h" muted with `data-muted="true"`. Not employed and unassigned cells look as before.
  - Cell aria-label and Excel tooltip get the full request lines or the planned-hours line. `rosterDayCellTooltip` gained an optional `extra` lines parameter.
- **`RosterLegend`:**
  - New required prop `mode`, and optional `notice`.
  - `overview`: shift chips, base marks, Phép / Công tác / OT / Trễ/sớm, and Đã duyệt (solid) / Chờ duyệt (dashed).
  - `leave`: Phép and Công tác plus solid/dashed.
  - `ot`: OT solid/dashed plus "Trả lương / Nghỉ bù".
  - `hours`: no shift chips; Giờ kế hoạch, có thể −, Lễ, 0h.
  - `shifts`: as before.
- **`RosterTab`:**
  - **Mode selection:** mode is resolved URL `mode=` → stored → `overview`. The stored value is read once into state, so choosing `overview` also works when the URL had no `mode`. Choosing a mode writes localStorage (write errors are swallowed) and the URL; `overview` removes `mode=`.
  - **Mode control:** first item in the toolbar's scroll area. `ChoiceButtons` with short labels from `2xl:`, `CustomSelect size="sm"` (w-40, full labels) below `2xl`. A wrapper tooltip names the full mode.
  - **Requests query:** uses the ids of the employees on the page and the current range. It is enabled only when the mode is not `shifts` and the roster is not showing placeholder data, so ids from the old page are never sent with a new range.
  - **Requests error:** an amber alert in the legend row ("Không tải được đơn nghỉ / OT của trang" plus a Thử lại link `Button`). The grid stays usable.
  - **Unchanged:** header buttons ("Đổi ca hàng loạt", "Nhập từ Excel") in every mode (R8'). The cell popover with "Đổi ca ngày này" and the grid-entry/bulk drawer work exactly as today. The popover opens in every mode for now; Task 7 replaces it with the drawer.
- `useTaRosterSummary` exists but is not used yet (Task 6).

## Tests

- `__tests__/rosterOverlay.test.ts` (11): all Step 1 cases plus extras: `2h05` formatting, at-risk capped at planned, mode filters, grouping key.
- `__tests__/RosterModes.test.tsx` (16): all 12 Step 2 tests, plus:
  - `mode_from_storage_when_url_has_none`
  - `month_cells_use_one_dot_per_kind`
  - `header_buttons_stay_in_every_mode`
  - `requests_error_keeps_grid_and_offers_retry`
- `__tests__/RosterTab.test.tsx`: only added the two stubs in `beforeEach` and `requiredMinutes` in the `day()` fixture; no assertion changed. All 11 still pass, so the default `overview` mode with no requests renders exactly like the old roster.
- Fixtures `gridEntry*.test.ts`, `OverrideGridEntry*.test.tsx` and `roster.test.ts` got `requiredMinutes: 0`. This is needed for `tsc`, because the field is required; no assertion changed.

### TDD evidence

RED (`npx vitest run src/features/ta/schedule`, from `frontend/`, before the implementation):
```
 FAIL  src/features/ta/schedule/__tests__/RosterModes.test.tsx
Error: Failed to resolve import "../utils/rosterOverlay" from "src/features/ta/schedule/__tests__/RosterModes.test.tsx". Does the file exist?
 FAIL  src/features/ta/schedule/__tests__/rosterOverlay.test.ts
 Test Files  2 failed | 11 passed (13)
      Tests  123 passed (123)
```
GREEN (same command):
```
 ✓ src/features/ta/schedule/__tests__/RosterModes.test.tsx (16 tests)
 ✓ src/features/ta/schedule/__tests__/RosterTab.test.tsx (11 tests)
 ✓ src/features/ta/schedule/__tests__/rosterOverlay.test.ts (11 tests)
 Test Files  13 passed (13)
      Tests  150 passed (150)
```
- `npx vitest run src/features/ta`: 64 files, 731 tests passed. This includes `boundaries.test.ts`.
- `check.ps1 -Frontend`: PASS. Typecheck passed; unit tests 1571 passed, 0 failed.

## Files changed

- New:
  - `frontend/src/features/ta/schedule/utils/rosterOverlay.ts`
  - `components/RosterMarkers.tsx`
  - `__tests__/rosterOverlay.test.ts`
  - `__tests__/RosterModes.test.tsx`
- Modified:
  - `types.ts`, `services/taScheduleService.ts`, `hooks/useTaSchedule.ts`
  - `components/RosterTab.tsx`, `components/RosterGrid.tsx`, `components/RosterParts.tsx` (`RosterLegend`)
  - `utils/roster.ts` (optional tooltip lines)
  - Test fixtures (see above)

## Design calls

- **Markers:**
  - Week cells use a 16px-high chip with a kind-coloured border. Colours: Leave blue, Mission violet, OT orange, Late/early teal. They avoid the holiday rose, unassigned amber and override-corner amber.
  - Approved markers are solid with a light fill; pending markers are dashed with a transparent fill.
  - 2-week and month cells show the shift chip, then a row of 7px dots, one per kind (at most 3, then "+N"). A filled dot means approved; a hollow dashed ring means that kind still has a pending request. The text is in each dot's `title` and in the cell's aria-label.
  - Fits the 30px month cell (18px chip + 7px dot row).
- **Breakpoint:** `2xl` as in the brief. Below it the mode is a 160px `CustomSelect`. Task 8 can lower the breakpoint if the 1440 check shows room.
- **Pending dot style:** a dot is dashed if any request of that kind is pending (it draws attention); the tooltip lists every request.
- **No markers in `shifts` and `hours`:** the requests API is not called in `shifts`.
- **OT cell, multiple OTs on one day:** shows the first OT plus "+N"; the full list is in the tooltip.

## Self-review

- Diff checked; no `any` in production code, no hard-coded heights, toolbar has no `flex-wrap`, the mode control is the first child of the scroll area, and controls use `size="sm"`.
- Statuses use `RequestStatusBadge`, which wraps `StatusBadge`.
- Fixed during the review:
  - A stale `useMemo` would not have switched back to `overview` when the URL had no `mode`; replaced with state.
  - A raw `<button>` became `Button variant="link"`.

## Concerns

- `requiredMinutes` is now a required field in `TaRosterDay`, so six existing test fixtures got `requiredMinutes: 0` (fixture data only, assertions unchanged).
- The toolbar gains about 168px below `2xl`. It already scrolls horizontally at 1280, so this needs the browser check in Task 8.
- The per-person total column is unchanged in every mode (Task 6).
