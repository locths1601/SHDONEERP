---
name: erp-datagrid-patterns
description: >-
  Best practices for high-density ERP DataGrids powered by frontend/src/components/common/datagrid (BaseDataGrid),
  including Smart Column Header Menus (Auto-fit, Pin, Quick Filter, Hide, Sort), Toolbar Utilities (Group By,
  Conditional Formatting with gridStorageKey, Row Height, Column Picker, Shortcuts), Excel-Grade Interactivity
  (A/B/C column letters, M×N range selection, TSV Copy/Paste, Footer Sum/Avg stats), Type-Safe Advanced Filtering,
  and the 2-Row Header+Toolbar Rule. Use whenever creating, modifying, or fixing ERP list screens, tables, filters,
  pagination, or inline grids.
---

# ERP DataGrid & List Screen Patterns (`common/datagrid`)

## Source of Truth & `.claude/rules` Mapping
Before creating or modifying any list or DataGrid screen in this repository, read and enforce these authoritative rules (`.claude/rules/*.mdc` always take precedence if updated):
- **`.claude/rules/20-frontend-component-rules.mdc`** (§1 `PageContainer compact`, `ListToolbar`, `BaseDataGrid` / `DataGrid`, `InlineFilterChips`/`FilterChip`, `StatusBadge` + `CODE_TONES`; §4 `sm` toolbar controls, `xs` row actions, `EmployeeNameTag` + `ContactQuickButton` — NEVER render bare employee names without employee code).
- **`.claude/rules/25-ui-ux-experience.mdc`** (§2 preserve filter/search/pagination state across list ↔ detail; §4 QUY TẮC 2 HÀNG & Adaptive Viewport Fit; §5 `short:min-h-[240px] short:max-h-[calc(100dvh-72px)]`, ban `flex-wrap` on toolbars, prevent `absolute`-inside-`overflow-x-auto` overflow trap).
- **`.claude/rules/40-permission-codes.mdc`**: Gate toolbar/row actions with `<Can permission="{module}.{resource}.{action}">`. Keep `.import` and `.export` strictly independent from `.manage`.
- **`.claude/rules/50-do-and-dont.mdc`**: DO #6 (persist filter/search state), DON'T #6 (no fake static mock data — connect via `services/*Service.ts` + TanStack Query to SP-backed GET APIs).
- **Canonical DataGrid Suite**: `frontend/src/components/common/datagrid/` (`BaseDataGrid`, `DataGridToolbar`, `DataGridActionsCell`, `ConditionalFormattingModal`, `JiraFilterPopover`, `AdvancedFilterPopover`, `ExcelContextMenu`, `useExcelGrid`).
  - Shared wrappers (`frontend/src/components/common/DataGrid.tsx` and `frontend/src/pages/hrm/components/columns.tsx` `HrmDataTable`) MUST delegate to `BaseDataGrid` from `@/components/common/datagrid` so every screen gets the full enterprise spreadsheet feature set.
  - **NEVER** create raw `<table>` list views or import from deprecated copies when displaying operational data.

List views are the operational backbone of every ERP module (orders, invoices, inventory, HR rosters, tasks, student/customer dossiers). Every table MUST unlock the full utility suite of `frontend/src/components/common/datagrid` while maximizing visible rows and eliminating toolbar clutter.

## 1. Mandatory `common/datagrid` Utility Suite (All 4 Groups Enabled by Default)

Every ERP data table MUST expose and utilize all 4 core capability groups of `BaseDataGrid`:

### 1.1 Smart Column Header Menu, Auto-Fit, Resizing & Reordering
- **Column 3-Dot Action Menu** on every data column header:
  - **Chọn toàn bộ cột này** (Select entire column in Excel mode, or `Shift+Click` header).
  - **Tự động vừa vặn cột này** (Auto-fit single column width based on header + cell content, or double-click column resize handle).
  - **Tự động vừa vặn tất cả cột** (Auto-fit all visible columns at once) & **Khôi phục độ rộng mặc định**.
  - **Sắp xếp A → Z (Tăng dần)** / **Sắp xếp Z → A (Giảm dần)**.
  - **Ghim cố định sang trái** / **Bỏ ghim cột này** (dynamic sticky-left freeze pane with elevation shadow).
  - **Ẩn cột này** (when `hideable !== false`).
  - **Lọc nhanh cột này** (`Nhập giá trị lọc...` inline per-column quick filter box with active blue dot indicator on header).
