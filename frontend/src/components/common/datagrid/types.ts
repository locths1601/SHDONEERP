import React from 'react';
import type { LucideIcon } from 'lucide-react';
import type { FilterOperator, DataGridFilterCondition, FilterFieldType, FilterOption } from './filter';

export type RowHeightMode = 'compact' | 'normal' | 'tall' | 'relaxed';

export interface DataGridRef {
  commitEditing: () => void;
  undo?: () => void;
  redo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
}

export type SortDirection = 'asc' | 'desc';

export interface DataGridSortState {
  field: string;
  direction: SortDirection;
}

export type { FilterOperator, DataGridFilterCondition, FilterFieldType, FilterOption };

// =====================================================================
// Conditional Formatting Types (Tô màu có điều kiện)
// =====================================================================

export type ColorScope = 'row' | string; // 'row' = tô cả hàng, hoặc fieldKey = tô riêng cột đó

export type Operator =
  // Chung
  | 'is_empty'
  | 'is_not_empty'
  // Văn bản
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'not_contains'
  | 'starts_with'
  | 'ends_with'
  // Danh mục (value: mảng giá trị)
  | 'in'
  | 'not_in'
  // Số
  | 'greater_than'
  | 'gte'
  | 'less_than'
  | 'lte'
  | 'between' // value: { from, to } — dùng chung cho số và ngày
  // Ngày
  | 'before'
  | 'after'
  | 'is_today'
  | 'is_yesterday'
  | 'is_tomorrow'
  | 'is_past' // Trước hôm nay (quá hạn)
  | 'is_future' // Sau hôm nay
  | 'within_next_days' // Từ hôm nay đến N ngày tới (value: N)
  | 'within_last_days' // Trong N ngày qua (value: N)
  | 'this_week'
  | 'this_month'
  // Boolean
  | 'is_true'
  | 'is_false';

/** Một điều kiện con trong quy tắc tô màu */
export interface ConditionalCondition {
  id: string;
  field: string;
  operator: Operator;
  value: any;
}

/**
 * - 'condition': tô một màu khi (các) điều kiện thỏa mãn.
 * - 'value_map': tô theo từng giá trị của một cột danh mục (mỗi giá trị một màu).
 */
export type ConditionalRuleKind = 'condition' | 'value_map';

export interface ConditionalColorRule {
  id: string;
  color: string; // Màu nền: hex (#E6F7FF) hoặc '' = không đổi màu nền
  scope: ColorScope; // Vùng áp dụng (Toàn bộ dòng / Cột cụ thể)
  /**
   * Điều kiện đầu tiên (giữ để tương thích quy tắc cũ). Khi có `conditions`
   * thì `conditions` là nguồn chính, field/operator/value phản chiếu điều kiện đầu.
   */
  field: string;
  operator: Operator;
  value: any;
  enabled: boolean;

  name?: string;
  kind?: ConditionalRuleKind; // mặc định 'condition'
  conditions?: ConditionalCondition[];
  match?: 'all' | 'any'; // mặc định 'all'
  /** value_map: String(giá trị) → màu nền */
  valueColors?: Record<string, string>;
  textColor?: string;
  bold?: boolean;
  italic?: boolean;
  strikethrough?: boolean;
  /** Khi khớp thì bỏ qua các quy tắc phía dưới cho dòng này */
  stopIfTrue?: boolean;
}

export interface DataGridGroupOption {
  key: string;
  label: string;
  icon?: LucideIcon;
  getGroupKey?: (row: any) => string;
  getGroupLabel?: (row: any) => string;
  getGroupAvatar?: (row: any) => { name: string; color?: string };
  groupOrder?: string[];
  sortGroups?: (a: DataGridGroup<any>, b: DataGridGroup<any>) => number;
  predefinedGroups?: { key: string; label: string; avatarName?: string; avatarColor?: string; extra?: any }[];
  /**
   * Optional second level (e.g. Phân hệ › Nhóm tính năng). When set, every group is split into
   * collapsible sub-groups rendered under the group header; rows keep their sort order inside
   * each sub-group. Omit to keep single-level grouping.
   */
  getSubGroupKey?: (row: any) => string;
  getSubGroupLabel?: (row: any) => string;
  /** Sub-group order inside a group; default: label A→Z (vi). */
  sortSubGroups?: (a: DataGridGroup<any>, b: DataGridGroup<any>) => number;
}

