import React, { useState, useMemo, useEffect, useRef, useCallback, useImperativeHandle } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  ChevronsLeft,
  ChevronsRight,
  Check,
  Plus,
  Loader2,
  AlertCircle,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  MoreVertical,
  Pin,
  PinOff,
  EyeOff,
  Layers,
  X,
  Search,
  Undo2,
  Redo2,
  CheckSquare,
  GripVertical,
  RotateCcw,
  Maximize2,
  Columns,
} from 'lucide-react';
import {
  DataGridProps,
  DataGridColumn,
  DataGridGroup,
  DataGridGroupOption,
  RowHeightMode,
  DataGridSortState,
  DataGridFilterCondition,
  ConditionalColorRule,
} from './types';
import { evaluateConditionalRules } from './conditionalFormatting';
import { evaluateRowAgainstFilters } from './filter';
import { DataGridToolbar } from './DataGridToolbar';
import { Checkbox } from '@/components/ui/checkbox';
import { UserAvatar } from '@/components/common/UserAvatar';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useExcelGrid } from './useExcelGrid';
import { ExcelCellEditor } from './ExcelCellEditor';
import {
  getCellBorderPlacement,
  isCellEditable,
  calculateAutoFitColumnWidth,
  getHeaderRequiredWidth,
  getColumnLetter,
  getCellValue,
  isCellInRange,
  formatHeaderTitle,
} from './excelUtils';
import { GridFindReplaceModal } from './GridFindReplaceModal';
import { GridFormulaBar } from './GridFormulaBar';
import { ExcelContextMenu, ContextMenuPosition } from './ExcelContextMenu';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useViewportFitHeight } from '@/hooks/useViewportFitHeight';
import { useAuthStore } from '@/stores/authStore';
import {
  applyPinnedColumnIds,
  applyVisibleColumnIds,
  migrateLegacyVisibility,
  parsePinnedPrefs,
  parseVisibilityPrefs,
  resolvePinnedColumnIds,
  resolveVisibleColumnIds,
  type PinnedPrefs,
  type VisibilityPrefs,
} from './columnStatePersistence';

function getGridStorageKey(
  gridStorageKey: string | undefined,
  feature: string,
  userId?: number | string | null
): string {
  if (!gridStorageKey) return '';
  return userId
    ? `ezhr_datagrid_${feature}_${userId}_${gridStorageKey}`
    : `ezhr_datagrid_${feature}_${gridStorageKey}`;
}

function getGridStorageItem(
  gridStorageKey: string | undefined,
  feature: string,
  userId?: number | string | null
): string | null {
  if (!gridStorageKey || typeof window === 'undefined') return null;
  try {
    const key = getGridStorageKey(gridStorageKey, feature, userId);
    const saved = localStorage.getItem(key);
    if (saved !== null) return saved;
    // Fallback to legacy key (without userId) if present
    if (userId) {
      const legacyKey = getGridStorageKey(gridStorageKey, feature, null);
      return localStorage.getItem(legacyKey);
    }
  } catch (e) {
    // ignore
  }
  return null;
}

function setGridStorageItem(
  gridStorageKey: string | undefined,
  feature: string,
  value: string,
  userId?: number | string | null
): void {
  if (!gridStorageKey || typeof window === 'undefined') return;
  try {
    const key = getGridStorageKey(gridStorageKey, feature, userId);
    localStorage.setItem(key, value);
  } catch (e) {
    // ignore
  }
}

function removeGridStorageItem(
  gridStorageKey: string | undefined,
  feature: string,
  userId?: number | string | null
): void {
  if (!gridStorageKey || typeof window === 'undefined') return;
  try {
    const key = getGridStorageKey(gridStorageKey, feature, userId);
    localStorage.removeItem(key);
    if (userId) {
      const legacyKey = getGridStorageKey(gridStorageKey, feature, null);
      localStorage.removeItem(legacyKey);
    }
  } catch (e) {
    // ignore
  }
}

/** Collapse-state key of a sub-group (shares collapsedGroups with top-level groups). */
const subGroupCollapseKey = (groupKey: string, subKey: string) => `${groupKey}::${subKey}`;

/**
 * Nền của ô ghim (cột ghim trái / phải, ô STT): một lớp nền đặc rồi màu tô dòng phủ lên trên, cả hai nằm DƯỚI
 * nội dung ô (z âm trong ngữ cảnh xếp lớp của ô sticky). Tô dòng bán trong suốt (`bg-rose-50/55`) hay
 * `opacity-60` do màn nghiệp vụ truyền vào vì thế không làm ô ghim trong suốt — trước đây chữ của các cột
 * đang cuộn hiện xuyên qua cột thao tác (lỗi UI-AUDIT 05/12/2026 #1).
 */
function PinnedCellBackdrop({ tint, hoverTint }: { tint: string; hoverTint?: string }) {
  return (
    <>
      <span aria-hidden className="pointer-events-none absolute inset-0 -z-20 bg-white dark:bg-slate-900" />
      <span aria-hidden className={`pointer-events-none absolute inset-0 -z-10 transition-colors ${tint} ${hoverTint ?? ''}`} />
    </>
  );
}

