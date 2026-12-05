---
name: erp-ui-qa-audit
description: >-
  Comprehensive UI/UX quality assurance and audit workflow for ERP screens covering the 6 mandatory
  UI states, 4-viewport responsive & short-screen testing, horizontal overflow traps, semantic badge
  and control-size consistency, and enterprise accessibility. Use when reviewing, debugging,
  polishing, or verifying any ERP page before delivery.
---

# ERP UI/UX Quality Assurance & Audit Runbook

## Source of Truth & `.claude/rules` Mapping
Every UI QA pass in this repository MUST audit directly against these authoritative rules (`.claude/rules/*.mdc` always take precedence if updated):
- **`.claude/rules/20-frontend-component-rules.mdc`**: Shared common components, `SideDrawer` 70%/100% scale (no custom width), semantic `StatusBadge`, unified `controlSize.ts` heights & `rounded-md`, `EmployeeNameTag` with employee code (no personal contact info), `FORM_GRID` / `FORM_SECTION` spacing.
- **`.claude/rules/25-ui-ux-experience.mdc`**: All 6 mandatory UI states, ban `window.alert`/`window.confirm`, 2-Row Rule above DataGrids, full-width workspace, 4-viewport matrix (`1280×540`, `1440×800`, `900×600`, `375×812`), `short:` compression & `max-*` Tailwind variants, `absolute`-in-scroll-container check.
- **`.claude/rules/30-bug-fix-protocol.mdc`**: RCA before fixing UI bugs, regression test where applicable, Frontend Quality Gate: `npx tsc --noEmit` (0 errors, no arbitrary `any`), clean build (`npm run build`).
- **`.claude/rules/40-permission-codes.mdc`**: Verify `<Can permission="{module}.{resource}.{action}">` gates and strict independence of `.import`/`.export` from `.manage`.
- **`.claude/rules/50-do-and-dont.mdc`**: Verify real API integration (no fake mock DONE), `rowversion` `409 Conflict` handling, `{ code, message, errors, traceId }` error rendering.
- **`.claude/rules/60-shdoneerp-student-dossier-compliance.mdc`**: When auditing STU-01 / ADM-01 (`Party360` / `AdmissionVisa`), also verify R0 preflight, R3 Frontend & UX, R4 evidence + Git restrictions, and R5 Release Gate.

Run this structured audit whenever finishing a new ERP screen, refactoring layout components, or investigating visual/UX bugs.

## Step 1: Audit the 6 Mandatory UI States
Every data-driven ERP view MUST cleanly render all 6 states:
1. **Loading**: size-matched `Skeleton` or scoped spinner — zero layout shift when data arrives.
2. **Empty**: icon + clear explanation (distinguishing "no records yet" vs "no matches for current filters") + primary CTA (`Create` or `Clear filters`).
3. **Error**: user-friendly message + error `traceId` (if returned) + working **Retry** button.
4. **Success / Data**: proper locale formatting (currency, `dd/MM/yyyy`, `tabular-nums`), truncation with tooltips, semantic `StatusBadge`.
5. **Forbidden (`403`)**: explicit permission-denied view with back/home action — never a blank white screen or infinite spinner.
6. **Conflict (`409`)**: concurrency warning explaining another user updated the record + one-click **Reload latest** action.

## Step 2: Run the 4-Viewport Layout & Overflow Check
Inspect the live screen (via browser tooling or Playwright/DevTools) at all 4 required viewports:
1. `1280×540` (short zoomed laptop — primary failure case)
2. `1440×800` (standard 14" laptop)
3. `900×600` (split-screen / landscape tablet)
4. `375×812` (mobile)

Verify on EVERY viewport:
- **Zero page-level horizontal scroll**: `document.documentElement.scrollWidth <= document.documentElement.clientWidth`.
- **Short-screen usability (`1280×540`)**: DataGrid shows ≥ 5 rows when scrolled to the grid; modal bodies scroll internally (`short:max-h-[96dvh]`); Save/Create buttons remain clickable.
- **Single-row toolbar**: toolbar never wraps into multiple rows; active filter chips stay inline with `+N` overflow.
- **Absolute-in-scroll trap**: verify no `position: absolute` child inside an `overflow-x-auto` container escapes to `<body>` (must have an inner `relative` parent).

## Step 3: Component & Consistency Audit
- Shared common components reused (no duplicate custom modals, drawers, buttons, or tables inside feature folders).
- **DataGrid Utility Completeness (`common/datagrid`)**: Every list/table view uses `BaseDataGrid` (directly or via shared `DataGrid` / `HrmDataTable`) with a unique `gridStorageKey`, exposing:
  1. Column 3-dot header menu (Select column, Auto-fit column / Auto-fit all, Sort A→Z / Z→A, Pin left, Hide column, Quick column filter) + drag resize & drag reorder.
  2. Toolbar utilities (`Gom nhóm` Group By, `Sắp xếp`, `Tô màu` Conditional Formatting, `Độ cao` Row Height, `Cột` Visibility, `Phím tắt`).
  3. Excel interactivity (`A, B, C...` column letters, $M \times N$ range selection, `Ctrl+C` TSV copy, right-click context menu, Footer Range Stats Sum/Avg/Min/Max).
  4. Type-safe filters & value accessors (`accessorKey` / `accessorFn`) on every column so auto-fit, sort, quick filter, group-by, and conditional formatting work on custom-rendered cells.
- Inputs and adjacent buttons have identical height (`xs` / `sm` / `md` / `lg`) and `rounded-md`.
- All drawers use the shared scalable `SideDrawer` (70% / 100% toggle, full-width on mobile).
- Zero `window.alert` / `window.confirm` calls; destructive actions guarded by `ConfirmDialog`.
- Both **Light mode** and **Dark mode** checked for contrast, border visibility, hover states, and chart legibility.

## Step 4: Accessibility & Keyboard Ergonomics
- All icon-only buttons have `aria-label` and `title`.
- Modals and SideDrawers trap focus cleanly, close on `Esc` (with dirty-check if edited), and return focus on close.
- Interactive elements are native `<button>` / `<a>` with visible focus rings (`focus-visible:ring-*`).
- Contrast meets WCAG AA in Light and Dark themes.

For a quick copy-pasteable verification checklist, see [references/qa-audit-checklist.md](./references/qa-audit-checklist.md).