export interface DataGridColumn<T = any> {
  id: string;
  header: React.ReactNode;
  accessorKey?: keyof T | string;
  accessorFn?: (row: T) => any;
  width?: number | string; // e.g. 120 (px) or 'w-36' or '140px'
  minWidth?: number;
  maxWidth?: number;
  align?: 'left' | 'center' | 'right';
  cell?: (props: {
    row: T;
    value: any;
    index: number;
    isSelected: boolean;
  }) => React.ReactNode;
  icon?: LucideIcon;
  sortable?: boolean; // default true
  filterable?: boolean; // default true
  groupable?: boolean;
  hideable?: boolean; // default true
  hidden?: boolean; // default false
  pinned?: 'left' | 'right' | false; // initial freeze position
  headerClassName?: string;
  headerTourId?: string;
  cellClassName?: string;

  // Excel Mode & Editing
  editable?: boolean | ((row: T) => boolean);
  editorType?: import('./excelTypes').ColumnEditorType;
  editorOptions?:
    | import('./excelTypes').SelectOption[]
    | ((row: T) => import('./excelTypes').SelectOption[]);
  editor?: (props: import('./excelTypes').CellEditorProps<T>) => React.ReactNode;
  readOnly?: boolean;
  formatValue?: (val: any) => string;
  parseValue?: (val: string) => any;
  valueKey?: keyof T | string;
  labelKey?: keyof T | string;
  onOptionSelect?: (option: import('./excelTypes').SelectOption, row: T) => Partial<T> | void;
  showDropdownAffordance?: boolean;
  cellTooltip?: string | ((row: T, value: any) => string);

  // Advanced Filtering
  filterType?: FilterFieldType;
  filterOptions?: FilterOption[] | (() => Promise<FilterOption[]>);
  filterAsync?: boolean;
  filterValueGetter?: (row: T) => any;
  allowedOperators?: FilterOperator[];
  filterNullable?: boolean;
  filterMultiple?: boolean;
  filterUnit?: string;
  filterFormatter?: (val: any) => string;
}

export interface DataGridGroup<T = any> {
  groupKey: string;
  groupLabel: string;
  items: T[];
  avatarName?: string;
  avatarColor?: string;
  /** Present only when the active group option defines getSubGroupKey. */
  subGroups?: DataGridGroup<T>[];
}

export interface DataGridProps<T = any> {
  data: T[];
  columns: DataGridColumn<T>[];
  keyExtractor?: (item: T, index: number) => string;

  // View & Sizing
  compact?: boolean;
  rowHeight?: RowHeightMode;
  defaultRowHeight?: RowHeightMode;
  onRowHeightChange?: (height: RowHeightMode) => void;
  className?: string;
  /**
   * Lưới là khung chính của trang danh sách: tự đo chỗ còn lại của màn hình và đặt
   * max-height cho khớp (`useViewportFitHeight`). Dùng thay cho `max-h-[calc(100dvh-…)]`
   * đoán tay — Rule 25 mục 4.
   */
  fitViewport?: boolean;

  // Selection
  selectable?: boolean;
  isRowSelectable?: (row: T) => boolean;
  selectedIds?: string[];
  onSelectionChange?: (selectedIds: string[]) => void;
  showStt?: boolean;