- **Drag-to-Resize & Drag-to-Reorder**: `enableColumnResizing={true}` (with live `px` width badge) and `enableColumnReordering={true}` (grip handle + blue drop indicator).
- **Accessor Requirement**: Even when a column uses a custom `cell` / `render` function, ALWAYS provide `accessorKey`, `accessorFn`, or `filterValueGetter` so Auto-Fit, Sorting, Quick Column Filtering, Group By, Conditional Formatting, and Excel TSV Copy can read the underlying text/number value!

### 1.2 Built-in Toolbar Utilities & Per-User Persistence (`gridStorageKey`)
- **Mandatory `gridStorageKey`**: Every grid MUST pass a unique `gridStorageKey` (e.g., `"work_tasks_list"`, `"hrm_contracts_grid"`, `"student_directory"`). `BaseDataGrid` automatically scopes persistence to the logged-in user (`ezhr_datagrid_{feature}_{userId}_{gridStorageKey}`) for:
  - Conditional color rules (`rules`)
  - Row height density (`row_height`)
  - Column visibility (`visibility`), pinned columns (`pinned`), column order (`order`), and column widths (`widths`)
- **Gom nhóm (Collapsible Group By)**: Provide `groupOptions` (or set `groupable: true` on categorical/owner/status columns) so users can group records by Status, Department, Assignee/PIC, Type, or Phase (including 2-level sub-grouping via `getSubGroupKey`).
- **Sắp xếp (Multi-way Sorting)**: Toolbar sort indicator/popover synchronized with column header sorting (`asc` → `desc` → `none`).
- **Tô màu có điều kiện (Conditional Formatting)**: Keep `enableConditionalFormatting={true}` so users can create row-level (`scope: 'row'`) or cell-level (`scope: fieldKey`) color rules (`condition` or `value_map` modes) with enterprise pastel palettes in both Light and Dark themes. Supply sensible `defaultConditionalRules` where helpful (e.g., highlighting overdue or high-priority rows).
- **Độ cao dòng (Row Height Mode)**: Mặc định bắt buộc là **`normal` — Tiêu chuẩn (40px, `h-10`)** (`defaultRowHeight="normal"`), cho phép người dùng chuyển đổi giữa `compact` (32px `h-8`), `normal` (40px `h-10`), và `tall` (48px `h-12`). Không hardcode `rowHeight="compact"` ép các màn hình về 32px.
- **Ẩn/Hiện & Ghim cột (Column Visibility Popover)** + **Phím tắt (Keyboard Shortcuts Guide)**: Always accessible from the grid utility bar.

### 1.3 Excel-Grade Grid Interactivity
- **Column Letters & STT**: Display Excel column letters (`A`, `B`, `C`, `D`... via `showColumnLetters={true}`) and row index (`#` / STT).
- **2D Cell & Range Selection (`enableExcelMode={true}`)**:
  - Click any cell to focus (emerald border), drag across $M \times N$ cells, `Shift+Click` or `Shift+Arrow` to expand range, click row number `#` to select entire row, `Shift+Click` column header to select entire column.
  - Right-click any cell or header to open `ExcelContextMenu` (Copy TSV, Auto-fit, Sort, Pin, Hide, Clear/Insert/Delete row when editable).
- **Clipboard & Instant Range Statistics**:
  - `Ctrl+C` copies the selected $M \times N$ range as Tab-Separated Values (`TSV`) with Marching Ants border for 100% Excel / Google Sheets compatibility.
  - Sticky Summary Footer automatically displays **Vùng chọn** stats (`Số ô chọn`, `Tổng (Sum)`, `Trung bình (Avg)`, `Min`, `Max`) whenever multiple cells or numeric cells are selected.
- **Inline Editing Mode (when `editable={true}`)**: Support `F2` / `Enter` / double-click to edit, `Tab` / `Shift+Tab` / `Enter` navigation, bottom-right Fill Handle (`allowDragToFill`) with arithmetic/date sequence extrapolation, `Ctrl+V` matrix paste, and `Ctrl+Z` / `Ctrl+Y` Undo/Redo stack.

