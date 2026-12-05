import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Columns3 } from 'lucide-react';
import { Button } from '@/components/common';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { extractTextFromReactNode } from '@/components/common/DataGrid';
import {
  BaseDataGrid,
  type DataGridColumn,
  type DataGridSortState,
} from '@/components/common/datagrid/index';
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { hrmDate, hrmMoney, todayIso } from '@/lib/hrmFormat';
import { useViewportFitHeight } from '@/hooks/useViewportFitHeight';

/**
 * Cột tùy chọn dùng chung cho các lưới phân hệ HRM: người dùng bật / tắt ở nút "Cột", lựa chọn lưu theo trình duyệt.
 * Cột cố định (tên nhân sự, trạng thái, thao tác) do từng màn tự vẽ.
 */
export interface GridColumn<T> {
  id: string;
  label: string;
  /** Hiện mặc định khi người dùng chưa chọn gì. */
  defaultVisible: boolean;
  /** Khóa sắp xếp (máy chủ hoặc phía trình duyệt, tùy màn). */
  sortKey?: string;
  /** Lấy giá trị để sắp xếp phía trình duyệt. */
  sortValue?: (row: T) => string | number | null | undefined;
  align?: 'left' | 'right' | 'center';
  render: (row: T, today: string) => React.ReactNode;
}

export const defaultColumnIds = <T,>(columns: GridColumn<T>[]) => columns.filter((c) => c.defaultVisible).map((c) => c.id);

/** Đọc danh sách cột đã chọn (bỏ id không còn tồn tại); lỗi / chưa có → mặc định. */
export function loadColumnIds<T>(storageKey: string, columns: GridColumn<T>[]): string[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return defaultColumnIds(columns);
    const ids = JSON.parse(raw);
    if (!Array.isArray(ids)) return defaultColumnIds(columns);
    const known = new Set(columns.map((c) => c.id));
    return ids.filter((id): id is string => typeof id === 'string' && known.has(id));
  } catch {
    return defaultColumnIds(columns);
  }
}

export function saveColumnIds(storageKey: string, ids: string[]) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(ids));
  } catch {
    // trình duyệt chặn lưu → chỉ áp dụng trong phiên này
  }
}

/** Trạng thái cột hiển thị của một lưới. */
export function useGridColumns<T>(storageKey: string, columns: GridColumn<T>[]) {
  const [ids, setIds] = useState<string[]>(() => loadColumnIds(storageKey, columns));
  const set = (next: string[]) => { setIds(next); saveColumnIds(storageKey, next); };
  return {
    ids,
    visible: columns.filter((c) => ids.includes(c.id)),
    toggle: (id: string, on: boolean) => set(on ? columns.filter((c) => c.id === id || ids.includes(c.id)).map((c) => c.id) : ids.filter((x) => x !== id)),
    showAll: () => set(columns.map((c) => c.id)),
    reset: () => set(defaultColumnIds(columns)),
  };
}

