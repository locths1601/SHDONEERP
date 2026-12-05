import React, { useMemo } from 'react';
import { BaseDataGrid, type DataGridColumn, type RowHeightMode } from './datagrid/index';
import { extractTextFromReactNode } from './DataGrid';

export interface ColumnDef<T = any> {
  key?: string;
  header?: React.ReactNode;
  width?: string | number;
  align?: 'left' | 'center' | 'right';
  render?: (item: T, index: number) => React.ReactNode;
  accessorKey?: string;
  id?: string;
  cell?: (props: { row: { original: T } }) => React.ReactNode;
  sortable?: boolean;
  pinned?: 'left' | 'right' | false;
  hideable?: boolean;
}

export interface DataTableProps<TData = any> {
  data: TData[];
  columns: ColumnDef<TData>[] | any[];
  keyExtractor?: (item: TData, index: number) => string | number;
  loading?: boolean;
  onRowClick?: (row: TData) => void;
  pageSize?: number;
  className?: string;
  emptyText?: string;
  enableSorting?: boolean;
  enableSearch?: boolean;
  enableColumnVisibility?: boolean;
  enableRowHeight?: boolean;
  rowHeight?: 'compact' | 'normal' | 'tall';
  onRowHeightChange?: (height: 'compact' | 'normal' | 'tall') => void;
  toolbarExtra?: React.ReactNode;
  gridStorageKey?: string;
}

export function DataTable<TData = any>({
  data = [],
  columns = [],
  keyExtractor,
  loading = false,
  onRowClick,
  pageSize,
  className,
  emptyText = 'Không có dữ liệu.',
  enableSorting = true,
  enableSearch = false,
  rowHeight,
  onRowHeightChange,
  toolbarExtra,
  gridStorageKey,
}: DataTableProps<TData>) {
  const baseColumns = useMemo<DataGridColumn<TData>[]>(() => {
    return (columns as ColumnDef<TData>[]).map((col, idx) => {
      const colId = col.key || col.accessorKey || col.id || `col_${idx}`;
      return {
        id: colId,
        header: col.header ?? colId,
        width: col.width,
        align: col.align,
        sortable: enableSorting && col.sortable !== false,
        pinned: col.pinned,
        hideable: col.hideable,
        accessorFn: (item: TData) => {
          const propKey = col.key || col.accessorKey || col.id;
          if (propKey && item && typeof item === 'object') {
            const raw = (item as any)[propKey];
            if (typeof raw === 'number') return raw;
          }
          if (col.render) {
            const txt = extractTextFromReactNode(col.render(item, 0));
            if (txt && txt !== '—') return txt;
          }
          if (col.cell) {
            const txt = extractTextFromReactNode(col.cell({ row: { original: item } }));
            if (txt && txt !== '—') return txt;
          }
          if (propKey && item && typeof item === 'object') {
            return (item as any)[propKey] ?? '';
          }
          return '';
        },
        cell: ({ row, index }) => {
          if (col.render) return col.render(row, index);
          if (col.cell) return col.cell({ row: { original: row } });
          const propKey = col.key || col.accessorKey || col.id;
          if (propKey && row && typeof row === 'object') {
            return (row as any)[propKey] ?? '—';
          }
          return null;
        },
      };
    });
  }, [columns, enableSorting]);

  return (
    <BaseDataGrid<TData>
      data={Array.isArray(data) ? data : []}
      columns={baseColumns}
      keyExtractor={(item, idx) =>
        String(keyExtractor ? keyExtractor(item, idx) : (item as any)?.id ?? idx)
      }
      gridStorageKey={gridStorageKey || 'common_data_table'}
      loading={loading}
      emptyText={emptyText}
      onRowClick={onRowClick}
      pageSize={pageSize ?? 25}
      enablePagination={Boolean(pageSize)}
      enableToolbar={true}
      hideToolbarSearch={!enableSearch}
      toolbarExtraLeft={toolbarExtra}
      rowHeight={rowHeight as RowHeightMode | undefined}
      onRowHeightChange={
        onRowHeightChange
          ? (h) => onRowHeightChange(h === 'relaxed' ? 'tall' : h)
          : undefined
      }
      className={className}
    />
  );
}