  // Grouping
  groupBy?: string; // column id or 'none'
  onGroupByChange?: (groupBy: string) => void;
  defaultGroupBy?: string;
  groupOptions?: DataGridGroupOption[];
  defaultCollapsedGroups?: Record<string, boolean>;
  onAddRowToGroup?: (groupKey: string) => void;
  /** Text of the add-row button at the bottom of each group (default "Thêm bản ghi vào nhóm {label}..."). */
  addRowToGroupLabel?: (groupLabel: string) => string;
  /**
   * Custom renderer for the group header row.
   *
   * The header row rendered by BaseDataGrid already toggles collapse on click and on
   * Enter/Space, so a custom header normally does NOT need to call `toggleCollapse`
   * (doing it on a wrapper would toggle twice and cancel out). Interactive controls
   * placed inside the header (add-row, menus, …) must call `e.stopPropagation()` so
   * they don't collapse the group. `toggleCollapse` stays available for headers that
   * need an explicit control placed outside the row's normal click area.
   */
  renderGroupHeader?: (props: {
    group: DataGridGroup<T>;
    isCollapsed: boolean;
    toggleCollapse: () => void;
    groupOption?: DataGridGroupOption;
    onAddRow?: () => void;
  }) => React.ReactNode;

  // Sorting
  sortState?: DataGridSortState;
  onSortChange?: (sort: DataGridSortState) => void;

  // Filters & Search
  searchQuery?: string;
  onSearchQueryChange?: (query: string) => void;
  filters?: DataGridFilterCondition[];
  onFiltersChange?: (filters: DataGridFilterCondition[]) => void;
  columnFilters?: Record<string, string>; // per-column quick filters
  onColumnFiltersChange?: (filters: Record<string, string>) => void;

  // Column Visibility & Pinning
  visibleColumnIds?: string[];
  onVisibleColumnIdsChange?: (ids: string[]) => void;
  pinnedColumnIds?: { left: string[]; right: string[] };
  onPinnedColumnIdsChange?: (pinned: { left: string[]; right: string[] }) => void;

  // Row Styling & Interaction
  conditionalRules?: ConditionalColorRule[];
  defaultConditionalRules?: ConditionalColorRule[];
  onConditionalRulesChange?: (rules: ConditionalColorRule[]) => void;
  enableConditionalFormatting?: boolean; // default true
  /** Nút "Bộ lọc dữ liệu nâng cao" trên toolbar. Mặc định tắt: màn nghiệp vụ lọc bằng bộ lọc riêng của trang. */
  enableAdvancedFilter?: boolean; // default false
  gridStorageKey?: string; // key for auto-saving conditional rules in localStorage
  rowHighlight?: (row: T) => {
    className?: string;
    style?: React.CSSProperties;
    isWarning?: boolean;
    isDueSoon?: boolean;
  } | undefined | null;
  onRowClick?: (row: T) => void;
  onRowDoubleClick?: (row: T) => void;
  renderRowActions?: (row: T) => React.ReactNode;

  // Loading & Empty States
  loading?: boolean;
  /** Set true when TanStack Query / useQuery hit an error (e.g. backend unreachable). */
  isError?: boolean;
  /** Human-readable message shown in the error state. */
  errorMessage?: string;
  /** Called when the user clicks the retry button in the error state. */
  onRetry?: () => void;
  emptyText?: string;

  // Summary Footer & Pagination
  enableFooter?: boolean;
  enablePagination?: boolean;
  /** Server-side total items count (when data is already sliced by the server for the current page). */
  totalItems?: number;
  /** Server-side total pages count (optional, computed from totalItems / pageSize if omitted). */
  totalPages?: number;
  page?: number;
  pageSize?: number;
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: number[];
  footerSummary?: (props: {
    totalRecords: number;
    filteredRecords: number;
    selectedCount: number;
    data: T[];
  }) => React.ReactNode;