export function ColumnPicker<T>({ columns, state }: { columns: GridColumn<T>[]; state: ReturnType<typeof useGridColumns<T>> }) {
  const defaults = defaultColumnIds(columns);
  const isCustom = state.ids.length !== defaults.length || state.ids.some((id) => !defaults.includes(id));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-[26px] w-[26px] text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          aria-label={`Chọn cột hiển thị (đang hiện ${state.visible.length}/${columns.length} cột)`}
          title={`Cột hiển thị (${state.visible.length}/${columns.length} cột)`}
        >
          <Columns3 className="h-4 w-4" />
          {isCustom && (
            <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-blue-600 dark:bg-sky-400" aria-hidden="true" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[70dvh] w-64 overflow-y-auto">
        <DropdownMenuLabel className="flex items-center justify-between">
          <span>Cột hiển thị</span>
          <span className="font-mono text-[11px] font-normal tabular-nums text-slate-400">
            {state.visible.length}/{columns.length}
          </span>
        </DropdownMenuLabel>
        {columns.map((c) => (
          <DropdownMenuCheckboxItem key={c.id} checked={state.ids.includes(c.id)} onSelect={(ev) => ev.preventDefault()}
            onCheckedChange={(on) => state.toggle(c.id, Boolean(on))}>
            {c.label}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={(ev) => { ev.preventDefault(); state.showAll(); }}>Hiện tất cả</DropdownMenuItem>
        <DropdownMenuItem onSelect={(ev) => { ev.preventDefault(); state.reset(); }}>Khôi phục mặc định</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export type SortState = { key: string; dir: 'asc' | 'desc' } | null;

/** Tiêu đề cột bấm được để sắp xếp. */
export const SortableTh: React.FC<{
  label: string; sortKey?: string; sort: SortState; onSort: (key: string) => void; className?: string; align?: 'left' | 'right' | 'center';
}> = ({ label, sortKey, sort, onSort, className = '', align = 'left' }) => {
  const alignClass = align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : '';
  if (!sortKey) return <th scope="col" className={`whitespace-nowrap px-4 py-2.5 short:py-2 ${alignClass} ${className}`}>{label}</th>;
  const active = sort?.key === sortKey;
  const Icon = !active ? ArrowUpDown : sort!.dir === 'asc' ? ArrowUp : ArrowDown;
  return (
    <th scope="col" className={`whitespace-nowrap px-4 py-2.5 short:py-2 ${alignClass} ${className}`} aria-sort={active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => onSort(sortKey)} className="inline-flex items-center gap-1 uppercase transition-colors hover:text-blue-700 dark:hover:text-sky-400 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded">
        {label}<Icon className={`h-3.5 w-3.5 ${active ? 'text-blue-600 dark:text-sky-400' : 'text-slate-400 dark:text-slate-500'}`} />
      </button>
    </th>
  );
};

/** Sắp xếp phía trình duyệt theo cột (dùng cho các màn không phân trang ở máy chủ). */
export function sortRows<T>(rows: T[], columns: GridColumn<T>[], sort: SortState): T[] {
  if (!sort) return rows;
  const col = columns.find((c) => c.sortKey === sort.key);
  if (!col?.sortValue) return rows;
  const dir = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = col.sortValue!(a);
    const vb = col.sortValue!(b);
    if (va == null && vb == null) return 0;
    if (va == null) return 1;
    if (vb == null) return -1;
    return (typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'vi')) * dir;
  });
}

export const nextSort = (sort: SortState, key: string): SortState =>
  sort?.key === key ? (sort.dir === 'asc' ? { key, dir: 'desc' } : null) : { key, dir: 'asc' };

// ------------------------------------------------------------------ định dạng dùng chung


/** dd/MM/yyyy từ chuỗi ngày ISO (ngày nghiệp vụ, không đổi múi giờ). */
export const formatDay = (iso?: string | null) => hrmDate(iso, '');

/** Số tháng tròn giữa hai ngày yyyy-MM-dd (from ≤ to). */
export const monthsBetween = (from: string, to: string) => {
  const [fy, fm, fd] = from.slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = to.slice(0, 10).split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0);
};

/** Số ngày từ <today> đến <to> (âm = đã qua). */
export const daysUntil = (to: string, today: string) =>
  Math.round((Date.parse(`${to.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);

/** Độ dài khoảng thời gian: "12 tháng", "2 năm", "1 năm 6 tháng"; dưới 1 tháng → "N ngày". */
export const durationText = (from: string, to: string) => {
  // Tính cả ngày cuối: 17/11/2026 → 16/11/2027 là tròn 12 tháng
  const m = monthsBetween(from, addOneDay(to));
  if (m < 1) return `${daysUntil(to, from.slice(0, 10)) + 1} ngày`;
  const y = Math.floor(m / 12);
  const r = m % 12;
  return [y ? `${y} năm` : '', r ? `${r} tháng` : ''].filter(Boolean).join(' ');
};

const addOneDay = (iso: string) => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

export { todayIso };
export const vnd = (n?: number | null) => hrmMoney(n);
export const Dash: React.FC = () => <span className="text-slate-400">—</span>;
export const Sub: React.FC<{ children: React.ReactNode }> = ({ children }) => <div className="text-xs text-slate-500">{children}</div>;

// ------------------------------------------------------------------ bảng dùng chung

export interface FixedColumn<T> {
  label: string;
  sortKey?: string;
  sortValue?: (row: T) => string | number | null | undefined;
  align?: 'left' | 'right' | 'center';
  render: (row: T) => React.ReactNode;
}

/**
 * Lưới HRM chuẩn hóa trên BaseDataGrid (common/datagrid):
 * - Cột cố định đầu (dính bên trái khi cuộn ngang), các cột người dùng chọn, các cột cố định cuối (trạng thái, thao tác).
 * - Đầy đủ tiện ích BaseDataGrid: Menu cột 3 chấm (Chọn cột, Tự động vừa vặn cột/tất cả cột, Sắp xếp A→Z/Z→A, Ghim trái, Ẩn cột, Gom nhóm, Lọc nhanh cột),
 *   Thanh công cụ (Bộ lọc điều kiện, Cột hiển thị, Gom nhóm, Sắp xếp, Tô màu có điều kiện lưu theo gridStorageKey, Độ cao dòng, Phím tắt),
 *   và Chế độ lưới Excel (chọn vùng ô M×N, Ctrl+C copy TSV, thống kê nhanh Sum/Avg ở Footer).
 */
export function HrmDataTable<T>({
  rows,
  rowKey,
  first,
  columns,
  last = [],
  onRowClick,
  today = todayIso(),
  serverSort,
  fit = false,
  gridStorageKey,
  selectable = false,
  selectedIds,
  onSelectionChange,
  isRowSelectable,
  toolbarExtraLeft,
  toolbarExtraRight,
  customFilterChips,
  onClearCustomFilterChips,
  loading = false,
  emptyText,
  footer,
}: {
  rows: T[];
  rowKey: (row: T) => string;
  first: FixedColumn<T>;
  columns: GridColumn<T>[];
  last?: FixedColumn<T>[];
  onRowClick?: (row: T) => void;
  today?: string;
  /** Lưới phân trang phía server: sắp xếp do API làm (chỉ các cột có trong `keys`), bảng không tự sắp xếp trang hiện tại. */
  serverSort?: { sort: SortState; onChange: (sort: SortState) => void; keys: readonly string[] };
  /** Lưới tự cao theo màn hình (Rule 25 mục 4–5): thấy tối đa số dòng, ở 1280×540 vẫn ≥ 5 dòng. */
  fit?: boolean;
  /** Khóa lưu cấu hình tô màu, độ rộng cột, thứ tự cột, độ cao dòng theo người dùng. */
  gridStorageKey?: string;
  /** Cho phép tích chọn nhiều dòng để thực hiện thao tác hàng loạt. */
  selectable?: boolean;
  selectedIds?: string[];
  onSelectionChange?: (ids: string[]) => void;
  isRowSelectable?: (row: T) => boolean;
  /**
   * Ghép bộ lọc / tìm kiếm của trang vào CHÍNH toolbar của lưới (Quy tắc 2 hàng — Rule 25 mục 4):
   * khi truyền, trang không dựng toolbar riêng nên không có hàng icon công cụ lưới thứ 3.
   * Toolbar lưới chuyển sang cỡ thường (36px) để chứa điều khiển cỡ `sm` (32px).
   */
  toolbarExtraLeft?: React.ReactNode;
  toolbarExtraRight?: React.ReactNode;
  /** Chip bộ lọc đang áp dụng — hiển thị cùng hàng toolbar lưới (InlineFilterChips, gom +N). */
  customFilterChips?: React.ReactNode;
  /** Nút "Xoá tất cả" cạnh chip bộ lọc. */
  onClearCustomFilterChips?: () => void;
  loading?: boolean;
  emptyText?: string;
  /** Chân lưới thay cho "Tổng số bản ghi" — truyền `ServerPagination` để chân lưới và phân trang là một hàng (Rule 25 mục 6). */
  footer?: React.ReactNode;
}) {
  // Rule 25 mục 4: chiều cao khung bảng đo theo chỗ còn lại của màn hình, không đoán hằng số.
  const viewportFit = useViewportFitHeight({ enabled: fit, minHeight: 240, shortMinHeight: 200 });
  const integratedToolbar = Boolean(toolbarExtraLeft || toolbarExtraRight);
  const isMobile = useMediaQuery('(max-width: 639px)');
  const [localSortState, setLocalSortState] = useState<DataGridSortState>({
    field: '',
    direction: 'asc',
  });

  const resolvedStorageKey = useMemo(() => {
    if (gridStorageKey) return gridStorageKey;
    const pathPart =
      typeof window !== 'undefined'
        ? window.location.pathname.replace(/[^a-zA-Z0-9_-]/g, '_')
        : 'hrm_grid';
    return `hrm_${pathPart}`;
  }, [gridStorageKey]);

  const baseColumns = useMemo<DataGridColumn<T>[]>(() => {
    const firstId = first.sortKey || '__first';
    const firstCol: DataGridColumn<T> = {
      id: firstId,
      header: first.label,
      width: isMobile ? 190 : 240,
      minWidth: 160,
      align: first.align,
      pinned: isMobile ? false : 'left',
      hideable: false,
      sortable: true,
      filterable: true,
      groupable: false,
      accessorFn: (row) => {
        if (first.sortValue) {
          const sv = first.sortValue(row);
          if (sv !== null && sv !== undefined && sv !== '') return sv;
        }
        return extractTextFromReactNode(first.render(row));
      },
      cell: ({ row }) => first.render(row),
    };

    const middleCols: DataGridColumn<T>[] = columns.map((c) => ({
      id: c.sortKey || c.id,
      header: c.label,
      width: c.align === 'right' ? 140 : 170,
      minWidth: 110,
      align: c.align,
      sortable: true,
      filterable: true,
      groupable: true,
      hideable: true,
      accessorFn: (row) => {
        if (c.sortValue) {
          const sv = c.sortValue(row);
          if (typeof sv === 'number') return sv;
        }
        const txt = extractTextFromReactNode(c.render(row, today));
        if (txt && txt !== '—') return txt;
        if (c.sortValue) return c.sortValue(row) ?? '';
        return '';
      },
      cell: ({ row }) => c.render(row, today),
    }));

    const lastCols: DataGridColumn<T>[] = last.map((c, idx) => {
      const isActionCol = !c.label || c.label.trim() === '' || c.label.toLowerCase().includes('thao tác');
      return {
        id: c.sortKey || `__last_${idx}`,
        header: c.label || 'Thao tác',
        width: isActionCol ? 110 : 140,
        minWidth: isActionCol ? 80 : 110,
        align: c.align ?? (isActionCol ? 'right' : 'left'),
        pinned: isActionCol && !isMobile ? 'right' : false,
        sortable: !isActionCol,
        filterable: !isActionCol,
        groupable: !isActionCol,
        hideable: !isActionCol,
        accessorFn: (row) => {
          if (isActionCol) return '';
          if (c.sortValue) {
            const sv = c.sortValue(row);
            if (typeof sv === 'number') return sv;
          }
          const txt = extractTextFromReactNode(c.render(row));
          if (txt && txt !== '—') return txt;
          return c.sortValue ? (c.sortValue(row) ?? '') : '';
        },
        cell: ({ row }) => c.render(row),
      };
    });

    return [firstCol, ...middleCols, ...lastCols];
  }, [first, columns, last, today, isMobile]);

  const effectiveSortState: DataGridSortState = useMemo(() => {
    if (serverSort?.sort) {
      return {
        field: serverSort.sort.key,
        direction: serverSort.sort.dir,
      };
    }
    return localSortState;
  }, [serverSort, localSortState]);

  const handleSortChange = (next: DataGridSortState) => {
    setLocalSortState(next);
    if (serverSort) {
      if (!next.field || next.field === 'none') {
        serverSort.onChange(null);
      } else if (serverSort.keys.includes(next.field)) {
        serverSort.onChange({ key: next.field, dir: next.direction });
      }
    }
  };

  return (
    <div
      ref={viewportFit.ref}
      style={viewportFit.style}
      className={fit ? 'w-full min-h-[240px] short:min-h-[200px] flex flex-col' : 'w-full min-h-[320px] flex flex-col'}
    >
      <BaseDataGrid<T>
        compact={!integratedToolbar}
        toolbarExtraLeft={toolbarExtraLeft}
        toolbarExtraRight={toolbarExtraRight}
        customFilterChips={customFilterChips}
        onClearCustomFilterChips={onClearCustomFilterChips}
        loading={loading}
        {...(emptyText ? { emptyText } : {})}
        data={rows}
        columns={baseColumns}
        keyExtractor={(row) => rowKey(row)}
        gridStorageKey={resolvedStorageKey}
        selectable={selectable}
        selectedIds={selectedIds}
        onSelectionChange={onSelectionChange}
        isRowSelectable={isRowSelectable}
        showStt={true}
        enableExcelMode={true}
        enableColumnResizing={true}
        enableColumnReordering={true}
        enableConditionalFormatting={true}
        enableToolbar={true}
        hideToolbarSearch={true}
        sortState={effectiveSortState}
        onSortChange={handleSortChange}
        onRowClick={onRowClick}
        enableFooter={true}
        footerSummary={footer ? () => footer : undefined}
        enablePagination={!serverSort && rows.length > 25}
      />
    </div>
  );
}
