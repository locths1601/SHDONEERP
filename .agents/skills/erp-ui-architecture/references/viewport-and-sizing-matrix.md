# ERP Viewport Matrix & Control Sizing Reference

## 1. Mandatory 4-Viewport Verification Matrix

Every new or refactored ERP layout MUST pass visual and overflow verification across these four viewports:

| Viewport (CSS px) | Real-World Scenario | Pass Criteria |
|---|---|---|
| `1280×540` | 1080p @ 150% zoom or 1366×768 laptop with browser bars (**highest breakage risk**) | `scrollWidth === clientWidth`; DataGrid displays ≥ 5 rows when scrolled into view; primary Save/Create buttons reachable without awkward nested scroll. |
| `1440×800` | Standard 14" business laptop | Full 2-row header+toolbar fits on single lines; comfortable table density. |
| `900×600` | Split-screen desktop window or landscape tablet | Secondary toolbar button labels collapse to icons with `title`/`aria-label`; no toolbar wrapping into 2–3 rows. |
| `375×812` | Mobile viewport | Sidebar becomes slide-over drawer; SideDrawer opens full-width; zero horizontal page overflow. |

## 2. Control Sizing Scale

| Tier | Height | Font Size | Typical Usage |
|---|---|---|---|
| `xs` | `28px` (`h-7`) | `text-xs` | Row-level action buttons, compact filter chips |
| `sm` | `32px` (`h-8`) | `text-xs` | DataGrid toolbar inputs/selects/buttons, inline cell editing |
| `md` | `36px` (`h-9`) | `text-sm` | Form fields, Modal & SideDrawer footer buttons (Save/Cancel) |
| `lg` | `40px` (`h-10`) | `text-sm` | Auth forms, global command/search inputs |

## 3. Narrow-Width Breakpoint Behavior (`< 1280px`)

- **Toolbars**: single row (`flex-nowrap`), scrollable middle zone (`flex-1 min-w-0 overflow-x-auto`) for tabs/chips, `shrink-0` action cluster on the right.
- **Secondary buttons**: hide text label progressively (`<span className="hidden lg:inline">Export</span>`) while keeping icon + `title` + `aria-label`.
- **Primary CTA** (Add / Save): keep visible text label from `sm:` upward.
- **Toolbar selects/comboboxes**: responsive bounded width (`w-56 sm:w-64 lg:w-72`), never hardcoded `w-[400px]`.

## 4. Short-Viewport Compression (`max-height: 800px` / `short:`)

- App top bar: `short:h-12`; secondary metadata hidden (`short:hidden`).
- Page header: hide breadcrumb/subtitle automatically in compact mode; tighten title (`short:text-lg`).
- Toolbars & banners: `short:py-1.5` / `short:py-1`; buttons `short:h-8`.
- DataGrid container: `short:min-h-[240px] short:max-h-[calc(100dvh-72px)]` so the grid fills the screen when scrolled under the 48px sticky top bar.
- Modals: `short:max-h-[96dvh]`, compressed header/footer (`short:py-2.5` / `short:py-2`), scrollable body (`overflow-y-auto`).
