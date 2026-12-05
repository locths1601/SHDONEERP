---
name: erp-ui-architecture
description: >-
  Guides enterprise ERP workspace layout, high information density, unified control sizing,
  SideDrawer vs Modal selection, Light/Dark semantic tokens, and 2D responsive design
  (both narrow widths and short viewports like 1280x540). Use whenever designing, scaffolding,
  or refactoring ERP page layouts, navigation shells, modals, drawers, or responsive containers.
---

# ERP UI Architecture & Workspace Layout

## Source of Truth & `.claude/rules` Mapping
Before scaffolding or refactoring any layout in this repository, read and enforce these authoritative rules (`.claude/rules/*.mdc` always take precedence if updated):
- **`.claude/rules/00-stack-reality.mdc`** (§3): React 18, TypeScript strict, Vite, Tailwind CSS, Lucide React, Radix UI / shadcn primitives, TanStack Query, Zustand.
- **`.claude/rules/20-frontend-component-rules.mdc`** (§1 Shared Components First, §2 Module-First `frontend/src/features/{module}/`, §4 `frontend/src/lib/controlSize.ts` tokens & `SideDrawer` 70%/100% scale).
- **`.claude/rules/25-ui-ux-experience.mdc`** (§3 Vietnamese + Light/Dark, §4 Full-Width Workspace & Vertical Real Estate, §5 4-Viewport Matrix, `short:` & `max-*` Tailwind variants in `frontend/tailwind.config.js`, `useMediaQuery` / `useIsDesktopLayout`).
- **Design reference**: `docs/07_UI_UX_STANDARDS.md` (Deep Navy / Slate Blue + Neutral Gray palette, Light/Dark).
- **Concrete workspace files to reuse**: `frontend/src/components/common/{PageContainer,Card,Modal,SideDrawer,ConfirmDialog,ErrorBoundary}.tsx`, `frontend/src/lib/controlSize.ts` (`CONTROL_HEIGHT`, `CONTROL_RADIUS`, `FIELD_LABEL`, `FIELD_HELP`, `FIELD_ERROR`, `FORM_GRID`, `FORM_SECTION`), `frontend/src/stores/drawerScaleStore.ts`, `frontend/src/hooks/useMediaQuery.ts`.

Enterprise ERP users spend 6–8 hours a day scanning dense tables, cross-referencing records, and executing rapid transactions. Prioritize **workspace real estate, scannable density, visual predictability, and zero layout waste** over marketing-site whitespace.

## 1. Full-Width Workspace Real Estate
- **Always span full available width** (`w-full min-w-0`) on operational ERP screens (lists, grids, dashboards, master-detail views).
- **Never wrap operational pages in `max-w-5xl` / `max-w-6xl` / `max-w-7xl` or `container mx-auto`** — this wastes massive horizontal real estate on 1080p/1440p/Ultrawide monitors. (Constrained widths are only acceptable for centered auth/login screens or narrow single-column settings.)
- **Compact outer chrome**:
  - Main content padding: `px-4 sm:px-6 py-4 sm:py-5` (never `p-8`).
  - Section rhythm between header, toolbar, and body: `space-y-3.5` or `space-y-4` (never `space-y-6`).
  - Page title: `text-xl sm:text-2xl font-bold tracking-tight`, tight subtitle or tooltip on compact list headers.
- **No fixed pixel heights for work areas** (`h-[600px]`, `min-h-[500px]`). Use `flex-1 min-h-0` inside flex columns or `calc(100dvh - ...)` with `dvh` preferred over `vh`.

## 2. Unified Control Sizing & Visual Rhythm
- **Inputs, selects, date pickers, and adjacent buttons MUST share identical height** for a given density tier. Never place a smaller button next to a taller input.
- Standard 4-tier control scale (check project design tokens such as `controlSize.ts` if present before hardcoding):
  - `xs` (`28px` / `h-7`, `text-xs`): inline table row actions, chips.
  - `sm` (`32px` / `h-8`, `text-xs`): DataGrid toolbars, inline filter controls, inline grid editors.
  - `md` (`36px` / `h-9`, `text-sm`, default): standard forms, dialogs, Modal/SideDrawer footers (Save / Cancel / Next).
  - `lg` (`40px` / `h-10`, `text-sm`): login screens, hero/global search bars.
- **Consistent border radius**: `rounded-md` across inputs, selects, and buttons. Avoid mixing `rounded-lg` / `rounded-xl` on form controls.
- **Single typography contract for fields**: one unified label style (`text-xs` uppercase or semibold, 4px gap above input) and one unified helper/error style (4px gap below input).

## 3. Navigation & Overlay Selection (Modal vs SideDrawer vs Full Page)
Choose the right container by task complexity:
- **ConfirmDialog**: irreversible/destructive confirmation (delete, void, cancel, reject) — never `window.alert` or `window.confirm`.
- **Modal (Dialog)**: short focused tasks (≤ 6 fields, quick create, import/export options, approval reason). Body must be `overflow-y-auto` with `short:max-h-[96dvh]` and `md` footer buttons.
- **SideDrawer (Right Panel)**: record inspection, quick edit, multi-section forms where preserving context of the list behind is valuable.
  - Standardize drawer width with a **user-toggleable scale (70% default ↔ 100% fullscreen)** persisted in client storage, and always full-screen below `md` (`< 768px`). Never invent arbitrary per-drawer pixel widths.
- **Dedicated Full Page**: heavy multi-tab dossiers, master-detail financial documents with large line-item grids, or deep-linkable primary entities.

## 4. 2D Responsive Design (Narrow Widths + Short Viewports)
ERP users frequently work on 1366×768 laptops or 1080p displays at 125%–150% OS scaling (yielding ~540px–720px CSS viewport height).
- **Compress chrome on short viewports (`max-height: 800px` / `short:`), never hide functionality**:
  - Shrink app header (`short:h-12`), hide secondary header subtitles, tighten toolbar/modal paddings (`short:py-1.5`, `short:py-2`).
  - Collapse multi-line informational banners to 1 truncated line with full text in `title` + dismiss button.
- **Prevent horizontal overflow at every width**:
  - Flex children with dynamic text MUST have `min-w-0` + `truncate`.
  - Any `absolute` element (badges, popovers, `.sr-only`) inside an `overflow-x-auto` wrapper MUST have a `relative` ancestor **inside** that scroll container so it does not widen `<body>`.
- **Sidebar layout**: collapsible fixed sidebar on desktop (`≥ 1024px`, e.g., `Ctrl+B`), slide-over drawer on smaller screens.

## 5. Semantic Visual Tokens & Localization
- **Light & Dark mode**: strictly use semantic surface, border, and text tokens; never hardcode raw `#fff` / `#000` or light-only grays.
- **Numbers & dates**: apply `tabular-nums` to all KPIs, currency amounts, counts, IDs, and timestamps. Format according to locale (e.g., Vietnamese ERP default: `dd/MM/yyyy`, `dd/MM/yyyy HH:mm`, VND/USD currency formatting).
- **Shared components first**: always inspect the project's shared UI library (e.g., `src/components/common/`) before creating new primitives.

For the exact viewport testing matrix and sizing reference table, read [references/viewport-and-sizing-matrix.md](./references/viewport-and-sizing-matrix.md).
