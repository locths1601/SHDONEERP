import React, { useMemo, useState } from 'react';
import { useViewportFitHeight } from '@/hooks/useViewportFitHeight';
import { EmptyState } from './EmptyState';
import { QueryErrorState, TableSkeleton } from './QueryState';
import {
  BaseDataGrid,
  type DataGridColumn,
  type DataGridGroupOption,
  type DataGridSortState,
  type ConditionalColorRule,
  type FilterFieldType,
  type FilterOption,
  type RowHeightMode,
} from './datagrid/index';

export interface Column<T> {
  key: string;
  header: React.ReactNode;
  width?: string | number;
  minWidth?: string | number;
  align?: 'left' | 'center' | 'right';
  sortable?: boolean;
  stickyLeft?: boolean;
  stickyLeftOffsetPx?: number;
  stickyRight?: boolean;
  resizable?: boolean;
  render?: (row: T, index: number) => React.ReactNode;
  /** Optional explicit accessor key or function for sorting, filtering, auto-fit, grouping & TSV copy */
  accessorKey?: keyof T | string;
  accessorFn?: (row: T) => any;
  filterType?: FilterFieldType;
  filterOptions?: FilterOption[] | (() => Promise<FilterOption[]>);
  groupable?: boolean;
  hideable?: boolean;
  hidden?: boolean;
  headerTourId?: string;
}

export interface DataGridProps<T> {
  columns: Column<T>[];
  data?: T[];
  rowKey?: (row: T, index: number) => string;
  isLoading?: boolean;
  /** Hỗ trợ hiển thị trạng thái lỗi / 403 + traceId + nút Thử lại ngay trong khung bảng (Rule 25 mục 1). */
  isError?: boolean;
  error?: unknown;
  onRetry?: () => void;
  errorTitle?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  /** Biểu tượng của trạng thái trống (tuỳ chọn). */
  emptyIcon?: React.ReactNode;
  page?: number;
  pageSize?: number;
  pageSizeOptions?: number[];
  onPageSizeChange?: (pageSize: number) => void;
  totalItems?: number;
  totalPages?: number;
  onPageChange?: (page: number) => void;
  onRowClick?: (row: T) => void;
  activeRowKey?: string | null;
  rowHighlight?: (row: T) => { className?: string; style?: React.CSSProperties; isWarning?: boolean; isDueSoon?: boolean } | undefined | null;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC' | 'asc' | 'desc';
  onSort?: (key: string) => void;
  /**
   * Sắp xếp phía server có điều khiển đầy đủ: nhận cả cột, chiều và lúc người dùng BỎ sắp xếp (`field` rỗng).
   * Dùng cùng `sortBy` / `sortOrder`. Có prop này thì `onSort` không được gọi.
   */
  onSortChange?: (sort: DataGridSortState) => void;
  stickyHeader?: boolean;
  density?: 'compact' | 'comfortable';
  enableSelection?: boolean;
  selectedKeys?: Set<string>;
  onToggleSelect?: (key: string, row: T) => void;
  onToggleSelectAllPage?: (checked: boolean) => void;
  selectionBanner?: React.ReactNode;
  columnWidths?: Record<string, number>;
  onColumnResize?: (key: string, nextWidth: number) => void;

  // Extended enterprise BaseDataGrid capabilities
  gridStorageKey?: string;
  defaultRowHeight?: RowHeightMode;
  groupOptions?: DataGridGroupOption[];
  defaultGroupBy?: string;
  defaultConditionalRules?: ConditionalColorRule[];
  enableToolbar?: boolean;
  hideToolbarSearch?: boolean;
  toolbarExtraLeft?: React.ReactNode;
  toolbarExtraRight?: React.ReactNode;
  showColumnLetters?: boolean;
  /** Gom nhóm có kiểm soát (vd. lưu trong saved view); 'none' = không nhóm. */
  groupBy?: string;
  onGroupByChange?: (groupBy: string) => void;
  /** Cột hiển thị có kiểm soát (vd. lưu trong saved view). */
  visibleColumnIds?: string[];
  onVisibleColumnIdsChange?: (ids: string[]) => void;
}