  // Built-in Toolbar integration
  enableToolbar?: boolean;
  hideToolbarSearch?: boolean;
  toolbarExtraLeft?: React.ReactNode;
  toolbarFilters?: React.ReactNode;
  toolbarExtraRight?: React.ReactNode;
  /**
   * Chip bộ lọc riêng của trang (vd. `<FilterChip …/>`), hiển thị cùng hàng toolbar của lưới
   * trong `InlineFilterChips` (tự gom `+N` khi tràn). Truyền `undefined`/`null` khi không lọc.
   */
  customFilterChips?: React.ReactNode;
  /** Nút "Xoá tất cả" cạnh `customFilterChips` (ẩn khi không truyền). */
  onClearCustomFilterChips?: () => void;
  onRefresh?: () => void;
  /** Receives the rows after search/filters/sort (all pages), in display order. */
  onExportCsv?: (visibleRows: T[]) => void;
  onImportCsv?: () => void;
  onAddNew?: () => void;
  addNewLabel?: string;
  viewModes?: { key: string; label: string; icon?: React.ReactNode }[];
  activeViewMode?: string;
  onViewModeChange?: (mode: any) => void;

  // Excel Interactivity & Advanced Features
  enableExcelMode?: boolean; // Default true: enables Excel cell focus, range selection, copy/paste, shortcuts
  editable?: boolean; // Enable inline editing in grid
  onCellsChange?: (changes: import('./excelTypes').CellChange<T>[]) => void;
  onBatchUpdate?: (updatedData: T[]) => void;
  onAutoAddRows?: (count: number) => T[];
  allowDragToFill?: boolean; // Default true: enables bottom-right drag-to-fill handle
  allowClipboard?: boolean; // Default true: enables Ctrl+C / Ctrl+V TSV interoperability
  allowHistory?: boolean; // Default true: enables Ctrl+Z Undo / Ctrl+Y Redo
  /**
   * Default false: hides the "Tìm kiếm & Thay thế" (Find & Replace) entry points
   * — toolbar/formula bar buttons, context menu item, and Ctrl+F / Ctrl+H shortcut.
   * When false, browser native Ctrl+F still works as a fallback.
   * Set to true to opt-in and re-enable the modal at a specific call site.
   */
  enableFindReplace?: boolean;
  editOnSingleClick?: boolean; // Automatically activates inline editor on single click
  enableFormulaBar?: boolean; // Enable Excel formula bar showing active cell coordinates and live editor
  /** Default true: shows the "fx / Công thức" toolbar toggle. Set false on grids where formulas make no sense. */
  enableFormulaBarToggle?: boolean;
  enableExcelShortcutsHelp?: boolean; // Default true: shows keyboard shortcuts guide on toolbar
  gridRef?: React.Ref<DataGridRef>;
  showColumnLetters?: boolean; // Excel column letters (A, B, C...) on headers. Off by default (rule 25 section 6): turn on only for in-grid editing screens.
  onInsertRowAbove?: (rowIndex: number) => void;
  onInsertRowBelow?: (rowIndex: number) => void;
  onDeleteRow?: (rowIndex: number) => void;


  // Column Resizing & Reordering
  enableColumnResizing?: boolean; // Default true: allows dragging header borders to resize columns
  columnWidths?: Record<string, number>;
  onColumnWidthsChange?: (widths: Record<string, number>) => void;
  enableColumnReordering?: boolean; // Default true: allows drag-and-drop column headers to reorder
  columnOrder?: string[];
  onColumnOrderChange?: (columnIds: string[]) => void;

  /**
   * Header text case formatting mode.
   * - 'default': Sentence case (Viết thường + in hoa chữ cái đầu, ví dụ: "Tên nhiệm vụ")
   * - 'uppercase': Chữ in hoa (ALL CAPS, ví dụ: "TÊN NHIỆM VỤ")
   * - 'none': Giữ nguyên hoàn toàn không format
   * @default 'default'
   */
  headerCase?: 'default' | 'uppercase' | 'none';
}


export * from './excelTypes';

export * from './filter';
