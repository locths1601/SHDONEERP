---
name: erp-dashboard-analytics
description: >-
  Guides executive and operational ERP dashboards, KPI stat strips, collapsible summary cards,
  drill-down workflows, and enterprise data visualization. Use whenever building or refining
  ERP overview pages, KPI cards, charts, funnels, or analytical widgets.
---

# ERP Dashboards, KPIs & Operational Analytics

## Source of Truth & `.claude/rules` Mapping
Before designing or building any dashboard, KPI strip, or chart in this repository, read and enforce these authoritative rules (`.claude/rules/*.mdc` always take precedence if updated):
- **`.claude/rules/20-frontend-component-rules.mdc`** (§1 reuse shared `StatCard`, `CollapsibleCard`, `LineChart`, `StatusBadge`, `Skeleton`, `EmptyState`; §3 fetch metrics via `services/*Service.ts` + TanStack Query, never direct `fetch`/`axios`).
- **`.claude/rules/25-ui-ux-experience.mdc`** (§3 Vietnamese default + Light/Dark mode; §4 KPI/Overview/Funnel blocks placed above a DataGrid MUST be collapsed by default with user toggle + persisted preference; §5 `short:` & 4-viewport responsiveness).
- **`.claude/rules/50-do-and-dont.mdc`** (DON'T #6: never ship hardcoded/static mock KPI numbers and mark DONE — bind to real Stored Procedure–backed GET endpoints).
- **Concrete workspace files to reuse**: `frontend/src/components/common/{StatCard,CollapsibleCard,LineChart,Card,StatusBadge,Skeleton,EmptyState,PageContainer}.tsx`, `docs/07_UI_UX_STANDARDS.md`.

ERP analytics exist to trigger **action**, not decoration. Every metric should answer "what needs attention right now?" and link directly to the filtered operational queue behind it.

## 1. Operational vs. Executive Dashboards
- **Executive / Dedicated Overview Pages**: organize top-to-bottom as:
  1. Compact global filter bar (Period / Date Range, Org Unit / Branch, Refresh timestamp).
  2. KPI Summary Row (3–5 high-signal metrics max per row, equal-height grid `grid-cols-2 lg:grid-cols-4 gap-3`).
  3. Primary Visuals (1–2 main trend/breakdown charts in a 12-column grid).
  4. Actionable Queues ("Pending My Approval", "Overdue Items", "Exceptions") with direct links to records.
- **KPI Strips on DataGrid / List Pages**:
  - Must be **collapsed by default** (behind a header/toolbar toggle whose state is remembered) so they never violate the 2-Row Rule or push the DataGrid off-screen on short laptops.
  - When expanded, clicking any KPI card should immediately apply the corresponding filter chip to the grid below.

## 2. High-Signal KPI Card Anatomy
Keep every KPI card scannable in < 2 seconds:
- **Title**: concise muted label (`text-xs font-medium`), plus tooltip if calculation formula is non-obvious.
- **Primary Value**: bold `tabular-nums` formatted with locale units (`1.245.000 ₫`, `94,2%`, `18 hồ sơ`).
- **Context / Delta**: comparison badge (`+12,4% vs tháng trước` or `3 quá hạn`) using semantic colors (note: for negative metrics like Overdue/Error rate, an increase is `danger`, not `success`).
- **Actionability**: subtle hover affordance when clickable to drill down into the filtered list.

## 3. Data Visualization & Charting Standards
- **Pick the right chart**:
  - Time trends → Line / Area chart.
  - Category comparison → Horizontal Bar chart (especially for long Vietnamese/enterprise labels).
  - Stage conversion / pipeline → Funnel or stacked progress bar.
  - Avoid 3D charts, noisy dual-axis charts without strong justification, or pie charts with > 5 slices (group tail into "Khác").
- **Color & Dark Mode discipline**:
  - Use a restrained, colorblind-friendly semantic palette that maintains legible contrast in both Light and Dark themes.
  - Never rely solely on color to convey status—pair with labels, icons, or patterns.
- **Interactive clarity**:
  - Format axis ticks cleanly (abbreviated large numbers, e.g., `1,2 tỷ`, `450 tr`) and show full exact `tabular-nums` values in hover tooltips.
  - Match skeleton loading height to the final chart container height so zero layout shift (CLS) occurs on load.
  - Provide a meaningful `EmptyState` inside chart cards when a filter yields zero data points.