/**
 * Extracts readable plain text from a ReactNode tree (without mounting components)
 * so custom-rendered JSX cells (StatusBadge, EmployeeNameTag, links, multi-line cells)
 * participate in Auto-Fit column width, Quick Column Filter, Group By, Conditional Formatting,
 * Client-side Sort, and Excel Ctrl+C TSV copy.
 */
export function extractTextFromReactNode(node: React.ReactNode, depth = 0): string {
  if (node === null || node === undefined || typeof node === 'boolean' || depth > 6) {
    return '';
  }
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node).trim();
  }
  if (Array.isArray(node)) {
    return node
      .map((item) => extractTextFromReactNode(item, depth + 1))
      .filter(Boolean)
      .join(' ')
      .trim();
  }
  if (React.isValidElement(node)) {
    const props = (node.props || {}) as Record<string, any>;
    const childText = extractTextFromReactNode(props.children, depth + 1);
    if (childText && childText !== '—') {
      return childText;
    }
    const candidateProps = [
      props.label,
      props.name,
      props.fullName,
      props.employeeName,
      props.displayName,
      props.code,
      props.employeeCode,
      props.status,
      props.priority,
      props.value,
      props.title,
    ];
    const extracted = candidateProps
      .filter((v) => typeof v === 'string' || typeof v === 'number')
      .map((v) => String(v).trim())
      .filter((s) => s.length > 0 && s !== '—');
    if (extracted.length > 0) {
      return Array.from(new Set(extracted)).join(' · ');
    }
  }
  return '';
}

function parsePxWidth(w?: string | number): number | string | undefined {
  if (w === undefined || w === null) return undefined;
  if (typeof w === 'number') return w;
  const trimmed = w.trim();
  if (trimmed.endsWith('px')) {
    const n = parseInt(trimmed, 10);
    if (!Number.isNaN(n)) return n;
  }
  return trimmed;
}

function parseMinPxWidth(w?: string | number): number | undefined {
  if (w === undefined || w === null) return undefined;
  if (typeof w === 'number') return w;
  const trimmed = w.trim();
  if (trimmed.endsWith('px')) {
    const n = parseInt(trimmed, 10);
    if (!Number.isNaN(n)) return n;
  }
  return undefined;
}

