# ERP DataGrid Pre-Delivery Checklist (`common/datagrid`)

Verify every item before handing off a list or grid screen:

## 1. `common/datagrid` Enterprise Capabilities (Mandatory)
- [ ] **Powered by `BaseDataGrid`** (`@/components/common/datagrid` directly or via upgraded `DataGrid` / `HrmDataTable`) — zero raw `<table>` list views or outdated `excel-datagrid` copies.
- [ ] **Unique `gridStorageKey`** set on the grid so per-user column widths, column order, visibility, pinned columns, row height, and conditional formatting rules persist in `localStorage`.
- [ ] **Smart Column Header Menu (3-dots)** works on every data column:
  - [ ] *Chọn toàn bộ cột này* (Excel column selection)
  - [ ] *Tự động vừa vặn cột này* & *Tự động vừa vặn tất cả cột* (Auto-fit width)
  - [ ] *Sắp xếp A → Z* / *Sắp xếp Z → A*
  - [ ] *Ghim cố định sang trái* / *Bỏ ghim*
  - [ ] *Ẩn cột này* (except mandatory `hideable: false` columns)
  - [ ] *Lọc nhanh cột này* (`Nhập giá trị lọc...` inline input)
- [ ] **Column Value Accessors**: Every column (even with custom `cell`/`render` JSX) provides `accessorKey`, `accessorFn`, or `filterValueGetter` so Auto-Fit, Sort, Quick Filter, Group By, Conditional Formatting, and TSV Copy extract real values instead of empty strings.
- [ ] **Toolbar Utilities Active**:
  - [ ] *Gom nhóm (Group By)* options configured for key categorical/status/owner fields (`groupOptions` or `groupable: true`).
  - [ ] *Sắp xếp (Sort)* popover & header sort cycle synchronized.
  - [ ] *Tô màu (Conditional Formatting)* modal active (`enableConditionalFormatting={true}`) for row & cell color rules.
  - [ ] *Độ cao (Row Height)* toggle (`compact` / `normal` / `tall`) and *Cột (Column Picker)* working.
  - [ ] *Phím tắt (Shortcuts Help)* popover available.
- [ ] **Excel-Grade Interactivity**:
  - [ ] Column letters (`A`, `B`, `C`...) and row `#` (STT) visible.
  - [ ] 2D range selection ($M \times N$ drag, `Shift+Click`, `Shift+Arrow`), `Ctrl+C` TSV clipboard copy, right-click `ExcelContextMenu`, and Footer Range Stats (`Số ô chọn`, `Tổng (Sum)`, `Trung bình (Avg)`, `Min`, `Max`) working.
- [ ] **Type-Safe Advanced Filters**: Columns specify `filterType` (`text`, `number`, `currency`, `date`, `enum`, `boolean`) and `filterOptions` where applicable.

## 2. Layout & Toolbar (2-Row Rule)
- [ ] Full width (`w-full min-w-0`), zero `max-w-*` or `container mx-auto` wrappers.
- [ ] At most **2 rows** above table column headers (Compact Header + Unified Toolbar).
- [ ] Toolbar uses `flex-nowrap` (never wraps into 2–3 rows on `900×600` or `1280×540`).
- [ ] Active filter chips render inline inside the toolbar with `+N` overflow popover + "Clear all".
- [ ] All toolbar inputs, selects, and buttons share `sm` (`32px`) height.
- [ ] Any KPI/summary block above the grid is collapsed by default with user toggle persistence.

## 3. Table Content & Formatting
- [ ] Sticky column headers during vertical scroll; pinned key & action columns if > 8 columns.
- [ ] Status columns use semantic `StatusBadge` (no plain text or raw gray pills).
- [ ] Personnel columns use `EmployeeNameTag` (Name + Code + `ContactQuickButton`).
- [ ] Numeric / currency / percentage cells are right-aligned with `tabular-nums`.
- [ ] Dates follow locale format (`dd/MM/yyyy` or `dd/MM/yyyy HH:mm`).
- [ ] Long text cells have `min-w-0 truncate` + tooltip.

## 4. States & Responsiveness
- [ ] All 6 states handled: Loading (table skeleton), Empty (with CTA or Clear Filters), Error (with Retry + traceId), Success, 403 Forbidden, 409 Conflict (for inline edits).
- [ ] Filter, search, sort, and page state survive Detail → Back navigation.
- [ ] At `1280×540`, at least 5 data rows are visible and `scrollWidth === clientWidth`.
- [ ] No `absolute` element inside `overflow-x-auto` lacks an inner `relative` parent.
