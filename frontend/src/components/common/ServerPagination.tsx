import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { IconButton } from './IconButton';

export interface ServerPaginationProps {
  page: number;
  pageSize: number;
  totalItems: number;
  pageSizeOptions?: readonly number[];
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  /** Shown while the next page loads; keeps controls from double-firing. */
  isFetching?: boolean;
  itemLabel?: string;
}

/**
 * Pagination for server-paged lists (the API owns filtering, sorting and
 * totals). Use with `enablePagination={false}` on BaseDataGrid so the grid
 * never paginates a single page client-side.
 */
export function ServerPagination({
  page,
  pageSize,
  totalItems,
  pageSizeOptions = [25, 50, 100],
  onPageChange,
  onPageSizeChange,
  isFetching,
  itemLabel = 'bản ghi',
}: ServerPaginationProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / Math.max(1, pageSize)));
  const from = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(totalItems, page * pageSize);

  return (
    <nav
      className="flex flex-col gap-2 border-t border-border px-3 py-2 short:py-1.5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between tabular-nums"
      aria-label="Phân trang"
    >
      <p aria-live="polite">
        {totalItems === 0 ? (
          `0 ${itemLabel}`
        ) : (
          <>
            Hiển thị <span className="font-semibold text-foreground">{from}</span>–
            <span className="font-semibold text-foreground">{to}</span> /{' '}
            <span className="font-semibold text-foreground">{totalItems.toLocaleString('vi-VN')}</span> {itemLabel}
          </>
        )}
        {isFetching ? ' · đang tải…' : ''}
      </p>
      <div className="flex items-center gap-1.5">
        {onPageSizeChange && (
          <label className="flex items-center gap-1.5 mr-1">
            <span>Mỗi trang</span>
            <select
              className="h-[26px] rounded-md border border-border bg-background px-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/20 cursor-pointer"
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
            >
              {pageSizeOptions.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
        )}
        <IconButton
          icon={ChevronsLeft}
          label="Trang đầu"
          variant="outline"
          size="sm"
          disabled={page <= 1 || isFetching}
          onClick={() => onPageChange(1)}
        />
        <IconButton
          icon={ChevronLeft}
          label="Trang trước"
          variant="outline"
          size="sm"
          disabled={page <= 1 || isFetching}
          onClick={() => onPageChange(page - 1)}
        />
        <span className="min-w-20 px-1 text-center font-medium text-foreground">
          Trang {page}/{totalPages}
        </span>
        <IconButton
          icon={ChevronRight}
          label="Trang sau"
          variant="outline"
          size="sm"
          disabled={page >= totalPages || isFetching}
          onClick={() => onPageChange(page + 1)}
        />
        <IconButton
          icon={ChevronsRight}
          label="Trang cuối"
          variant="outline"
          size="sm"
          disabled={page >= totalPages || isFetching}
          onClick={() => onPageChange(totalPages)}
        />
      </div>
    </nav>
  );
}