export function DataGrid<T extends { id?: string | number }>({
  columns,
  data = [],
  rowKey,
  isLoading,
  isError,
  error,
  onRetry,
  errorTitle,
  emptyTitle = 'Chưa có dữ liệu',
  emptyDescription = 'Không có bản ghi nào phù hợp với bộ lọc hiện tại.',
  emptyAction,
  emptyIcon,
  page = 1,
  pageSize = 20,
  pageSizeOptions = [10, 20, 50, 100],
  onPageSizeChange,
  totalItems,
  totalPages,
  onPageChange,
  onRowClick,
  activeRowKey,
  rowHighlight,
  sortBy,
  sortOrder,
  onSort,
  onSortChange,
  density = 'comfortable',
  enableSelection = false,
  selectedKeys,
  onToggleSelect,
  onToggleSelectAllPage,
  selectionBanner,
  columnWidths: controlledColumnWidths,
  onColumnResize,
  gridStorageKey,
  defaultRowHeight = 'normal',
  groupOptions,
  defaultGroupBy,
  defaultConditionalRules,
  enableToolbar = true,
  hideToolbarSearch = true,
  toolbarExtraLeft,
  toolbarExtraRight,
  showColumnLetters = false,
  groupBy,
  onGroupByChange,
  visibleColumnIds,
  onVisibleColumnIdsChange,
}: DataGridProps<T>) {
  const getRowKey = (row: T, idx: number) =>
    rowKey ? rowKey(row, idx) : row.id !== undefined ? String(row.id) : String(idx);

  // Local sort state fallback so columns without server sort still sort client-side
  // Chiều cao khung lưới đo theo chỗ còn lại của màn hình (Rule 25 mục 4) — không đoán hằng số.
  const viewportFit = useViewportFitHeight();
  const [localSortState, setLocalSortState] = useState<DataGridSortState>({
    field: '',
    direction: 'asc',
  });

  const effectiveSortState: DataGridSortState = useMemo(() => {
    if (sortBy) {
      return {
        field: sortBy,
        direction: sortOrder?.toLowerCase() === 'desc' ? 'desc' : 'asc',
      };
    }
    return localSortState;
  }, [sortBy, sortOrder, localSortState]);

  const handleSortStateChange = (nextSort: DataGridSortState) => {
    setLocalSortState(nextSort);
    if (onSortChange) {
      onSortChange(nextSort);
      return;
    }
    if (onSort && nextSort.field) {
      const col = columns.find((c) => c.key === nextSort.field);
      if (col && col.sortable !== false) {
        onSort(nextSort.field);
      }
    }
  };

  // Automatic per-screen storage key if caller did not pass one
  const resolvedStorageKey = useMemo(() => {
    if (gridStorageKey) return gridStorageKey;
    const pathPart =
      typeof window !== 'undefined'
        ? window.location.pathname.replace(/[^a-zA-Z0-9_-]/g, '_')
        : 'grid';
    const colSig = columns
      .map((c) => c.key)
      .slice(0, 5)
      .join('_');
    return `${pathPart}_${colSig}`;
  }, [gridStorageKey, columns]);

  // Map Column<T>[] -> DataGridColumn<T>[] for BaseDataGrid
  const baseColumns: DataGridColumn<T>[] = useMemo(() => {
    return columns.map((col) => {
      const isActionCol =
        col.stickyRight ||
        ['actions', 'action', 'quick', 'thao_tac'].includes(col.key.toLowerCase());

      const extractVal = (row: T): any => {
        if (!row) return '';
        if (col.accessorFn) return col.accessorFn(row);
        if (col.accessorKey) return (row as any)[col.accessorKey];

        const record = row as Record<string, any>;
        const camelKey = col.key.length > 0 ? col.key[0].toLowerCase() + col.key.slice(1) : col.key;
        const raw = record[col.key] !== undefined ? record[col.key] : record[camelKey];

        // Preserve numeric primitive so Excel Range Stats (Sum / Avg / Min / Max) & number filters work
        if (typeof raw === 'number') {
          return raw;
        }

        if (col.render) {
          try {
            const text = extractTextFromReactNode(col.render(row, 0));
            if (text && text !== '—') return text;
          } catch {
            // fallback to raw
          }
        }

        if (raw !== undefined && raw !== null && typeof raw !== 'object') {
          return raw;
        }
        return '';
      };

      return {
        id: col.key,
        header: col.header,
        width: parsePxWidth(col.width),
        minWidth: parseMinPxWidth(col.minWidth),
        align: col.align,
        sortable: isActionCol ? false : col.sortable !== false,
        filterable: !isActionCol,
        groupable: isActionCol ? false : col.groupable !== false,
        hideable: isActionCol || col.stickyLeft ? false : col.hideable !== false,
        hidden: col.hidden,
        headerTourId: col.headerTourId,
        pinned: col.stickyLeft ? 'left' : col.stickyRight ? 'right' : false,
        accessorFn: extractVal,
        filterType: col.filterType,
        filterOptions: col.filterOptions,
        cell: col.render
          ? ({ row, index }) => col.render!(row, index)
          : undefined,
      };
    });
  }, [columns]);

  // Synchronize Set<string> selection with BaseDataGrid's string[] selectedIds
  const selectedIdsArray = useMemo(
    () => (selectedKeys ? Array.from(selectedKeys) : undefined),
    [selectedKeys]
  );

  const handleSelectionChange = (nextIds: string[]) => {
    if (!selectedKeys) return;
    const prevSet = selectedKeys;
    const nextSet = new Set(nextIds);

    if (onToggleSelectAllPage) {
      const pageKeys = data.map((row, idx) => getRowKey(row, idx));
      if (nextIds.length === 0 && prevSet.size > 0) {
        onToggleSelectAllPage(false);
        return;
      }
      if (pageKeys.length > 0 && pageKeys.every((k) => nextSet.has(k)) && prevSet.size < pageKeys.length) {
        onToggleSelectAllPage(true);
        return;
      }
    }

    if (onToggleSelect) {
      data.forEach((row, idx) => {
        const k = getRowKey(row, idx);
        if (prevSet.has(k) !== nextSet.has(k)) {
          onToggleSelect(k, row);
        }
      });
    }
  };

  const fallbackToolbar =
    enableToolbar && (toolbarExtraLeft || toolbarExtraRight) ? (
      <div className="bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800/80 shrink-0 w-full">
        <div className={`${density === 'compact' ? 'h-8 px-2' : 'h-9 px-2 sm:px-3'} flex items-center justify-between gap-1.5 text-xs`}>
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-none min-w-0 flex-1 py-0.5">
            {toolbarExtraLeft}
          </div>
          {toolbarExtraRight && (
            <div className="flex items-center gap-1 shrink-0 pl-1.5 border-l border-slate-100 dark:border-slate-800">
              {toolbarExtraRight}
            </div>
          )}
        </div>
      </div>
    ) : null;

  if (isLoading) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden w-full">
        {fallbackToolbar}
        <TableSkeleton rows={8} cols={Math.min(Math.max(columns.length, 4), 7)} />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden w-full">
        {fallbackToolbar}
        <QueryErrorState error={error} onRetry={onRetry} title={errorTitle} />
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden w-full">
        {fallbackToolbar}
        <div className="p-4 sm:p-6 short:p-3">
          <EmptyState
            icon={emptyIcon}
            title={emptyTitle}
            description={emptyDescription}
            action={emptyAction}
            className="border-0 p-6 short:p-4"
          />
        </div>
      </div>
    );
  }

  const effectiveTotalItems =
    typeof totalItems === 'number' && totalItems > 0 ? totalItems : data.length;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden flex flex-col w-full min-w-0">
      {selectionBanner}
      <div
        ref={viewportFit.ref}
        style={viewportFit.style}
        className="w-full min-h-[360px] max-h-[calc(100dvh-215px)] short:min-h-[240px] short:max-h-[calc(100dvh-72px)] flex flex-col"
      >
        <BaseDataGrid<T>
          compact={density === 'compact'}
          defaultRowHeight={defaultRowHeight}
          data={data}
          columns={baseColumns}
          keyExtractor={getRowKey}
          gridStorageKey={resolvedStorageKey}
          selectable={enableSelection}
          selectedIds={selectedIdsArray}
          onSelectionChange={enableSelection ? handleSelectionChange : undefined}
          showStt={true}
          showColumnLetters={showColumnLetters}
          enableExcelMode={true}
          enableColumnResizing={true}
          enableColumnReordering={true}
          enableConditionalFormatting={true}
          defaultConditionalRules={defaultConditionalRules}
          groupOptions={groupOptions}
          defaultGroupBy={defaultGroupBy}
          groupBy={groupBy}
          onGroupByChange={onGroupByChange}
          visibleColumnIds={visibleColumnIds}
          onVisibleColumnIdsChange={onVisibleColumnIdsChange}
          enableToolbar={enableToolbar}
          hideToolbarSearch={hideToolbarSearch}
          toolbarExtraLeft={toolbarExtraLeft}
          toolbarExtraRight={toolbarExtraRight}
          sortState={effectiveSortState}
          onSortChange={handleSortStateChange}
          onRowClick={onRowClick}
          rowHighlight={
            activeRowKey || rowHighlight
              ? (row) => {
                  if (activeRowKey && getRowKey(row, 0) === activeRowKey) {
                    return { className: 'bg-blue-50/90 dark:bg-slate-800' };
                  }
                  return rowHighlight ? rowHighlight(row) : null;
                }
              : undefined
          }
          columnWidths={controlledColumnWidths}
          onColumnWidthsChange={
            onColumnResize
              ? (widths) => {
                  Object.entries(widths).forEach(([k, w]) => {
                    if (controlledColumnWidths?.[k] !== w) {
                      onColumnResize(k, w);
                    }
                  });
                }
              : undefined
          }
          enableFooter={true}
          enablePagination={Boolean(onPageChange) || data.length > pageSize}
          totalItems={onPageChange ? effectiveTotalItems : undefined}
          totalPages={totalPages}
          page={page}
          pageSize={pageSize}
          pageSizeOptions={pageSizeOptions}
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
        />
      </div>
    </div>
  );
}