### 1.4 Type-Safe Multi-Condition Filtering & Inline Filter Chips
- Configure `filterType` (`'text' | 'number' | 'currency' | 'date' | 'datetime' | 'enum' | 'boolean'`) and `filterOptions` on columns so `AdvancedFilterPopover` / `JiraFilterPopover` renders type-appropriate inputs (thousand-separated numbers, date pickers with *Hôm nay / Tuần này / Tháng này / Quý này* presets, searchable multi-select enum dropdowns).
- Keep active filter chips inline (`InlineFilterChips` / `FilterChip`) with one-click removal and `"Xóa tất cả bộ lọc"`.

---

## 2. The 2-Row Rule Above DataGrids (Strict)
Everything above the table header MUST fit in **at most 2 horizontal rows**, even when filters are active:
- **Row 1 — Compact Page Header**: single line with parent breadcrumb + page title + subtle count/meta on the left, primary & secondary actions on the right (`lg:flex-nowrap`). Move verbose page descriptions into a title tooltip or `?` help trigger instead of adding a subtitle row.
- **Row 2 — Unified Single-Row Toolbar**: search input + quick view tabs (inside `flex-1 min-w-0 overflow-x-auto`) + Filter trigger + **inline active filter chips** + DataGrid utility controls (`Gom nhóm`, `Sắp xếp`, `Tô màu`, `Độ cao`, `Cột`, `Phím tắt`, `Export`).
  - When a screen already renders its own primary search/filter bar in Row 2 and embeds `BaseDataGrid` (or `DataGrid`), either integrate the filters directly into `BaseDataGrid` (`toolbarExtraLeft` / `hideToolbarSearch`) or pass compact utility controls so you never stack 3–4 separate toolbar rows above the grid.
  - **Optional KPI strip / funnel**: allowed above the grid ONLY when **collapsed by default**, explicitly toggled by the user, and persisted in user preferences.

## 3. Adaptive Viewport Fit & Enterprise Column Design
- Let the grid fill available vertical space (`flex-1 min-h-0` or `min-h-[360px] max-h-[calc(100dvh-210px)]`) with `short:min-h-[240px] short:max-h-[calc(100dvh-72px)]` on short viewports (`1280×540`).
- Never wrap the grid container in `max-w-*`.
- **Pin identity & actions**: freeze checkbox/STT + primary code/name column on the left (`pinned: 'left'`) and row-action column on the right (`pinned: 'right'` or `renderRowActions` / `DataGridActionsCell`) for wide tables.
- **Numeric alignment**: right-align all currency, quantity, percentage, and numeric columns (`align: 'right'`) with `tabular-nums`.
- **Mandatory semantic status badges**: NEVER render statuses as plain text or unstyled gray badges. Always use `StatusBadge` (`success`, `info`, `warning`, `purple`, `danger`, `neutral`).
- **Personnel / owner cells**: always display **Name + Code** via `EmployeeNameTag` + `ContactQuickButton` rather than bare ambiguous names.

## 4. State Persistence, Server/Client Pagination & Bulk Actions
- **Preserve list state**: sync search, filters, sort order, page index, and page size to URL search params (or module store) so navigating List → Detail → Back restores the exact view.
- **Server-side vs. Client-side Pagination**:
  - For client-loaded datasets, use `BaseDataGrid`'s built-in footer pagination (`enablePagination={true}`) so Group By, Multi-Condition Filtering, and Quick Column Filters operate across the full dataset.
  - For server-paginated datasets, pass `enablePagination={false}` to `BaseDataGrid` and render the server pagination bar in the sticky footer (`footerSummary` or `ServerPagination`), while keeping client-side quick column filters, auto-fit, conditional formatting, grouping on current page, and Excel range stats active.
- **Bulk selection bar**: keep hidden until ≥ 1 row is selected; render without causing vertical layout jump above the table.

## 5. Verification
Before completing any DataGrid task, run through [references/datagrid-checklist.md](./references/datagrid-checklist.md).