export function BaseDataGrid<T = any>({
  compact = false,
  data = [],
  columns = [],
  keyExtractor = (item: any, idx: number) => String(item?.id ?? item?.key ?? item?.code ?? idx),

  // Sizing
  rowHeight: controlledRowHeight,
  defaultRowHeight = 'normal',
  onRowHeightChange: controlledOnRowHeightChange,
  className = '',
  fitViewport = false,

  // Selection
  selectable = true,
  isRowSelectable,
  selectedIds: controlledSelectedIds,
  onSelectionChange: controlledOnSelectionChange,
  showStt = true,

  // Grouping
  groupBy: controlledGroupBy,
  onGroupByChange: controlledOnGroupByChange,
  defaultGroupBy,
  groupOptions = [],
  defaultCollapsedGroups = {},
  onAddRowToGroup,
  addRowToGroupLabel,
  renderGroupHeader,

  // Sorting
  sortState: controlledSortState,
  onSortChange: controlledOnSortChange,

  // Filters & Search
  searchQuery: controlledSearchQuery,
  onSearchQueryChange: controlledOnSearchQueryChange,
  filters: controlledFilters,
  onFiltersChange: controlledOnFiltersChange,
  columnFilters: controlledColumnFilters,
  onColumnFiltersChange: controlledOnColumnFiltersChange,

  // Column Visibility & Pinning
  visibleColumnIds: controlledVisibleColumnIds,
  onVisibleColumnIdsChange: controlledOnVisibleColumnIdsChange,
  pinnedColumnIds: controlledPinnedColumnIds,
  onPinnedColumnIdsChange: controlledOnPinnedColumnIdsChange,

  // Row Styling & Interaction
  conditionalRules: controlledConditionalRules,
  defaultConditionalRules,
  onConditionalRulesChange: controlledOnConditionalRulesChange,
  enableConditionalFormatting = true,
  enableAdvancedFilter = false,
  gridStorageKey,
  rowHighlight,
  onRowClick,
  onRowDoubleClick,
  renderRowActions,

  // Loading & Empty
  loading = false,
  isError = false,
  errorMessage = 'Không thể tải dữ liệu. Vui lòng thử lại.',
  onRetry,
  emptyText = 'Không tìm thấy dữ liệu phù hợp.',

  // Footer & Pagination
  enableFooter = true,
  enablePagination = true,
  totalItems: controlledTotalItems,
  totalPages: controlledTotalPages,
  page: controlledPage,
  pageSize: controlledPageSize = 25,
  onPageChange: controlledOnPageChange,
  onPageSizeChange: controlledOnPageSizeChange,
  pageSizeOptions = [15, 25, 50, 100],
  footerSummary,

  // Toolbar
  enableToolbar = true,
  hideToolbarSearch = false,
  toolbarExtraLeft,
  toolbarExtraRight,
  customFilterChips,
  onClearCustomFilterChips,
  onExportCsv,
  onImportCsv,
  onAddNew,
  addNewLabel = 'Thêm bản ghi',
  viewModes,
  activeViewMode,
  onViewModeChange,

  // Excel Interactivity & Advanced Features
  enableExcelMode = true,
  editable: controlledEditable,
  onCellsChange,
  onBatchUpdate,
  onAutoAddRows,
  allowDragToFill = true,
  allowClipboard = true,
  allowHistory = true,
  editOnSingleClick = false,
  gridRef,
  showColumnLetters = false,
  onInsertRowAbove,
  onInsertRowBelow,
  onDeleteRow,

  // Find & Replace (opt-in; default hidden)
  enableFindReplace = false,
  enableFormulaBar = false,
  enableFormulaBarToggle = false, // Tắt mặc định: không hiện nút fx / thanh công thức
  enableExcelShortcutsHelp = true,


  // Column Resizing & Reordering
  enableColumnResizing = true,
  columnWidths: controlledColumnWidths,
  onColumnWidthsChange: controlledOnColumnWidthsChange,
  enableColumnReordering = true,
  columnOrder: controlledColumnOrder,
  onColumnOrderChange: controlledOnColumnOrderChange,
  headerCase = 'default',
}: DataGridProps<T>) {

  const tableContainerRef = useRef<HTMLDivElement>(null);
  const currentUserId = useAuthStore((s) => s.user?.id);
  // Theo dõi class `.dark` trên <html> để định dạng có điều kiện (inline style) cập nhật tức thì khi đổi Light/Dark mode.
  const [, setThemeObserverTick] = useState(0);
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => setThemeObserverTick((t) => t + 1));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  // Pagination internal state
  const [internalPage, setInternalPage] = useState(1);
  const [internalPageSize, setInternalPageSize] = useState(controlledPageSize);
  const [showFormulaBar, setShowFormulaBar] = useState(enableFormulaBar);
  // 1. Internal state fallbacks (for uncontrolled usage)
  const [internalConditionalRules, setInternalConditionalRules] = useState<ConditionalColorRule[]>(() => {
    const raw = getGridStorageItem(gridStorageKey, 'rules', useAuthStore.getState().user?.id);
    if (raw !== null) {
      try {
        return JSON.parse(raw);
      } catch (e) {
        // ignore
      }
    }
    return defaultConditionalRules ?? [];
  });

  useEffect(() => {
    if (gridStorageKey) {
      const raw = getGridStorageItem(gridStorageKey, 'rules', currentUserId);
      if (raw !== null) {
        try {
          setInternalConditionalRules(JSON.parse(raw));
          return;
        } catch (e) {
          // ignore
        }
      }
      if (defaultConditionalRules) {
        setInternalConditionalRules(defaultConditionalRules);
      }
    }
  }, [gridStorageKey, currentUserId]);

  const conditionalRules = controlledConditionalRules ?? internalConditionalRules;
  const setConditionalRules = (newRules: ConditionalColorRule[]) => {
    if (controlledOnConditionalRulesChange) {
      controlledOnConditionalRulesChange(newRules);
    } else {
      setInternalConditionalRules(newRules);
    }
    setGridStorageItem(gridStorageKey, 'rules', JSON.stringify(newRules), currentUserId);
  };

  const [internalRowHeight, setInternalRowHeight] = useState<RowHeightMode>(() => {
    const saved = getGridStorageItem(gridStorageKey, 'row_height', useAuthStore.getState().user?.id) as RowHeightMode | null;
    if (saved && ['compact', 'normal', 'tall', 'relaxed'].includes(saved)) {
      return saved;
    }
    return defaultRowHeight;
  });

  useEffect(() => {
    if (controlledRowHeight === undefined) {
      const saved = getGridStorageItem(gridStorageKey, 'row_height', currentUserId) as RowHeightMode | null;
      if (saved && ['compact', 'normal', 'tall', 'relaxed'].includes(saved)) {
        setInternalRowHeight(saved);
        return;
      }
      setInternalRowHeight(defaultRowHeight);
    }
  }, [defaultRowHeight, gridStorageKey, controlledRowHeight, currentUserId]);
  const [internalGroupBy, setInternalGroupBy] = useState<string>(defaultGroupBy ?? 'none');
  const [internalSortState, setInternalSortState] = useState<DataGridSortState>({
    field: '',
    direction: 'asc',
  });
  const [internalSearchQuery, setInternalSearchQuery] = useState('');
  const [internalFilters, setInternalFilters] = useState<DataGridFilterCondition[]>([]);
  const [internalColumnFilters, setInternalColumnFilters] = useState<Record<string, string>>({});
  const [internalSelectedIds, setInternalSelectedIds] = useState<string[]>([]);

  // Column visibility & pinning — persisted per user as EXPLICIT choices only (see columnStatePersistence.ts):
  // columns unknown to the saved state (new release, dynamic columns) fall back to their defaults.
  const loadVisibilityPrefs = (userId: number | string | null | undefined) => {
    const raw = getGridStorageItem(gridStorageKey, 'visibility', userId);
    const result = parseVisibilityPrefs(raw, columns);
    if (result.migrated) {
      setGridStorageItem(gridStorageKey, 'visibility', JSON.stringify(result.prefs), userId);
    }
    return result;
  };
  const pendingLegacyVisibilityRef = useRef<string[] | undefined>(undefined);
  const [internalVisibilityPrefs, setInternalVisibilityPrefs] = useState<VisibilityPrefs>(() => {
    const result = loadVisibilityPrefs(useAuthStore.getState().user?.id);
    pendingLegacyVisibilityRef.current = result.pendingLegacy;
    return result.prefs;
  });

  const loadPinnedPrefs = (userId: number | string | null | undefined) => {
    const raw = getGridStorageItem(gridStorageKey, 'pinned', userId);
    const result = parsePinnedPrefs(raw, columns);
    if (result.migrated && result.prefs) {
      setGridStorageItem(gridStorageKey, 'pinned', JSON.stringify(result.prefs), userId);
    }
    return result.prefs;
  };
  const [internalPinnedPrefs, setInternalPinnedPrefs] = useState<PinnedPrefs | null>(() =>
    loadPinnedPrefs(useAuthStore.getState().user?.id)
  );

  // Reload saved column state when the grid key or logged-in user changes (not on every columns change,
  // otherwise dynamic columns would be re-filtered against an allow-list).
  const columnStateLoadedForRef = useRef(`${gridStorageKey ?? ''}|${currentUserId ?? ''}`);
  useEffect(() => {
    const loadKey = `${gridStorageKey ?? ''}|${currentUserId ?? ''}`;
    if (columnStateLoadedForRef.current === loadKey) return;
    columnStateLoadedForRef.current = loadKey;
    const vis = loadVisibilityPrefs(currentUserId);
    pendingLegacyVisibilityRef.current = vis.pendingLegacy;
    setInternalVisibilityPrefs(vis.prefs);
    setInternalPinnedPrefs(loadPinnedPrefs(currentUserId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridStorageKey, currentUserId]);

  // Legacy visible-id list saved while columns were not yet defined: migrate once columns arrive.
  useEffect(() => {
    const legacy = pendingLegacyVisibilityRef.current;
    if (!legacy || columns.length === 0) return;
    pendingLegacyVisibilityRef.current = undefined;
    const migrated = migrateLegacyVisibility(legacy, columns);
    setInternalVisibilityPrefs(migrated);
    setGridStorageItem(gridStorageKey, 'visibility', JSON.stringify(migrated), currentUserId);
  }, [columns, gridStorageKey, currentUserId]);

  const internalVisibleColumnIds = useMemo(
    () => resolveVisibleColumnIds(columns, internalVisibilityPrefs),
    [columns, internalVisibilityPrefs]
  );
  const internalPinnedColumnIds = useMemo(
    () => resolvePinnedColumnIds(columns, internalPinnedPrefs),
    [columns, internalPinnedPrefs]
  );

  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(
    defaultCollapsedGroups
  );

  // Effective state resolution
  const page = controlledPage ?? internalPage;
  const pageSize = controlledPageSize ?? internalPageSize;
  const setPage = controlledOnPageChange ?? setInternalPage;
  const setPageSize = controlledOnPageSizeChange ?? setInternalPageSize;

  const rowHeight = controlledRowHeight ?? internalRowHeight;
  const setRowHeight = (newHeight: RowHeightMode) => {
    if (controlledOnRowHeightChange) {
      controlledOnRowHeightChange(newHeight);
    } else {
      setInternalRowHeight(newHeight);
    }
    setGridStorageItem(gridStorageKey, 'row_height', newHeight, currentUserId);
  };

  const groupBy = controlledGroupBy ?? internalGroupBy;
  const setGroupBy = controlledOnGroupByChange ?? setInternalGroupBy;

  const sortState = controlledSortState ?? internalSortState;
  const setSortState = controlledOnSortChange ?? setInternalSortState;

  const searchQuery = controlledSearchQuery ?? internalSearchQuery;
  const setSearchQuery = controlledOnSearchQueryChange ?? setInternalSearchQuery;

  const filters = controlledFilters ?? internalFilters;
  const setFilters = controlledOnFiltersChange ?? setInternalFilters;

  const columnFilters = controlledColumnFilters ?? internalColumnFilters;
  const setColumnFilters = controlledOnColumnFiltersChange ?? setInternalColumnFilters;

  const selectedIds = controlledSelectedIds ?? internalSelectedIds;
  const setSelectedIds = controlledOnSelectionChange ?? setInternalSelectedIds;

  const visibleColumnIds = controlledVisibleColumnIds ?? internalVisibleColumnIds;
  const setVisibleColumnIds = (
    idsOrUpdater: string[] | ((prev: string[]) => string[])
  ) => {
    const next = typeof idsOrUpdater === 'function' ? idsOrUpdater(visibleColumnIds) : idsOrUpdater;
    const nextPrefs = applyVisibleColumnIds(internalVisibilityPrefs, columns, next);
    setInternalVisibilityPrefs(nextPrefs);
    setGridStorageItem(gridStorageKey, 'visibility', JSON.stringify(nextPrefs), currentUserId);
    controlledOnVisibleColumnIdsChange?.(next);
  };

  const isMobileViewport = useMediaQuery('(max-width: 639px)');
  const viewportFit = useViewportFitHeight({ enabled: fitViewport });
  const rawPinnedColumnIds = controlledPinnedColumnIds ?? internalPinnedColumnIds;
  const pinnedColumnIds = useMemo(
    () => (isMobileViewport ? { left: [], right: [] } : rawPinnedColumnIds),
    [isMobileViewport, rawPinnedColumnIds]
  );
  const setPinnedColumnIds = (
    pinnedOrUpdater:
      | { left: string[]; right: string[] }
      | ((prev: { left: string[]; right: string[] }) => { left: string[]; right: string[] })
  ) => {
    const next = typeof pinnedOrUpdater === 'function' ? pinnedOrUpdater(rawPinnedColumnIds) : pinnedOrUpdater;
    const nextPrefs = applyPinnedColumnIds(internalPinnedPrefs, columns, next);
    setInternalPinnedPrefs(nextPrefs);
    setGridStorageItem(gridStorageKey, 'pinned', JSON.stringify(nextPrefs), currentUserId);
    controlledOnPinnedColumnIdsChange?.(next);
  };

  // 1b. Column Widths (Resizing) with LocalStorage persistence (user-scoped)
  const [internalColumnWidths, setInternalColumnWidths] = useState<Record<string, number>>(() => {
    const raw = getGridStorageItem(gridStorageKey, 'widths', useAuthStore.getState().user?.id);
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch (e) { }
    }
    return {};
  });

  const columnWidths = controlledColumnWidths ?? internalColumnWidths;
  const setColumnWidths = (
    widthsOrUpdater: Record<string, number> | ((prev: Record<string, number>) => Record<string, number>)
  ) => {
    if (typeof widthsOrUpdater === 'function') {
      setInternalColumnWidths((prev) => {
        const next = widthsOrUpdater(prev);
        setGridStorageItem(gridStorageKey, 'widths', JSON.stringify(next), currentUserId);
        controlledOnColumnWidthsChange?.(next);
        return next;
      });
    } else {
      setInternalColumnWidths(widthsOrUpdater);
      setGridStorageItem(gridStorageKey, 'widths', JSON.stringify(widthsOrUpdater), currentUserId);
      controlledOnColumnWidthsChange?.(widthsOrUpdater);
    }
  };

  // Helper to extract pixel width for a column
  const getColWidthNumber = useCallback(
    (col: DataGridColumn<T>): number => {
      // Header minimum width so title is NEVER truncated
      const headerMin = getHeaderRequiredWidth(col, {
        showColumnLetters,
        enableColumnReordering,
      });

      const effectiveMin = Math.max(col.minWidth || 70, headerMin);
      const clamp = (val: number) => {
        let res = val;
        if (res < effectiveMin) res = effectiveMin;
        if (col.maxWidth && res > col.maxWidth) res = col.maxWidth;
        return res;
      };

      if (columnWidths[col.id] !== undefined) {
        return clamp(columnWidths[col.id]);
      }
      if (typeof col.width === 'number') {
        return clamp(Math.max(col.width, effectiveMin));
      }
      if (typeof col.width === 'string') {
        if (col.width.endsWith('px')) {
          const parsed = parseInt(col.width, 10);
          if (!isNaN(parsed)) return clamp(Math.max(parsed, effectiveMin));
        }
        const twMap: Record<string, number> = {
          'w-12': 48,
          'w-14': 56,
          'w-16': 64,
          'w-20': 80,
          'w-24': 96,
          'w-28': 112,
          'w-32': 128,
          'w-36': 144,
          'w-40': 160,
          'w-44': 176,
          'w-48': 192,
          'w-52': 208,
          'w-56': 224,
          'w-60': 240,
          'w-64': 256,
          'w-72': 288,
          'w-80': 320,
          'w-96': 384,
        };
        if (twMap[col.width]) return clamp(Math.max(twMap[col.width], headerMin));
      }
      return clamp(Math.max(144, headerMin));
    },
    [columnWidths, showColumnLetters, enableColumnReordering]
  );

  // 1c. Column Order (Drag and Drop Reordering) with LocalStorage persistence (user-scoped)
  const [internalColumnOrder, setInternalColumnOrder] = useState<string[]>(() => {
    const raw = getGridStorageItem(gridStorageKey, 'order', useAuthStore.getState().user?.id);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (e) { }
    }
    return columns.map((c) => c.id);
  });

  useEffect(() => {
    setInternalColumnOrder((prev) => {
      const existing = new Set(prev);
      const newCols = columns.filter((c) => !existing.has(c.id)).map((c) => c.id);
      if (newCols.length > 0) {
        return [...prev, ...newCols];
      }
      return prev;
    });
  }, [columns]);

  const currentColumnOrder = controlledColumnOrder ?? internalColumnOrder;
  const setColumnOrder = (order: string[]) => {
    setInternalColumnOrder(order);
    setGridStorageItem(gridStorageKey, 'order', JSON.stringify(order), currentUserId);
    controlledOnColumnOrderChange?.(order);
  };

  // Column Resizing interactive state
  const [resizingColId, setResizingColId] = useState<string | null>(null);
  const [currentResizingWidth, setCurrentResizingWidth] = useState<number | null>(null);

  const handleResizeMouseDown = (e: React.MouseEvent, colId: string) => {
    if (!enableColumnResizing) return;
    e.preventDefault();
    e.stopPropagation();

    const col = columns.find((c) => c.id === colId);
    if (!col) return;

    const startX = e.clientX;
    const startW = getColWidthNumber(col);
    setResizingColId(colId);
    setCurrentResizingWidth(startW);

    const onMouseMove = (moveEvent: MouseEvent) => {
      moveEvent.preventDefault();
      const deltaX = moveEvent.clientX - startX;
      const headerMin = getHeaderRequiredWidth(col, { showColumnLetters, enableColumnReordering });
      const minW = Math.max(col.minWidth || 70, headerMin);
      const maxW = col.maxWidth || 1200;
      const newW = Math.max(minW, Math.min(maxW, Math.round(startW + deltaX)));

      setCurrentResizingWidth(newW);
      setColumnWidths((prev) => ({
        ...prev,
        [colId]: newW,
      }));
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setResizingColId(null);
      setCurrentResizingWidth(null);
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const handleResizeDoubleClick = (e: React.MouseEvent, colId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const col = columns.find((c) => c.id === colId);
    if (!col) return;
    const autoWidth = calculateAutoFitColumnWidth(col, data, 100, {
      showColumnLetters,
      enableColumnReordering,
    });
    setColumnWidths((prev) => ({
      ...prev,
      [colId]: autoWidth,
    }));
  };

  const handleAutoFitAllColumns = useCallback(() => {
    const nextWidths: Record<string, number> = {};
    columns.forEach((col) => {
      nextWidths[col.id] = calculateAutoFitColumnWidth(col, data, 100, {
        showColumnLetters,
        enableColumnReordering,
      });
    });
    setColumnWidths(nextWidths);
  }, [columns, data, showColumnLetters, enableColumnReordering, setColumnWidths]);


  // Drag-and-Drop Column Reordering interactive state
  const [draggedColId, setDraggedColId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    colId: string;
    position: 'before' | 'after';
  } | null>(null);

  const handleColDragStart = (e: React.DragEvent, colId: string) => {
    if (!enableColumnReordering || resizingColId) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.setData('text/plain', colId);
    e.dataTransfer.effectAllowed = 'move';
    setDraggedColId(colId);
  };

  const handleColDragOver = (e: React.DragEvent, colId: string) => {
    if (!enableColumnReordering || !draggedColId || draggedColId === colId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';

    const rect = e.currentTarget.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const isBefore = mouseX < rect.width / 2;

    setDropIndicator({
      colId,
      position: isBefore ? 'before' : 'after',
    });
  };

  const handleColDragLeave = (e: React.DragEvent, colId: string) => {
    if (dropIndicator && colId && dropIndicator.colId === colId) {
      const rect = e.currentTarget.getBoundingClientRect();
      if (
        e.clientX < rect.left ||
        e.clientX >= rect.right ||
        e.clientY < rect.top ||
        e.clientY >= rect.bottom
      ) {
        setDropIndicator(null);
      }
    }
  };

  const handleColDrop = (e: React.DragEvent, colId: string) => {
    e.preventDefault();
    if (!enableColumnReordering || !draggedColId || draggedColId === colId) {
      setDraggedColId(null);
      setDropIndicator(null);
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const isBefore = mouseX < rect.width / 2;

    const newOrder = [...currentColumnOrder];
    const sourceIdx = newOrder.indexOf(draggedColId);
    if (sourceIdx !== -1) {
      newOrder.splice(sourceIdx, 1);
    }
    const targetIdx = newOrder.indexOf(colId);
    if (targetIdx !== -1) {
      const insertIdx = isBefore ? targetIdx : targetIdx + 1;
      newOrder.splice(insertIdx, 0, draggedColId);
    }

    setColumnOrder(newOrder);
    setDraggedColId(null);
    setDropIndicator(null);
  };

  const handleColDragEnd = () => {
    setDraggedColId(null);
    setDropIndicator(null);
  };

  useEffect(() => {
    setPage(1);
  }, [searchQuery, filters, columnFilters, groupBy]);

  // Toggle single column visibility
  const toggleColumnVisibility = (colId: string) => {
    if (visibleColumnIds.includes(colId)) {
      setVisibleColumnIds(visibleColumnIds.filter((id) => id !== colId));
    } else {
      setVisibleColumnIds([...visibleColumnIds, colId]);
    }
  };

  const showAllColumns = () => {
    setVisibleColumnIds(columns.map((c) => c.id));
  };

  const resetColumns = () => {
    setVisibleColumnIds(columns.filter((c) => !c.hidden).map((c) => c.id));
    const defaultPinned = {
      left: columns.filter((c) => c.pinned === 'left').map((c) => c.id),
      right: columns.filter((c) => c.pinned === 'right').map((c) => c.id),
    };
    setPinnedColumnIds(defaultPinned);
    setColumnOrder(columns.map((c) => c.id));
    setColumnWidths({});
    removeGridStorageItem(gridStorageKey, 'visibility', currentUserId);
    removeGridStorageItem(gridStorageKey, 'pinned', currentUserId);
    removeGridStorageItem(gridStorageKey, 'order', currentUserId);
    removeGridStorageItem(gridStorageKey, 'widths', currentUserId);
    // Back to pure defaults: future columns follow their own definitions again.
    setInternalVisibilityPrefs({ v: 2, hidden: [], shown: [] });
    setInternalPinnedPrefs(null);
  };

  // Toggle pin column (freeze left / unpin)
  const togglePinColumn = (colId: string) => {
    if (rawPinnedColumnIds.left.includes(colId)) {
      setPinnedColumnIds({
        ...rawPinnedColumnIds,
        left: rawPinnedColumnIds.left.filter((id) => id !== colId),
      });
    } else if (rawPinnedColumnIds.right?.includes(colId)) {
      setPinnedColumnIds({
        ...rawPinnedColumnIds,
        right: rawPinnedColumnIds.right.filter((id) => id !== colId),
      });
    } else {
      setPinnedColumnIds({
        ...rawPinnedColumnIds,
        left: [...rawPinnedColumnIds.left, colId],
      });
    }
  };

  // Direct header sort cycle: none -> asc -> desc -> none
  const handleHeaderSort = (field: string) => {
    if (sortState.field !== field) {
      setSortState({ field, direction: 'asc' });
    } else if (sortState.direction === 'asc') {
      setSortState({ field, direction: 'desc' });
    } else {
      setSortState({ field: '', direction: 'asc' });
    }
  };

  // 2. Filter & Search Processing
  const effectiveGroupOptions = useMemo<DataGridGroupOption[]>(() => {
    if (groupOptions && groupOptions.length > 0) return groupOptions;
    return columns
      .filter(
        (col) =>
          col.groupable !== false &&
          !['actions', 'action', '__actions', 'quick', 'thao_tac'].includes(col.id.toLowerCase()) &&
          (typeof col.header !== 'string' || col.header.trim().length > 0)
      )
      .map((col) => ({
        key: col.id,
        label:
          typeof col.header === 'string' && col.header.trim()
            ? String(formatHeaderTitle(col.header, headerCase) || col.id)
            : col.id,
        icon: col.icon,
      }));
  }, [groupOptions, columns, headerCase]);

  const isServerPaginated =
    typeof controlledTotalItems === 'number' && Boolean(controlledOnPageChange);

  const filteredData = useMemo(() => {
    if (!data || data.length === 0) return [];

    let result = [...data];

    // Global Search query across row values
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter((row) => {
        return columns.some((col) => {
          const val = getCellValue(row, col);
          if (val === null || val === undefined) return false;
          return String(val).toLowerCase().includes(q);
        });
      });
    }

    // Per-column quick filters
    Object.keys(columnFilters).forEach((colId) => {
      const filterVal = columnFilters[colId]?.toLowerCase().trim();
      if (!filterVal) return;

      const col = columns.find((c) => c.id === colId);
      result = result.filter((row) => {
        const val = col ? getCellValue(row, col) : (row as any)?.[colId];
        if (val === null || val === undefined) return false;
        return String(val).toLowerCase().includes(filterVal);
      });
    });

    // Multi-condition advanced filters (Type-safe Evaluator)
    if (filters && filters.length > 0) {
      result = result.filter((row) => evaluateRowAgainstFilters(row, filters, columns));
    }

    // 3. Sorting
    if (sortState.field && sortState.field !== 'none') {
      const col = columns.find((c) => c.id === sortState.field);
      result.sort((a, b) => {
        let valA: any = col?.filterValueGetter
          ? col.filterValueGetter(a)
          : col?.accessorFn
            ? col.accessorFn(a)
            : col?.accessorKey
              ? (a as any)[col.accessorKey]
              : (a as any)[sortState.field];
        let valB: any = col?.filterValueGetter
          ? col.filterValueGetter(b)
          : col?.accessorFn
            ? col.accessorFn(b)
            : col?.accessorKey
              ? (b as any)[col.accessorKey]
              : (b as any)[sortState.field];

        if (valA === undefined || valA === null) valA = '';
        if (valB === undefined || valB === null) valB = '';

        if (typeof valA === 'number' && typeof valB === 'number') {
          return sortState.direction === 'asc' ? valA - valB : valB - valA;
        }

        const cmp = String(valA).localeCompare(String(valB), 'vi');
        return sortState.direction === 'asc' ? cmp : -cmp;
      });
    }

    return result;
  }, [data, columns, searchQuery, columnFilters, filters, sortState]);

  // 4. Grouping Data & Pagination Slicing
  const groupedData = useMemo<DataGridGroup<T>[]>(() => {
    if (!groupBy || groupBy === 'none') {
      const itemsToRender =
        enablePagination && !isServerPaginated
          ? filteredData.slice((page - 1) * pageSize, page * pageSize)
          : filteredData;
      return [{ groupKey: '__all__', groupLabel: 'Tất cả bản ghi', items: itemsToRender }];
    }

    const groupOpt = effectiveGroupOptions.find((g) => g.key === groupBy);
    const map = new Map<string, { label: string; items: T[]; avatarName?: string; avatarColor?: string }>();

    // Pre-populate predefined groups if specified (e.g. canonical Phases)
    if (groupOpt?.predefinedGroups) {
      groupOpt.predefinedGroups.forEach((pg) => {
        map.set(pg.key, {
          label: pg.label,
          items: [],
          avatarName: pg.avatarName,
          avatarColor: pg.avatarColor,
        });
      });
    }

    filteredData.forEach((row) => {
      let key = '';
      let label = '';
      let avatarName: string | undefined = undefined;
      let avatarColor: string | undefined = undefined;

      if (groupOpt?.getGroupKey) {
        key = groupOpt.getGroupKey(row) || 'Khác';
      } else {
        const col = columns.find((c) => c.id === groupBy);
        const rawVal = col?.accessorFn
          ? col.accessorFn(row)
          : col?.accessorKey
            ? (row as any)[col.accessorKey]
            : (row as any)[groupBy];
        key = rawVal ? String(rawVal) : 'Chưa phân loại';
      }

      if (groupOpt?.getGroupLabel) {
        label = groupOpt.getGroupLabel(row) || key;
      } else {
        label = key;
      }

      if (groupOpt?.getGroupAvatar) {
        const av = groupOpt.getGroupAvatar(row);
        avatarName = av?.name;
        avatarColor = av?.color;
      }

      if (!map.has(key)) {
        map.set(key, { label, items: [], avatarName, avatarColor });
      }
      map.get(key)!.items.push(row);
    });

    let groups = Array.from(map.entries()).map(([key, val]) => ({
      groupKey: key,
      groupLabel: val.label,
      items: val.items,
      avatarName: val.avatarName || val.label,
      avatarColor: val.avatarColor,
    }));

    if (groupOpt?.sortGroups) {
      groups.sort(groupOpt.sortGroups);
    } else if (groupOpt?.groupOrder && groupOpt.groupOrder.length > 0) {
      const orderMap = new Map<string, number>();
      groupOpt.groupOrder.forEach((k, idx) => {
        orderMap.set(k.toLowerCase().trim(), idx);
      });

      const getOrderIndex = (key: string, label: string) => {
        const k = key.toLowerCase().trim();
        const l = label.toLowerCase().trim();
        if (orderMap.has(k)) return orderMap.get(k)!;
        if (orderMap.has(l)) return orderMap.get(l)!;
        return 9999;
      };

      groups.sort((a, b) => {
        const indexA = getOrderIndex(a.groupKey, a.groupLabel);
        const indexB = getOrderIndex(b.groupKey, b.groupLabel);
        if (indexA !== indexB) {
          return indexA - indexB;
        }
        return a.groupLabel.localeCompare(b.groupLabel, 'vi');
      });
    }

    // Optional second grouping level. `items` is re-ordered sub-group by sub-group so that
    // displayRows / Excel coordinates follow the rendered order.
    if (groupOpt?.getSubGroupKey) {
      const subKeyOf = groupOpt.getSubGroupKey;
      const subLabelOf = groupOpt.getSubGroupLabel;
      groups = groups.map((g) => {
        const subMap = new Map<string, { label: string; items: T[] }>();
        g.items.forEach((row) => {
          const sk = subKeyOf(row) || 'Khác';
          if (!subMap.has(sk)) subMap.set(sk, { label: (subLabelOf ? subLabelOf(row) : '') || sk, items: [] });
          subMap.get(sk)!.items.push(row);
        });
        const subGroups: DataGridGroup<T>[] = Array.from(subMap.entries()).map(([k, v]) => ({
          groupKey: k,
          groupLabel: v.label,
          items: v.items,
        }));
        subGroups.sort(groupOpt.sortSubGroups ?? ((a, b) => a.groupLabel.localeCompare(b.groupLabel, 'vi')));
        return { ...g, items: subGroups.flatMap((s) => s.items), subGroups };
      });
    }

    return groups;
  }, [filteredData, groupBy, effectiveGroupOptions, columns, enablePagination, isServerPaginated, page, pageSize]);

  // Selection helpers
  const selectedMap = useMemo(() => {
    const map: Record<string, boolean> = {};
    selectedIds.forEach((id) => {
      map[id] = true;
    });
    return map;
  }, [selectedIds]);

  const toggleSelectRow = (id: string, row?: T) => {
    if (row && isRowSelectable && !isRowSelectable(row)) return;
    if (selectedMap[id]) {
      setSelectedIds(selectedIds.filter((item) => item !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  };

  const selectableRows = useMemo(() => {
    if (!isRowSelectable) return filteredData;
    return filteredData.filter((item) => isRowSelectable(item));
  }, [filteredData, isRowSelectable]);

  const toggleSelectAll = () => {
    if (selectedIds.length === selectableRows.length && selectableRows.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(selectableRows.map((item, idx) => keyExtractor(item, idx)));
    }
  };

  const toggleGroupCollapse = (groupKey: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupKey]: !prev[groupKey] }));
  };

  // Visible columns ordered according to currentColumnOrder with Pinned Left columns first!
  const activeColumns = useMemo(() => {
    const colMap = new Map(columns.map((c) => [c.id, c]));
    const ordered: DataGridColumn<T>[] = [];
    currentColumnOrder.forEach((id) => {
      const c = colMap.get(id);
      if (c) {
        ordered.push(c);
        colMap.delete(id);
      }
    });
    columns.forEach((c) => {
      if (colMap.has(c.id)) {
        ordered.push(c);
      }
    });

    const visible = ordered.filter((col) => visibleColumnIds.includes(col.id));
    if (isMobileViewport) {
      return visible;
    }
    const pinnedLeft = visible.filter((col) => pinnedColumnIds.left.includes(col.id));
    const pinnedRight = visible.filter(
      (col) => pinnedColumnIds.right?.includes(col.id) || col.pinned === 'right'
    );
    const unpinned = visible.filter(
      (col) =>
        !pinnedColumnIds.left.includes(col.id) &&
        !pinnedColumnIds.right?.includes(col.id) &&
        col.pinned !== 'right'
    );
    return [...pinnedLeft, ...unpinned, ...pinnedRight];
  }, [columns, currentColumnOrder, visibleColumnIds, pinnedColumnIds, isMobileViewport]);

  // Calculate sticky left offsets for pinned left columns
  const { pinnedLeftOffsets, lastPinnedLeftId } = useMemo(() => {
    const offsets: Record<string, number> = {};
    let currentLeft = (selectable || showStt) ? 48 : 0; // checkbox/STT column width is 48px

    let lastId = '';
    activeColumns.forEach((col) => {
      if (pinnedColumnIds.left.includes(col.id)) {
        offsets[col.id] = currentLeft;
        const widthNum = getColWidthNumber(col);
        currentLeft += widthNum;
        lastId = col.id;
      }
    });

    return { pinnedLeftOffsets: offsets, lastPinnedLeftId: lastId };
  }, [activeColumns, pinnedColumnIds, selectable, showStt, getColWidthNumber]);

  // Calculate sticky right offsets for pinned right columns
  const { pinnedRightOffsets, firstPinnedRightId } = useMemo(() => {
    const offsets: Record<string, number> = {};
    if (isMobileViewport) {
      return { pinnedRightOffsets: offsets, firstPinnedRightId: '' };
    }
    let currentRight = 0;
    const rightCols = [...activeColumns]
      .filter((c) => pinnedColumnIds.right?.includes(c.id) || c.pinned === 'right')
      .reverse();

    let firstId = '';
    rightCols.forEach((col) => {
      offsets[col.id] = currentRight;
      currentRight += getColWidthNumber(col);
      firstId = col.id;
    });

    return { pinnedRightOffsets: offsets, firstPinnedRightId: firstId };
  }, [activeColumns, pinnedColumnIds, getColWidthNumber, isMobileViewport]);

  // Flat array of currently displayed/expanded rows for Excel 2D coordinate mapping
  const displayRows = useMemo(() => {
    const list: T[] = [];
    groupedData.forEach((group) => {
      const isCollapsed = collapsedGroups[group.groupKey];
      if (isCollapsed) return;
      if (group.subGroups) {
        group.subGroups.forEach((sub) => {
          if (!collapsedGroups[subGroupCollapseKey(group.groupKey, sub.groupKey)]) list.push(...sub.items);
        });
      } else {
        list.push(...group.items);
      }
    });
    return list;
  }, [groupedData, collapsedGroups]);

  const visualRowIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    displayRows.forEach((row, idx) => {
      map.set(keyExtractor(row, idx), idx);
    });
    return map;
  }, [displayRows, keyExtractor]);

  // Excel Interactivity Master Hook (Range selection, copy/paste, drag-to-fill, inline edit, undo/redo)
  const excelGrid = useExcelGrid<T>({
    data: displayRows,
    activeColumns,
    keyExtractor,
    containerRef: tableContainerRef,
    enableExcelMode,
    editable: controlledEditable,
    onCellsChange,
    onBatchUpdate,
    onAutoAddRows,
    allowDragToFill,
    allowClipboard,
    allowHistory,
    editOnSingleClick,
  });

  // Imperative handle for parent to force commit active editor, or trigger undo/redo
  useImperativeHandle(
    gridRef,
    () => ({
      commitEditing: () => {
        excelGrid.commitCurrentEditor();
      },
      undo: () => {
        excelGrid.undo();
      },
      redo: () => {
        excelGrid.redo();
      },
      canUndo: excelGrid.canUndo,
      canRedo: excelGrid.canRedo,
    }),
    [excelGrid]
  );

  // Undo / Redo Toolbar Controls (chỉ hiện khi lưới cho phép chỉnh sửa trực tiếp)
  const excelUndoRedoToolbar = enableExcelMode && excelGrid.isGridEditable ? (
    <div className="flex items-center gap-0.5 mr-1 shrink-0">
      <TooltipProvider delayDuration={200}>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              disabled={!excelGrid.canUndo}
              onClick={excelGrid.undo}
              className="h-[23px] w-[23px] inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/60 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer shadow-2xs"
              title="Hoàn tác (Ctrl+Z)"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="text-xs">
            Hoàn tác (Ctrl+Z)
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              disabled={!excelGrid.canRedo}
              onClick={excelGrid.redo}
              className="h-[23px] w-[23px] inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/60 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer shadow-2xs"
              title="Làm lại (Ctrl+Y)"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="text-xs">
            Làm lại (Ctrl+Y)
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
      <div className="h-3.5 w-px bg-slate-200 dark:bg-slate-700 mx-0.5" />
    </div>
  ) : null;

  // Find/Replace & Context Menu states
  const [isFindReplaceOpen, setIsFindReplaceOpen] = useState<boolean>(false);
  const [findReplaceMode, setFindReplaceMode] = useState<'find' | 'replace'>('find');
  const [contextMenu, setContextMenu] = useState<{
    position: ContextMenuPosition;
    targetCell?: { rowIndex: number; colIndex: number };
    targetRowIndex?: number;
    targetColId?: string;
  } | null>(null);

  const handleOpenFind = useCallback(() => {
    setFindReplaceMode('find');
    setIsFindReplaceOpen(true);
  }, []);

  const handleOpenReplace = useCallback(() => {
    setFindReplaceMode('replace');
    setIsFindReplaceOpen(true);
  }, []);

  // Master key listener on container for Ctrl+F / Ctrl+H
  const handleContainerKeyDown = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    const isInteractive = Boolean(
      target?.closest('input, textarea, [contenteditable="true"]')
    );

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      if (!isInteractive && enableFindReplace) {
        e.preventDefault();
        handleOpenFind();
      }
      // When disabled, let the browser handle native find/replace.
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h') {
      if (!isInteractive && enableFindReplace) {
        e.preventDefault();
        handleOpenReplace();
      }
      return;
    }
    if (!isInteractive) {
      excelGrid.handleKeyDown(e);
    }
  };


  const handleCellContextMenu = (
    e: React.MouseEvent,
    rowIndex: number,
    colIndex: number,
    colId: string
  ) => {
    if (!enableExcelMode) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, textarea, [contenteditable="true"]')) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();

    if (!excelGrid.normalizedRange || !isCellInRange(rowIndex, colIndex, excelGrid.normalizedRange)) {
      excelGrid.navigateToCell({ rowIndex, colIndex });
    }

    setContextMenu({
      position: { x: e.clientX, y: e.clientY },
      targetCell: { rowIndex, colIndex },
      targetRowIndex: rowIndex,
      targetColId: colId,
    });
  };

  const handleHeaderContextMenu = (e: React.MouseEvent, colId: string) => {
    if (!enableExcelMode) return;
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({
      position: { x: e.clientX, y: e.clientY },
      targetColId: colId,
    });
  };

  // Height class mapping
  const heightClass =
    rowHeight === 'compact'
      ? 'h-8 text-xs'
      : rowHeight === 'tall' || rowHeight === 'relaxed'
        ? 'h-12 text-sm'
        : 'h-10 text-xs';

  // Helper to format width style & sticky left
  const getColStyle = (col: DataGridColumn<T>, isHeader: boolean): React.CSSProperties => {
    const style: React.CSSProperties = {};

    const widthPx = getColWidthNumber(col);
    style.width = `${widthPx}px`;
    style.minWidth = `${col.minWidth || Math.min(widthPx, 40)}px`;
    if (col.maxWidth) {
      style.maxWidth = `${col.maxWidth}px`;
    }

    // Sticky Left Pinning
    if (!isMobileViewport && pinnedColumnIds.left.includes(col.id)) {
      style.position = 'sticky';
      style.left = `${pinnedLeftOffsets[col.id] ?? 0}px`;
      style.zIndex = isHeader ? 35 : 20;
      style.isolation = 'isolate';
    }

    // Sticky Right Pinning
    const isPinnedRight =
      !isMobileViewport && (Boolean(pinnedColumnIds.right?.includes(col.id)) || col.pinned === 'right');
    if (isPinnedRight) {
      style.position = 'sticky';
      style.right = `${pinnedRightOffsets[col.id] ?? 0}px`;
      style.zIndex = isHeader ? 35 : 20;
      style.isolation = 'isolate';
    }

    return style;
  };

  const getColWidthClass = (col: DataGridColumn<T>): string => {
    if (columnWidths[col.id] !== undefined) {
      return '';
    }
    if (typeof col.width === 'string' && col.width.startsWith('w-')) {
      return col.width;
    }
    if (!col.width) {
      return 'w-36';
    }
    return '';
  };

  return (
    <div
      ref={viewportFit.ref}
      style={viewportFit.style}
      className={`w-full flex-1 h-full min-h-0 flex flex-col bg-white dark:bg-slate-950 font-sans select-none overflow-hidden ${className}`}
    >
      {/* 1. Reusable Toolbar with Filter, Sort, Visibility, Pinning */}
      {enableToolbar && (
        <DataGridToolbar
          compact={compact}
          hideSearch={hideToolbarSearch}
          columns={columns}
          visibleColumnIds={visibleColumnIds}
          onToggleColumnVisibility={toggleColumnVisibility}
          onShowAllColumns={showAllColumns}
          onResetColumns={resetColumns}
          onAutoFitAllColumns={handleAutoFitAllColumns}
          pinnedColumnIds={pinnedColumnIds}
          onTogglePinColumn={togglePinColumn}
          groupOptions={effectiveGroupOptions}
          groupBy={groupBy}
          onGroupByChange={setGroupBy}
          sortState={sortState}
          onSortChange={setSortState}
          rowHeight={rowHeight}
          onRowHeightChange={setRowHeight}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          filters={filters}
          onFiltersChange={setFilters}
          columnFilters={columnFilters}
          onColumnFiltersChange={setColumnFilters}
          totalCount={data.length}
          filteredCount={filteredData.length}
          onExportCsv={onExportCsv ? () => onExportCsv(filteredData) : undefined}
          onImportCsv={onImportCsv}
          onAddNew={onAddNew}
          addNewLabel={addNewLabel}
          viewModes={viewModes}
          activeViewMode={activeViewMode}
          onViewModeChange={onViewModeChange}
          onOpenFindReplace={enableFindReplace ? handleOpenFind : undefined}
          onUndo={enableExcelMode && excelGrid.isGridEditable ? excelGrid.undo : undefined}
          onRedo={enableExcelMode && excelGrid.isGridEditable ? excelGrid.redo : undefined}
          canUndo={excelGrid.canUndo}
          canRedo={excelGrid.canRedo}
          showFormulaBar={showFormulaBar}
          onToggleFormulaBar={enableFormulaBarToggle ? () => setShowFormulaBar((prev) => !prev) : undefined}
          enableExcelShortcutsHelp={enableExcelShortcutsHelp}
          extraLeft={
            <>
              {excelUndoRedoToolbar}
              {toolbarExtraLeft}
            </>
          }
          extraRight={toolbarExtraRight}
          customFilterChips={customFilterChips}
          onClearCustomFilterChips={onClearCustomFilterChips}
          conditionalRules={conditionalRules}
          onConditionalRulesChange={setConditionalRules}
          enableConditionalFormatting={enableConditionalFormatting}
          enableAdvancedFilter={enableAdvancedFilter}
          data={data}
        />
      )}

      {/* Excel Formula Bar (fx) */}
      {showFormulaBar && enableExcelMode && (
        <GridFormulaBar
          activeCell={excelGrid.activeCell}
          activeColumn={
            excelGrid.activeCell !== null &&
            excelGrid.activeCell.colIndex >= 0 &&
            excelGrid.activeCell.colIndex < activeColumns.length
              ? activeColumns[excelGrid.activeCell.colIndex]
              : null
          }
          activeRow={
            excelGrid.activeCell !== null &&
            excelGrid.activeCell.rowIndex >= 0 &&
            excelGrid.activeCell.rowIndex < displayRows.length
              ? displayRows[excelGrid.activeCell.rowIndex]
              : null
          }
          cellValue={
            excelGrid.activeCell !== null &&
            excelGrid.activeCell.colIndex >= 0 &&
            excelGrid.activeCell.colIndex < activeColumns.length &&
            excelGrid.activeCell.rowIndex >= 0 &&
            excelGrid.activeCell.rowIndex < displayRows.length
              ? getCellValue(displayRows[excelGrid.activeCell.rowIndex], activeColumns[excelGrid.activeCell.colIndex])
              : ''
          }
          isEditable={
            excelGrid.activeCell !== null &&
            excelGrid.activeCell.colIndex >= 0 &&
            excelGrid.activeCell.colIndex < activeColumns.length &&
            excelGrid.activeCell.rowIndex >= 0 &&
            excelGrid.activeCell.rowIndex < displayRows.length
              ? isCellEditable(
                  activeColumns[excelGrid.activeCell.colIndex],
                  displayRows[excelGrid.activeCell.rowIndex],
                  excelGrid.isGridEditable
                )
              : false
          }
          onValueCommit={(newValue) => {
            if (excelGrid.activeCell) {
              excelGrid.commitEditing(newValue);
            }
          }}
          onOpenFindReplace={enableFindReplace ? handleOpenFind : undefined}
          canUndo={excelGrid.canUndo}
          canRedo={excelGrid.canRedo}
          onUndo={excelGrid.undo}
          onRedo={excelGrid.redo}
        />
      )}

      {/* 2. Main Scrollable Table Area */}

      <div
        ref={tableContainerRef}
        tabIndex={0}
        onKeyDown={handleContainerKeyDown}
        onPaste={(e) => {
          const target = e.target as HTMLElement | null;
          const isInteractive = Boolean(
            target?.closest('input, textarea, [contenteditable="true"]')
          );
          if (isInteractive) {
            return;
          }
          e.preventDefault();
          excelGrid.handlePaste(e.clipboardData.getData('text/plain'));
        }}
        onCopy={(e) => {
          const target = e.target as HTMLElement | null;
          const isInteractive = Boolean(
            target?.closest('input, textarea, [contenteditable="true"]')
          );
          if (isInteractive) {
            return;
          }
          const selection = window.getSelection();
          if (selection && selection.toString().trim().length > 0) {
            return;
          }
          if (excelGrid.normalizedRange && !excelGrid.editingCell) {
            e.preventDefault();
            excelGrid.handleCopy();
          }
        }}
        className="flex-1 min-h-0 overflow-auto scrollbar-thin bg-white dark:bg-slate-950 outline-none focus:outline-none"
      >

        <div className="min-w-full w-max min-h-full flex flex-col bg-white dark:bg-slate-950">
          {/* STICKY TABLE HEADER: solid high-contrast bg-slate-100 dark:bg-slate-900 */}
          <div
            className={`sticky top-0 z-30 ${compact ? 'h-8' : 'h-9'} flex items-center bg-slate-100 dark:bg-slate-900 border-b border-slate-300 dark:border-slate-700 font-bold text-slate-800 dark:text-slate-100 divide-x divide-slate-200 dark:divide-slate-800 shadow-xs ${headerCase === 'uppercase' ? 'uppercase tracking-wider text-[11px]' : 'normal-case tracking-normal text-xs'
              }`}
          >
            {/* Selection Checkbox & STT (Always Pinned Left: 0) */}
            {(selectable || showStt) && (
              <div
                style={{
                  position: 'sticky',
                  left: 0,
                  zIndex: 36,
                }}
                className={`w-12 h-9 flex items-center shrink-0 bg-slate-100 dark:bg-slate-900 ${selectable && showStt ? 'justify-between px-2' : 'justify-center'
                  } ${pinnedColumnIds.left.length === 0 ? 'border-r border-slate-200 dark:border-slate-800' : ''
                  }`}
              >
                {selectable ? (
                  <Checkbox
                    checked={selectableRows.length > 0 && selectedIds.length === selectableRows.length}
                    onCheckedChange={toggleSelectAll}
                    aria-label="Chọn tất cả dòng"
                    className="h-3.5 w-3.5 shrink-0"
                  />
                ) : null}
                {showStt && (
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono font-bold select-none pr-0.5">
                    #
                  </span>
                )}
              </div>
            )}

            {/* Columns Header with Direct Sort, Drag & Drop Reordering, Column Resizing & Action Menu */}
            {activeColumns.map((col, colIndex) => {
              const IconComp = col.icon;
              const widthClass = getColWidthClass(col);
              const colStyle = getColStyle(col, true);
              const isPinned = !isMobileViewport && pinnedColumnIds.left.includes(col.id);
              const isLastPinned = col.id === lastPinnedLeftId;
              const isPinnedRight =
                !isMobileViewport && (Boolean(pinnedColumnIds.right?.includes(col.id)) || col.pinned === 'right');
              const isFirstPinnedRight = col.id === firstPinnedRightId;
              const isSorted = sortState.field === col.id;
              const hasColFilter = !!columnFilters[col.id];
              const isDragging = draggedColId === col.id;
              const isResizing = resizingColId === col.id;
              const hasDropBefore = Boolean(dropIndicator && col.id && dropIndicator.colId === col.id && dropIndicator.position === 'before');
              const hasDropAfter = Boolean(dropIndicator && col.id && dropIndicator.colId === col.id && dropIndicator.position === 'after');

              const headerTitleText = typeof col.header === 'string' ? col.header : col.id;
              const headerTooltip = [
                `${getColumnLetter(colIndex)}: ${headerTitleText}`,
                col.editorType && (col.editorType as string) !== 'none' && (col.editable ?? true)
                  ? `Kiểu: ${col.editorType} (Có thể sửa trực tiếp)`
                  : 'Chỉ xem',
                col.sortable !== false
                  ? 'Click để sắp xếp • Shift+Click để chọn cả cột'
                  : 'Shift+Click để chọn cả cột',
              ].filter(Boolean).join('\n');

              return (
                <React.Fragment key={col.id}>
                  {isFirstPinnedRight && (
                    <div className="flex-1 h-9 px-2 flex items-center bg-slate-100 dark:bg-slate-900 border-b border-slate-300 dark:border-slate-700" />
                  )}
                  <div
                    style={colStyle}
                    data-tour={col.headerTourId}
                    draggable={enableColumnReordering && !resizingColId}
                    onDragStart={(e) => handleColDragStart(e, col.id)}
                    onDragOver={(e) => handleColDragOver(e, col.id)}
                    onDragLeave={(e) => handleColDragLeave(e, col.id)}
                    onDrop={(e) => handleColDrop(e, col.id)}
                    onDragEnd={handleColDragEnd}
                    onContextMenu={(e) => handleHeaderContextMenu(e, col.id)}
                    className={`group/col relative h-9 px-2 flex items-center justify-between shrink-0 font-bold text-xs transition-colors select-none text-slate-800 dark:text-slate-100 ${isPinned
                        ? 'shadow-[2px_0_4px_-1px_rgba(0,0,0,0.08)] bg-slate-100 dark:bg-slate-900'
                        : isPinnedRight
                          ? 'shadow-[-2px_0_4px_-1px_rgba(0,0,0,0.08)] bg-slate-100 dark:bg-slate-900'
                          : 'bg-slate-100 dark:bg-slate-900'
                      } hover:bg-slate-200/80 dark:hover:bg-slate-800 ${isLastPinned ? 'border-r-2 border-r-blue-500/40 dark:border-r-blue-400/40' : ''} ${isFirstPinnedRight ? 'border-l-2 border-l-blue-500/40 dark:border-l-blue-400/40' : ''
                      } ${widthClass} ${col.headerClassName || ''
                      } ${isDragging
                        ? 'opacity-40 border-2 border-dashed border-blue-500 bg-blue-50/60 dark:bg-blue-950/40'
                        : ''
                      }`}
                  >
                    {/* Drop Indicator Guide Marker */}
                    {hasDropBefore && (
                      <div className="absolute top-0 bottom-0 left-0 w-1 bg-blue-600 dark:bg-sky-400 z-50 pointer-events-none shadow-[0_0_8px_rgba(37,99,235,0.8)]">
                        <div className="absolute -top-1 -left-[3px] w-2.5 h-2.5 bg-blue-600 dark:bg-sky-400 rounded-full" />
                        <div className="absolute -bottom-1 -left-[3px] w-2.5 h-2.5 bg-blue-600 dark:bg-sky-400 rounded-full" />
                      </div>
                    )}
                    {hasDropAfter && (
                      <div className="absolute top-0 bottom-0 right-0 w-1 bg-blue-600 dark:bg-sky-400 z-50 pointer-events-none shadow-[0_0_8px_rgba(37,99,235,0.8)]">
                        <div className="absolute -top-1 -left-[3px] w-2.5 h-2.5 bg-blue-600 dark:bg-sky-400 rounded-full" />
                        <div className="absolute -bottom-1 -left-[3px] w-2.5 h-2.5 bg-blue-600 dark:bg-sky-400 rounded-full" />
                      </div>
                    )}

                    {/* Left part: Drag Handle, Icon, Header text, Click to sort or Shift+Click to select column */}
                    <div
                      title={headerTooltip}
                      onClick={(e) => {
                        if (e.shiftKey || e.altKey) {
                          excelGrid.handleColHeaderClick(e, colIndex);
                        } else {
                          col.sortable !== false && handleHeaderSort(col.id);
                        }
                      }}
                      className={`flex items-center gap-1.5 flex-1 min-w-0 cursor-pointer select-none hover:text-slate-900 dark:hover:text-slate-100 ${col.align === 'center'
                          ? 'justify-center'
                          : col.align === 'right'
                            ? 'justify-end'
                            : 'justify-start'
                        }`}
                    >
                      {/* Excel Column Letter Badge (A, B, C...) */}
                      {showColumnLetters && (
                        <span className="font-mono text-[10px] font-bold text-slate-600 dark:text-slate-300 select-none mr-1 px-1 py-0.2 rounded bg-slate-200/70 dark:bg-slate-800 shrink-0">
                          {getColumnLetter(colIndex)}
                        </span>
                      )}

                      {/* Column Drag Handle Affordance Icon */}
                      {enableColumnReordering && (
                        <span title="Kéo thả để đổi vị trí cột" className="inline-flex shrink-0">
                          <GripVertical
                            className="w-3 h-3 text-slate-400 dark:text-slate-500 opacity-0 group-hover/col:opacity-100 transition-opacity cursor-grab active:cursor-grabbing -ml-0.5"
                          />
                        </span>
                      )}

                      {IconComp && <IconComp className="w-3.5 h-3.5 text-slate-500 shrink-0" />}
                      <span
                        className="truncate whitespace-nowrap font-bold text-slate-800 dark:text-slate-100"
                        title={typeof col.header === 'string' ? col.header : undefined}
                      >
                        {formatHeaderTitle(col.header, headerCase)}
                      </span>

                      {/* Active or Hover Sort Icon */}
                      {isSorted ? (
                        <span className="text-blue-600 dark:text-sky-400 shrink-0">
                          {sortState.direction === 'asc' ? (
                            <ArrowUp className="w-3 h-3 stroke-[2.5]" />
                          ) : (
                            <ArrowDown className="w-3 h-3 stroke-[2.5]" />
                          )}
                        </span>
                      ) : (
                        col.sortable !== false && (
                          <span className="opacity-0 group-hover/col:opacity-40 hover:!opacity-90 transition-opacity text-slate-400 shrink-0">
                            <ArrowUpDown className="w-2.5 h-2.5" />
                          </span>
                        )
                      )}

                      {/* Active Quick Filter Indicator */}
                      {hasColFilter && (
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-sky-400 shrink-0" title={`Lọc: ${columnFilters[col.id]}`} />
                      )}
                    </div>

                    {/* Right part: Column Action Menu Popover (3-dots) */}
                    <div draggable={false} onMouseDown={(e) => e.stopPropagation()}>
                      <Popover>
                        <PopoverTrigger asChild>
                          <button
                            type="button"
                            className="inline-flex h-[23px] w-[23px] items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 opacity-0 group-hover/col:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer shrink-0 ml-1"
                            title="Tùy chọn cột"
                          >
                            <MoreVertical className="w-3 h-3" />
                          </button>
                        </PopoverTrigger>
                        <PopoverContent
                          className="w-56 p-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl rounded-xl z-50"
                          align="start"
                        >
                          <div className="font-bold text-slate-800 dark:text-slate-100 px-2 py-1 border-b border-slate-100 dark:border-slate-800 mb-1">
                            Cột: {typeof col.header === 'string' ? formatHeaderTitle(col.header, headerCase) : col.id}
                          </div>

                          {/* Select column in Excel mode */}
                          {enableExcelMode && (
                            <button
                              type="button"
                              onClick={() => excelGrid.handleColHeaderClick({} as any, colIndex)}
                              className="w-full text-left px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors cursor-pointer text-slate-600 dark:text-slate-300 mb-1"
                            >
                              <CheckSquare className="w-3.5 h-3.5 text-slate-400" />
                              <span>Chọn toàn bộ cột này</span>
                            </button>
                          )}

                          {/* Auto-fit this column */}
                          <button
                            type="button"
                            onClick={() => {
                              const autoW = calculateAutoFitColumnWidth(col, data, 100, {
                                showColumnLetters,
                                enableColumnReordering,
                              });
                              setColumnWidths((prev) => ({
                                ...prev,
                                [col.id]: autoW,
                              }));
                            }}
                            className="w-full text-left px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors cursor-pointer text-slate-700 dark:text-slate-200 mb-1 font-medium"
                          >
                            <Maximize2 className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                            <span>Tự động vừa vặn cột này</span>
                          </button>

                          {/* Auto-fit all columns */}
                          <button
                            type="button"
                            onClick={handleAutoFitAllColumns}
                            className="w-full text-left px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors cursor-pointer text-slate-700 dark:text-slate-200 mb-1 font-medium"
                          >
                            <Columns className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                            <span>Tự động vừa vặn tất cả cột</span>
                          </button>

                          {/* Reset custom column width */}
                          {columnWidths[col.id] !== undefined && (
                            <button
                              type="button"
                              onClick={() => {
                                setColumnWidths((prev) => {
                                  const next = { ...prev };
                                  delete next[col.id];
                                  return next;
                                });
                              }}
                              className="w-full text-left px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors cursor-pointer text-slate-600 dark:text-slate-300 mb-1"
                            >
                              <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
                              <span>Khôi phục độ rộng mặc định</span>
                            </button>
                          )}

                          {/* Sort options */}
                          {col.sortable !== false && (
                            <>
                              <button
                                type="button"
                                onClick={() => setSortState({ field: col.id, direction: 'asc' })}
                                className="w-full text-left px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between transition-colors cursor-pointer"
                              >
                                <span className="flex items-center gap-1.5">
                                  <ArrowUp className="w-3.5 h-3.5 text-slate-400" />
                                  <span>Sắp xếp A → Z (Tăng dần)</span>
                                </span>
                                {isSorted && sortState.direction === 'asc' && (
                                  <Check className="w-3.5 h-3.5 text-blue-600" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setSortState({ field: col.id, direction: 'desc' })}
                                className="w-full text-left px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between transition-colors cursor-pointer"
                              >
                                <span className="flex items-center gap-1.5">
                                  <ArrowDown className="w-3.5 h-3.5 text-slate-400" />
                                  <span>Sắp xếp Z → A (Giảm dần)</span>
                                </span>
                                {isSorted && sortState.direction === 'desc' && (
                                  <Check className="w-3.5 h-3.5 text-blue-600" />
                                )}
                              </button>
                              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                            </>
                          )}

                          {/* Pin/Freeze Left Option */}
                          <button
                            type="button"
                            onClick={() => togglePinColumn(col.id)}
                            className="w-full text-left px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between transition-colors cursor-pointer"
                          >
                            <span className="flex items-center gap-1.5">
                              {isPinned ? (
                                <>
                                  <PinOff className="w-3.5 h-3.5 text-slate-400" />
                                  <span>Bỏ ghim cột này</span>
                                </>
                              ) : (
                                <>
                                  <Pin className="w-3.5 h-3.5 text-slate-400" />
                                  <span>Ghim cố định sang trái</span>
                                </>
                              )}
                            </span>
                            {isPinned && <Check className="w-3.5 h-3.5 text-blue-600" />}
                          </button>

                          {/* Hide Column Option */}
                          {col.hideable !== false && (
                            <button
                              type="button"
                              onClick={() => toggleColumnVisibility(col.id)}
                              className="w-full text-left px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors cursor-pointer text-slate-600 dark:text-slate-300"
                            >
                              <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                              <span>Ẩn cột này</span>
                            </button>
                          )}

                          {/* Group By this Column Option */}
                          {effectiveGroupOptions.some((g) => g.key === col.id) && (
                            <button
                              type="button"
                              onClick={() => setGroupBy(groupBy === col.id ? 'none' : col.id)}
                              className="w-full text-left px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between transition-colors cursor-pointer text-slate-600 dark:text-slate-300"
                            >
                              <span className="flex items-center gap-1.5">
                                <Layers className="w-3.5 h-3.5 text-slate-400" />
                                <span>{groupBy === col.id ? 'Bỏ gom nhóm cột này' : 'Gom nhóm theo cột này'}</span>
                              </span>
                              {groupBy === col.id && <Check className="w-3.5 h-3.5 text-blue-600" />}
                            </button>
                          )}

                          {/* Quick Column Filter Box */}
                          {col.filterable !== false && (
                            <>
                              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                              <div className="px-1 py-1">
                                <label className="text-[10px] text-slate-400 font-semibold mb-1 block">
                                  Lọc nhanh cột này
                                </label>
                                <div className="relative">
                                  <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
                                  <input
                                    type="text"
                                    placeholder="Nhập giá trị lọc..."
                                    value={columnFilters[col.id] || ''}
                                    onChange={(e) =>
                                      setColumnFilters({
                                        ...columnFilters,
                                        [col.id]: e.target.value,
                                      })
                                    }
                                    className="w-full h-[23px] pl-6 pr-6 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 outline-none focus:ring-1 focus:ring-blue-500"
                                  />
                                  {columnFilters[col.id] && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setColumnFilters({
                                          ...columnFilters,
                                          [col.id]: '',
                                        })
                                      }
                                      className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            </>
                          )}
                        </PopoverContent>
                      </Popover>
                    </div>

                    {/* Column Resizing Handle */}
                    {enableColumnResizing && (
                      <div
                        onMouseDown={(e) => handleResizeMouseDown(e, col.id)}
                        onDoubleClick={(e) => handleResizeDoubleClick(e, col.id)}
                        draggable={false}
                        title="Kéo để đổi độ rộng • Nhấp đúp để tự động vừa vặn (Auto-fit)"
                        className={`absolute right-0 top-0 bottom-0 w-3 cursor-col-resize z-40 select-none flex items-center justify-center group/resizer hover:bg-blue-500/20 active:bg-blue-500/40 transition-colors ${isResizing ? 'bg-blue-500/30' : ''
                          }`}
                      >
                        <div
                          className={`w-[2px] rounded-full transition-colors ${isResizing
                              ? 'bg-blue-600 dark:bg-sky-400 h-full shadow-[0_0_6px_rgba(37,99,235,0.8)]'
                              : 'h-4 bg-transparent group-hover/resizer:bg-blue-500 dark:group-hover/resizer:bg-sky-400'
                            }`}
                        />
                        {/* Floating Width Indicator Tooltip */}
                        {isResizing && (
                          <div className="absolute bottom-full mb-1 right-0 px-1.5 py-0.5 bg-slate-900 dark:bg-slate-800 text-white text-[10px] font-mono rounded shadow pointer-events-none z-50 whitespace-nowrap border border-slate-700">
                            {currentResizingWidth}px
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </React.Fragment>
              );
            })}

            {/* Flexible buffer space when no pinned right columns */}
            {!firstPinnedRightId && (
              <div className="flex-1 h-9 px-2 flex items-center bg-slate-100 dark:bg-slate-900" />
            )}
          </div>

          {/* TABLE BODY CONTENT */}
          <div className="flex-1 flex flex-col bg-white dark:bg-slate-950">
            {loading ? (
              <div className="h-48 flex flex-col items-center justify-center gap-2 text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                <span className="text-xs font-medium">Đang tải dữ liệu...</span>
              </div>
            ) : isError ? (
              <div className="h-48 flex flex-col items-center justify-center gap-3 p-6 text-center">
                <AlertCircle className="w-8 h-8 text-rose-500" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                    Không thể tải dữ liệu
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs">
                    {errorMessage}
                  </p>
                </div>
                {onRetry && (
                  <button
                    type="button"
                    onClick={onRetry}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Thử lại
                  </button>
                )}
              </div>
            ) : filteredData.length === 0 && !(groupBy !== 'none' && groupOptions.some((g) => g.key === groupBy && g.predefinedGroups && g.predefinedGroups.length > 0)) ? (
              <div className="h-48 flex flex-col items-center justify-center gap-2 text-slate-400 p-6 text-center">
                <AlertCircle className="w-7 h-7 text-slate-300 dark:text-slate-600" />
                <span className="text-xs font-medium">{emptyText}</span>
                {(filters.length > 0 || Object.keys(columnFilters).some((k) => !!columnFilters[k]) || Boolean(searchQuery.trim())) && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilters([]);
                      setColumnFilters({});
                      setSearchQuery('');
                    }}
                    className="mt-1 px-3 py-1 text-xs font-semibold rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-blue-600 dark:text-sky-400 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer transition-colors shadow-2xs"
                  >
                    Xóa tất cả bộ lọc
                  </button>
                )}
              </div>
            ) : (
              groupedData.map((group) => {
                const isGroupHeaderVisible = groupBy !== 'none' && group.groupKey !== '__all__';
                const isCollapsed = collapsedGroups[group.groupKey];

                return (
                  <div
                    key={group.groupKey}
                    className="border-b border-slate-200/80 dark:border-slate-800"
                  >
                    {/* Collapsible Group Header Row */}
                    {isGroupHeaderVisible && (
                      // Clicking anywhere on the header row toggles the group — including when the
                      // screen supplies its own `renderGroupHeader`. Custom headers must call
                      // `e.stopPropagation()` on their own interactive controls (add-row, menus…)
                      // so those actions do not collapse the group.
                      <div
                        role="button"
                        tabIndex={0}
                        aria-expanded={!isCollapsed}
                        aria-label={`${isCollapsed ? 'Mở rộng' : 'Thu gọn'} nhóm ${group.groupLabel}`}
                        data-testid={`datagrid-group-header-${group.groupKey}`}
                        onClick={() => toggleGroupCollapse(group.groupKey)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleGroupCollapse(group.groupKey);
                          }
                        }}
                        style={{ position: 'sticky', top: '36px', zIndex: 25 }}
                        className="flex items-center h-8 bg-slate-100 dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer border-y border-slate-200 dark:border-slate-800 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors select-none shadow-2xs"
                      >
                        <div
                          style={{ position: 'sticky', left: 0 }}
                          className="flex items-center px-2.5 h-full shrink-0 max-w-full"
                        >
                          {renderGroupHeader ? (
                            renderGroupHeader({
                              group,
                              isCollapsed,
                              toggleCollapse: () => toggleGroupCollapse(group.groupKey),
                              groupOption: groupOptions.find((g) => g.key === groupBy),
                              onAddRow: onAddRowToGroup ? () => onAddRowToGroup(group.groupKey) : undefined,
                            })
                          ) : (
                            <>
                              {/* The whole header row is the toggle control, so this is a plain
                                  indicator (a nested <button> would be invalid inside role="button"). */}
                              <span
                                aria-hidden="true"
                                className="p-0.5 mr-1.5 text-slate-400 transition-transform"
                              >
                                {isCollapsed ? (
                                  <ChevronRight className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </span>

                              {/* Optional User Avatar for PIC or Category */}
                              <UserAvatar
                                name={group.avatarName || group.groupLabel}
                                className="h-5 w-5 text-[10px] shrink-0 mr-2 shadow-2xs"
                              />

                              <span className="truncate">{group.groupLabel}</span>

                              {/* Badge count */}
                              <span className="ml-2 px-1.5 py-0.2 rounded-full text-[10px] font-semibold bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                                {group.items.length} bản ghi
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Group Rows */}
                    {!isCollapsed && (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800/60">
                        {(group.subGroups ?? [null]).map((sub) => {
                          const subKey = sub ? subGroupCollapseKey(group.groupKey, sub.groupKey) : '';
                          const isSubCollapsed = sub ? !!collapsedGroups[subKey] : false;
                          const segmentItems = sub ? sub.items : group.items;
                          return (
                            <React.Fragment key={subKey || '__rows__'}>
                              {sub && (
                                <div
                                  role="button"
                                  tabIndex={0}
                                  aria-expanded={!isSubCollapsed}
                                  aria-label={`${isSubCollapsed ? 'Mở rộng' : 'Thu gọn'} nhóm con ${sub.groupLabel}`}
                                  data-testid={`datagrid-subgroup-header-${group.groupKey}-${sub.groupKey}`}
                                  onClick={() => toggleGroupCollapse(subKey)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      toggleGroupCollapse(subKey);
                                    }
                                  }}
                                  className="flex items-center h-7 bg-slate-50 dark:bg-slate-900/70 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors select-none"
                                >
                                  <div style={{ position: 'sticky', left: 0 }} className="flex items-center pl-7 pr-2.5 h-full shrink-0 max-w-full">
                                    <span aria-hidden="true" className="p-0.5 mr-1 text-slate-400">
                                      {isSubCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                                    </span>
                                    <span className="truncate">{sub.groupLabel}</span>
                                    <span className="ml-2 px-1.5 rounded-full text-[10px] font-semibold bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300 tabular-nums">
                                      {sub.items.length}
                                    </span>
                                  </div>
                                </div>
                              )}
                              {!isSubCollapsed && segmentItems.map((row, index) => {
                          const rowKey = keyExtractor(row, index);
                          const isSelected = !!selectedMap[rowKey];
                          const highlight = rowHighlight ? rowHighlight(row) : null;
                          const evaluatedFormatting = evaluateConditionalRules(row, conditionalRules, columns);

                          let rowBgClass =
                            'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/80';

                          if (highlight?.isWarning) {
                            rowBgClass =
                              'bg-[#fff1f2] dark:bg-[#1f1319] hover:bg-[#ffe4e6] dark:hover:bg-[#2c1822] border-l-2 border-l-rose-500';
                          } else if (highlight?.isDueSoon) {
                            rowBgClass =
                              'bg-[#fffbeb] dark:bg-[#1f1b11] hover:bg-[#fef3c7] dark:hover:bg-[#2b2414] border-l-2 border-l-amber-500';
                          } else if (highlight?.className) {
                            rowBgClass = highlight.className;
                          }

                          const finalRowStyle: React.CSSProperties = {
                            ...highlight?.style,
                            ...evaluatedFormatting.rowStyle,
                          };

                          if (evaluatedFormatting.rowBorderColor) {
                            finalRowStyle.borderLeft = `3px solid ${evaluatedFormatting.rowBorderColor}`;
                          }

                          const visualRowIndex = visualRowIndexMap.get(rowKey) ?? index;

                          return (
                            <div
                              key={rowKey}
                              style={finalRowStyle}
                              onClick={() => onRowClick?.(row)}
                              onDoubleClick={() => onRowDoubleClick?.(row)}
                              className={`group flex items-center divide-x divide-slate-100 dark:divide-slate-800/60 transition-colors ${heightClass} bg-white dark:bg-slate-900 ${rowBgClass}`}
                            >
                              {/* Selection checkbox & STT (Always Pinned Left: 0) */}
                              {(selectable || showStt) && (
                                <div
                                  style={{
                                    position: 'sticky',
                                    left: 0,
                                    zIndex: 21,
                                    isolation: 'isolate',
                                  }}
                                  onClick={(e) => {
                                    if (isRowSelectable && !isRowSelectable(row)) return;
                                    tableContainerRef.current?.focus({ preventScroll: true });
                                    excelGrid.handleRowHeaderClick(e, visualRowIndex);
                                  }}
                                  className={`group/stt w-12 h-full flex items-center shrink-0 cursor-pointer ${selectable && showStt ? 'justify-between px-2' : 'justify-center'
                                    } ${pinnedColumnIds.left.length === 0 ? 'border-r border-slate-100 dark:border-slate-800/60' : ''
                                    }`}
                                  title="Bấm để chọn toàn bộ hàng này"
                                >
                                  <PinnedCellBackdrop
                                    tint={`${rowBgClass} group-hover/stt:bg-slate-100/60 dark:group-hover/stt:bg-slate-800/60`}
                                  />
                                  {selectable && (
                                    <div onClick={(e) => e.stopPropagation()}>
                                      {isRowSelectable && !isRowSelectable(row) ? (
                                        <span
                                          className="inline-flex items-center justify-center w-3.5 h-3.5 text-[11px] text-slate-300 dark:text-slate-600 select-none cursor-not-allowed font-medium"
                                          title="Công việc WBS dự án không thể xóa"
                                          aria-label="Không thể chọn"
                                        >
                                          —
                                        </span>
                                      ) : (
                                        <Checkbox
                                          checked={isSelected}
                                          onCheckedChange={() => toggleSelectRow(rowKey, row)}
                                          aria-label={`Chọn dòng ${visualRowIndex + 1}`}
                                          className="h-3.5 w-3.5 shrink-0"
                                        />
                                      )}
                                    </div>
                                  )}
                                  {showStt && (
                                    <span className="text-[11px] text-slate-400 font-mono pr-0.5 select-none font-medium">
                                      {visualRowIndex + 1}
                                    </span>
                                  )}
                                </div>
                              )}

                              {/* Column Cells (With Sticky Left for Pinned Columns) */}
                              {activeColumns.map((col, colIndex) => {
                                const widthClass = getColWidthClass(col);
                                const colStyle = getColStyle(col, false);
                                const isPinned = !isMobileViewport && pinnedColumnIds.left.includes(col.id);
                                const isLastPinned = col.id === lastPinnedLeftId;
                                const isPinnedRight =
                                  !isMobileViewport && (Boolean(pinnedColumnIds.right?.includes(col.id)) || col.pinned === 'right');
                                const isFirstPinnedRight = col.id === firstPinnedRightId;
                                const cellFormattingStyle = evaluatedFormatting.cellStyles[col.id];
                                const finalColStyle: React.CSSProperties = {
                                  ...colStyle,
                                  ...cellFormattingStyle,
                                };

                                let rawVal: any = undefined;
                                if (col.accessorFn) rawVal = col.accessorFn(row);
                                else if (col.accessorKey) rawVal = (row as any)[col.accessorKey];

                                const isEditing =
                                  excelGrid.editingCell?.rowIndex === visualRowIndex &&
                                  excelGrid.editingCell?.colIndex === colIndex;

                                const excelCellClasses = excelGrid.getExcelCellClasses(
                                  visualRowIndex,
                                  colIndex
                                );

                                const borders = getCellBorderPlacement(
                                  visualRowIndex,
                                  colIndex,
                                  excelGrid.normalizedRange
                                );

                                const isEditableCell = isCellEditable(col, row, excelGrid.isGridEditable);
                                const isSelectColumn = isEditableCell && (col.editorType === 'select' || !!col.editorOptions);
                                const isActiveCell =
                                  excelGrid.activeCell?.rowIndex === visualRowIndex &&
                                  excelGrid.activeCell?.colIndex === colIndex;

                                const cellTooltip = isEditing
                                  ? undefined
                                  : col.cellTooltip
                                    ? (typeof col.cellTooltip === 'function' ? col.cellTooltip(row, rawVal) : col.cellTooltip)
                                    : enableExcelMode
                                      ? [
                                          `${getColumnLetter(colIndex)}${visualRowIndex + 1}: ${formatHeaderTitle(col.header, headerCase)}`,
                                          // Show the column's display text (e.g. a status label) rather than the stored code.
                                          rawVal !== undefined && rawVal !== null && rawVal !== ''
                                            ? `Giá trị: ${col.formatValue ? col.formatValue(rawVal) : rawVal}`
                                            : undefined,
                                          isEditableCell
                                            ? isSelectColumn
                                              ? 'Nhấp đúp hoặc F2 để chọn từ danh sách'
                                              : 'Nhấp đúp hoặc F2 để sửa trực tiếp'
                                            : undefined,
                                        ].filter(Boolean).join('\n')
                                      : undefined;

                                return (
                                  <React.Fragment key={col.id}>
                                    {isFirstPinnedRight && (
                                      <div className="flex-1 h-full px-2 flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                        {renderRowActions && renderRowActions(row)}
                                      </div>
                                    )}
                                    <div
                                      style={finalColStyle}
                                      title={cellTooltip}
                                      onMouseDown={(e) => {
                                        const isInteractiveTarget = (e.target as HTMLElement)?.closest('input, select, textarea, button, a, [contenteditable="true"], [role="button"]');
                                        if (!isEditableCell && !isInteractiveTarget) {
                                          tableContainerRef.current?.focus({ preventScroll: true });
                                        }
                                        if (!isInteractiveTarget) {
                                          excelGrid.handleCellMouseDown(e, visualRowIndex, colIndex);
                                        }
                                      }}
                                      onClick={(e) => {
                                        const isInteractiveTarget = (e.target as HTMLElement)?.closest('input, select, textarea, button, a, [contenteditable="true"], [role="button"]');
                                        if (!isEditableCell && !isInteractiveTarget) {
                                          tableContainerRef.current?.focus({ preventScroll: true });
                                        }
                                        if (!isInteractiveTarget) {
                                          // Chỉ chặn khi lần bấm là thao tác Excel (kéo chọn, Shift/Ctrl, ô sửa được);
                                          // bấm thường trên ô chỉ đọc vẫn tới onRowClick của dòng.
                                          if (excelGrid.handleCellClick(visualRowIndex, colIndex, e)) {
                                            e.stopPropagation();
                                          }
                                        }
                                      }}
                                      onMouseEnter={() => {
                                        excelGrid.handleCellMouseEnter(visualRowIndex, colIndex);
                                      }}
                                      onDoubleClick={(e) => {
                                        if (isEditableCell) {
                                          e.stopPropagation();
                                          excelGrid.startEditing({ rowIndex: visualRowIndex, colIndex });
                                        }
                                      }}
                                      onContextMenu={(e) => {
                                        handleCellContextMenu(e, visualRowIndex, colIndex, col.id);
                                      }}
                                      className={`group/cell relative h-full px-2.5 flex items-center shrink-0 select-none transition-colors ${isPinned || isPinnedRight
                                          ? isSelected
                                            ? '!bg-emerald-50 dark:!bg-emerald-950 text-slate-800 dark:text-slate-200'
                                            : 'isolate'
                                          : 'bg-inherit'
                                        } ${isPinned
                                          ? 'shadow-[2px_0_4px_-1px_rgba(0,0,0,0.06)]'
                                          : isPinnedRight
                                            ? 'shadow-[-2px_0_4px_-1px_rgba(0,0,0,0.06)] border-l border-l-slate-200/80 dark:border-l-slate-800'
                                            : ''
                                        } ${isLastPinned
                                          ? 'border-r-2 border-r-blue-500/40 dark:border-r-blue-400/40'
                                          : ''
                                        } ${isFirstPinnedRight
                                          ? 'border-l-2 border-l-blue-500/40 dark:border-l-blue-400/40'
                                          : ''
                                        } ${col.align === 'center'
                                          ? 'justify-center text-center'
                                          : col.align === 'right'
                                            ? 'justify-end text-right font-mono'
                                            : 'justify-start'
                                        } ${widthClass} ${col.cellClassName || ''} ${excelCellClasses}`}
                                    >
                                      {(isPinned || isPinnedRight) && !isSelected && !excelCellClasses.includes("!bg-") && (
                                        <PinnedCellBackdrop
                                          tint={rowBgClass}
                                          hoverTint={highlight ? undefined : "group-hover:bg-slate-50 dark:group-hover:bg-slate-800/80"}
                                        />
                                      )}
                                      {isEditing ? (
                                        <ExcelCellEditor
                                          row={row}
                                          column={col}
                                          initialValue={excelGrid.editingInitialValue !== undefined ? excelGrid.editingInitialValue : rawVal}
                                          onChange={excelGrid.handleEditorValueChange}
                                          onCommit={(val, nextAction, selectedOpt) => {
                                            excelGrid.commitEditing(val, nextAction, selectedOpt);
                                          }}
                                          onCancel={excelGrid.cancelEditing}
                                          onPasteMatrix={(text) => {
                                            excelGrid.cancelEditing();
                                            tableContainerRef.current?.focus({ preventScroll: true });
                                            excelGrid.handlePaste(text);
                                          }}
                                        />
                                      ) : (
                                        <>
                                          <div
                                            className={`flex-1 min-w-0 flex items-center overflow-hidden ${
                                              col.align === 'center'
                                                ? 'justify-center text-center'
                                                : col.align === 'right'
                                                  ? 'justify-end text-right'
                                                  : 'justify-start'
                                            }`}
                                          >
                                            {col.cell ? (
                                              col.cell({
                                                row,
                                                value: rawVal,
                                                index,
                                                isSelected,
                                              })
                                            ) : (
                                              <span className="truncate text-slate-700 dark:text-slate-300">
                                                {rawVal !== null && rawVal !== undefined
                                                  ? col.formatValue
                                                    ? col.formatValue(rawVal)
                                                    : String(rawVal)
                                                  : '—'}
                                              </span>
                                            )}
                                          </div>

                                          {/* Dropdown Affordance Chevron Button for Select Columns */}
                                          {enableExcelMode && isSelectColumn && col.showDropdownAffordance !== false && (
                                            <button
                                              type="button"
                                              onMouseDown={(e) => {
                                                e.stopPropagation();
                                              }}
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                excelGrid.startEditing({ rowIndex: visualRowIndex, colIndex });
                                              }}
                                              className={`ml-1 p-0.5 rounded transition-all shrink-0 cursor-pointer ${isActiveCell
                                                  ? 'opacity-100 bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 shadow-2xs'
                                                  : 'opacity-0 group-hover/cell:opacity-80 hover:opacity-100 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700/60'
                                                }`}
                                              title="Nhấp để chọn từ danh sách"
                                            >
                                              <ChevronDown className="w-3 h-3" />
                                            </button>
                                          )}
                                        </>
                                      )}

                                      {/* Excel Fill Handle (Bottom-Right corner of selection range or active cell) */}
                                      {borders.isBottomRight && !isEditing && (
                                        <div
                                          onMouseDown={excelGrid.handleFillHandleMouseDown}
                                          className="absolute -bottom-[4px] -right-[4px] w-2 h-2 bg-emerald-600 dark:bg-emerald-400 border border-white dark:border-slate-900 cursor-crosshair z-40 shadow-xs hover:scale-125 transition-transform"
                                          title="Kéo để điền tự động (Drag to fill)"
                                        />
                                      )}
                                    </div>
                                  </React.Fragment>
                                );
                              })}

                              {/* Flexible buffer & Row Actions on hover when no pinned right columns */}
                              {!firstPinnedRightId && (
                                <div className="flex-1 h-full px-2 flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                  {renderRowActions && renderRowActions(row)}
                                </div>
                              )}
                            </div>
                          );
                        })}
                            </React.Fragment>
                          );
                        })}

                        {/* Add Row Button at group bottom */}
                        {onAddRowToGroup && (
                          <div
                            onClick={() => onAddRowToGroup(group.groupKey)}
                            className="flex items-center h-7 px-3 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer text-slate-400 hover:text-blue-600 transition-colors border-t border-dashed border-slate-200 dark:border-slate-800 select-none"
                          >
                            <div style={{ position: 'sticky', left: 12 }} className="flex items-center">
                              <Plus className="w-3.5 h-3.5 mr-1" />
                              <span className="text-[11px] font-semibold">
                                {addRowToGroupLabel ? addRowToGroupLabel(group.groupLabel) : `Thêm bản ghi vào nhóm ${group.groupLabel}...`}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* STICKY SUMMARY FOOTER (Ghim cố định ở đáy DataGrid, thuần trắng, không cuộn ngang) */}
      {enableFooter && (
        <div
          data-testid="datagrid-footer"
          className={`shrink-0 z-20 ${compact ? 'px-3 py-1.5' : 'px-4 py-2'} border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-nowrap items-center justify-between gap-2 sm:gap-3 min-w-0 whitespace-nowrap text-xs text-slate-500 dark:text-slate-400 shadow-xs`}
        >
          {footerSummary ? (
            // Chân tuỳ biến (thường là ServerPagination): trải hết chiều ngang, bỏ viền/đệm riêng vì chân lưới đã có.
            <div className="w-full min-w-0 [&>nav]:border-t-0 [&>nav]:p-0">
              {footerSummary({
                totalRecords: data.length,
                filteredRecords: filteredData.length,
                selectedCount: selectedIds.length,
                data,
              })}
            </div>
          ) : (
            <>
              {/* 1 hàng duy nhất: nhãn phụ ẩn theo breakpoint (giữ title), chữ dài tự cắt "…" */}
              <div data-footer-summary className="flex flex-nowrap items-center gap-2 sm:gap-3 min-w-0 flex-1 overflow-hidden">
                <span className="truncate min-w-0" title="Tổng số bản ghi">
                  <span className="hidden lg:inline">Tổng số bản ghi: </span>
                  <span className="lg:hidden">Tổng: </span>
                  <strong className="text-slate-900 dark:text-slate-100 tabular-nums">
                    {(isServerPaginated ? (controlledTotalItems ?? data.length) : data.length).toLocaleString('vi-VN')}
                  </strong>
                </span>
                {filteredData.length !== data.length && (
                  <>
                    <span className="shrink-0" aria-hidden="true">•</span>
                    <span className="truncate min-w-0" title={`Đang lọc: ${filteredData.length.toLocaleString('vi-VN')}`}>
                      <span className="hidden md:inline">Đang lọc: </span>
                      <span className="md:hidden">Lọc: </span>
                      <strong className="text-blue-600 dark:text-sky-400 tabular-nums">
                        {filteredData.length.toLocaleString('vi-VN')}
                      </strong>
                    </span>
                  </>
                )}
                {selectedIds.length > 0 && (
                  <>
                    <span className="shrink-0" aria-hidden="true">•</span>
                    <span
                      className="truncate min-w-0 text-blue-600 dark:text-sky-400 font-semibold tabular-nums"
                      title={`Đã chọn: ${selectedIds.length} dòng`}
                    >
                      Đã chọn: {selectedIds.length} dòng
                    </span>
                  </>
                )}
                {(pinnedColumnIds.left.length > 0 || (pinnedColumnIds.right?.length || 0) > 0) && (
                  <>
                    {/* Rule 25 mục 6: trạng thái cố định cột đã thấy trên lưới — chỉ để cho trình đọc màn hình. */}
                    <span
                      className="sr-only"
                      title={`Đang cố định: ${pinnedColumnIds.left.length + (pinnedColumnIds.right?.length || 0)} cột`}
                    >
                      Đang cố định: {pinnedColumnIds.left.length + (pinnedColumnIds.right?.length || 0)} cột
                    </span>
                  </>
                )}
              </div>

              {/* Status Statistics for Selected Range (Excel-like Sum, Avg, Count, Min, Max) */}
              {excelGrid.rangeStats && (
                <div
                  title="Thống kê vùng chọn Excel: Tự động tính Số ô, Tổng (Sum), Trung bình (Average), Min, Max khi quét chọn vùng ô"
                  className="flex flex-nowrap items-center gap-2 min-w-0 shrink px-3 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-300 dark:border-emerald-700/70 text-emerald-900 dark:text-emerald-200 text-[11px] font-mono shadow-xs overflow-x-auto select-none"
                >
                  <span className="font-bold flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300 shrink-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                    Vùng chọn:
                  </span>
                  <span className="shrink-0">
                    Số ô chọn: <strong className="text-emerald-950 dark:text-white font-bold">{excelGrid.rangeStats.totalCells}</strong>
                  </span>
                  {excelGrid.rangeStats.numericCount > 0 && (
                    <>
                      <span className="text-emerald-400 dark:text-emerald-600">•</span>
                      <span className="shrink-0">
                        Tổng (Sum): <strong className="text-emerald-950 dark:text-white font-bold">{excelGrid.rangeStats.sum?.toLocaleString('vi-VN')}</strong>
                      </span>
                      <span className="text-emerald-400 dark:text-emerald-600">•</span>
                      <span className="shrink-0">
                        Trung bình (Avg): <strong className="text-emerald-950 dark:text-white font-bold">{excelGrid.rangeStats.average}</strong>
                      </span>
                      {excelGrid.rangeStats.min !== null && (
                        <>
                          <span className="text-emerald-400 dark:text-emerald-600">•</span>
                          <span className="shrink-0">
                            Min: <strong className="text-emerald-950 dark:text-white font-bold">{excelGrid.rangeStats.min.toLocaleString('vi-VN')}</strong>
                          </span>
                        </>
                      )}
                      {excelGrid.rangeStats.max !== null && (
                        <>
                          <span className="text-emerald-400 dark:text-emerald-600">•</span>
                          <span className="shrink-0">
                            Max: <strong className="text-emerald-950 dark:text-white font-bold">{excelGrid.rangeStats.max.toLocaleString('vi-VN')}</strong>
                          </span>
                        </>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* PAGINATION CONTROLS */}
              {enablePagination && (!groupBy || groupBy === 'none') && (() => {
                const totalCount = isServerPaginated ? (controlledTotalItems ?? filteredData.length) : filteredData.length;
                const totalPagesCount =
                  isServerPaginated && controlledTotalPages && controlledTotalPages > 0
                    ? controlledTotalPages
                    : Math.max(1, Math.ceil(totalCount / Math.max(1, pageSize)));
                return (
                  <div data-footer-pagination className="flex flex-nowrap items-center gap-2 sm:gap-3 shrink-0">
                    {(!isServerPaginated || Boolean(controlledOnPageSizeChange)) && (
                      <div className="flex items-center gap-1.5 text-xs text-slate-500">
                        <span className="hidden xl:inline">Số hàng:</span>
                        <select
                          aria-label="Số hàng mỗi trang"
                          value={pageSize}
                          onChange={(e) => {
                            const newSize = Number(e.target.value);
                            setPageSize(newSize);
                            setPage(1);
                          }}
                          className={`${compact ? 'h-[22px] text-xs' : 'h-[23px] text-xs'} px-2 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500`}
                        >
                          {pageSizeOptions.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt} / trang
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="hidden sm:block text-xs text-slate-500 tabular-nums">
                      {totalCount === 0 ? (
                        '0 - 0 / 0'
                      ) : (
                        `${(page - 1) * pageSize + 1} - ${Math.min(
                          page * pageSize,
                          totalCount
                        )} / ${totalCount.toLocaleString('vi-VN')}`
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => setPage(1)}
                        className={`${compact ? 'h-[22px] w-6.5' : 'h-[23px] w-[23px]'} flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer`}
                        title="Trang đầu"
                        aria-label="Trang đầu"
                      >
                        <ChevronsLeft className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => setPage(Math.max(1, page - 1))}
                        className={`${compact ? 'h-[22px] w-6.5' : 'h-[23px] w-[23px]'} flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer`}
                        title="Trang trước"
                        aria-label="Trang trước"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <span className="px-1.5 text-xs font-medium tabular-nums text-slate-700 dark:text-slate-300">
                        Trang {page} / {totalPagesCount}
                      </span>
                      <button
                        type="button"
                        disabled={page >= totalPagesCount}
                        onClick={() => setPage(Math.min(totalPagesCount, page + 1))}
                        className={`${compact ? 'h-[22px] w-6.5' : 'h-[23px] w-[23px]'} flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer`}
                        title="Trang sau"
                        aria-label="Trang sau"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={page >= totalPagesCount}
                        onClick={() => setPage(totalPagesCount)}
                        className={`${compact ? 'h-[22px] w-6.5' : 'h-[23px] w-[23px]'} flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer`}
                        title="Trang cuối"
                        aria-label="Trang cuối"
                      >
                        <ChevronsRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })()}

              <div className="text-[11px] text-slate-400 hidden 2xl:block shrink-0">
                ezHR Smart Data Grid
              </div>
            </>
          )}
        </div>
      )}

      {/* 3. Excel Right-Click Context Menu */}
      {contextMenu && (
        <ExcelContextMenu
          position={contextMenu.position}
          onClose={() => setContextMenu(null)}
          onCut={excelGrid.handleCut}
          onCopy={excelGrid.handleCopy}
          onPaste={excelGrid.handlePaste}
          onClear={excelGrid.handleClearValues}
          onInsertRowAbove={
            onInsertRowAbove
              ? () => {
                const rIdx = contextMenu.targetRowIndex ?? excelGrid.activeCell?.rowIndex ?? 0;
                onInsertRowAbove(rIdx);
              }
              : undefined
          }
          onInsertRowBelow={
            onInsertRowBelow
              ? () => {
                const rIdx = (contextMenu.targetRowIndex ?? excelGrid.activeCell?.rowIndex ?? 0) + 1;
                onInsertRowBelow(rIdx);
              }
              : undefined
          }
          onDeleteRow={
            onDeleteRow
              ? () => {
                const rIdx = contextMenu.targetRowIndex ?? excelGrid.activeCell?.rowIndex ?? 0;
                onDeleteRow(rIdx);
              }
              : undefined
          }
          onAutoFitColumn={
            contextMenu.targetColId
              ? () => {
                const targetCol = columns.find((c) => c.id === contextMenu.targetColId);
                if (targetCol) {
                  const autoW = calculateAutoFitColumnWidth(targetCol, data, 100, {
                    showColumnLetters,
                    enableColumnReordering,
                  });
                  setColumnWidths((prev) => ({
                    ...prev,
                    [targetCol.id]: autoW,
                  }));
                }
              }
              : undefined
          }
          onAutoFitAllColumns={handleAutoFitAllColumns}
          onTogglePinColumn={
            contextMenu.targetColId
              ? () => togglePinColumn(contextMenu.targetColId!)
              : undefined
          }
          isColumnPinned={
            contextMenu.targetColId
              ? pinnedColumnIds.left.includes(contextMenu.targetColId) || (pinnedColumnIds.right?.includes(contextMenu.targetColId) ?? false)
              : false
          }
          onOpenFindReplace={enableFindReplace ? handleOpenFind : undefined}
          onUndo={enableExcelMode && excelGrid.isGridEditable ? excelGrid.undo : undefined}
          onRedo={enableExcelMode && excelGrid.isGridEditable ? excelGrid.redo : undefined}
          canUndo={excelGrid.canUndo}
          canRedo={excelGrid.canRedo}
        />
      )}

      {/* 4. Find & Replace Modal (Ctrl+F / Ctrl+H) — opt-in, hidden by default */}
      {enableFindReplace && (
        <GridFindReplaceModal
          isOpen={isFindReplaceOpen}
          onClose={() => setIsFindReplaceOpen(false)}
          initialMode={findReplaceMode}
          data={displayRows}
          columns={activeColumns}
          activeCell={excelGrid.activeCell}
          onNavigateToCell={excelGrid.navigateToCell}
          onReplaceCell={excelGrid.handleReplaceCell}
          onReplaceAll={excelGrid.handleReplaceAll}
        />
      )}
    </div>
  );
}
export default BaseDataGrid;

