import React, { useLayoutEffect, useRef, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

/**
 * Chip bộ lọc đang áp dụng, hiển thị NGAY TRONG hàng toolbar (không tạo thêm hàng).
 *
 * Quy tắc 2 hàng phía trên bảng dữ liệu: header trang + 1 hàng toolbar.
 * Component này đặt các chip trong một vùng `flex-1` cao đúng 1 dòng; chip nào không
 * vừa sẽ bị ẩn và gom vào nút `+N` (bấm để xem / gỡ từng chip trong popover).
 *
 * Truyền chip là các phần tử con (`<FilterChip …/>` hoặc phần tử tuỳ ý, kể cả Fragment).
 */
export interface InlineFilterChipsProps {
  children?: React.ReactNode;
  /** Xoá toàn bộ bộ lọc. */
  onClearAll?: () => void;
  /** Nhãn đứng trước chip (ẩn trên màn hẹp). Mặc định "Đang lọc:". */
  label?: string;
  className?: string;
}

export function InlineFilterChips({ children, onClearAll, label = 'Đang lọc:', className }: InlineFilterChipsProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const [hiddenCount, setHiddenCount] = useState(0);
  const [total, setTotal] = useState(0);
  const [, forceMeasure] = useState(0);

  // Đếm chip bị đẩy xuống dòng 2 (bị cắt bởi overflow-hidden) sau mỗi lần render.
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    const items = Array.from(row.children) as HTMLElement[];
    const firstTop = items[0]?.offsetTop ?? 0;
    const hidden = items.filter((el) => el.offsetTop - firstTop > 4).length;
    if (hidden !== hiddenCount) setHiddenCount(hidden);
    if (items.length !== total) setTotal(items.length);
  });

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => forceMeasure((n) => n + 1));
    ro.observe(root);
    return () => ro.disconnect();
  }, []);

  const hasChildren = React.Children.toArray(children).some(Boolean);
  if (!hasChildren) return null;

  return (
    <div ref={rootRef} className={cn('flex items-center gap-1.5 min-w-0 flex-1 text-[11px]', className)} data-inline-filter-chips>
      {label && (
        <span className="hidden xl:inline shrink-0 font-medium text-slate-400 dark:text-slate-500">{label}</span>
      )}

      {/* Một dòng duy nhất: chip tràn sẽ xuống dòng 2 và bị cắt → đếm vào +N */}
      <div
        ref={rowRef}
        className="flex flex-1 flex-wrap items-center content-start gap-1.5 h-6 overflow-hidden min-w-0"
      >
        {children}
      </div>

      {hiddenCount > 0 && (
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="shrink-0 inline-flex items-center h-6 px-2 rounded-md border border-primary/30 bg-primary-soft text-primary font-semibold hover:bg-primary/15 cursor-pointer whitespace-nowrap"
              title="Xem tất cả bộ lọc đang áp dụng"
            >
              +{hiddenCount}
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" sideOffset={6} className="w-80 p-3 z-50">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Bộ lọc đang áp dụng ({total})</span>
              {onClearAll && (
                <button
                  type="button"
                  onClick={onClearAll}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Xoá tất cả
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">{children}</div>
          </PopoverContent>
        </Popover>
      )}

      {onClearAll && (
        <button
          type="button"
          onClick={onClearAll}
          className="shrink-0 inline-flex items-center gap-1 h-6 px-1.5 rounded-md font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer whitespace-nowrap"
          title="Xoá tất cả bộ lọc"
          aria-label="Xoá tất cả bộ lọc"
        >
          <RotateCcw className="w-3 h-3" />
          <span className="hidden 2xl:inline">Xoá tất cả</span>
        </button>
      )}
    </div>
  );
}

/** Chip bộ lọc chuẩn dùng trong `InlineFilterChips`. */
export function FilterChip({
  label,
  onRemove,
  className,
}: {
  label: React.ReactNode;
  onRemove?: () => void;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 h-6 max-w-[min(240px,100%)] px-2 rounded-md bg-primary-soft border border-primary/25 text-primary font-medium shrink-0',
        className
      )}
    >
      <span className="truncate">{label}</span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="shrink-0 rounded p-0.5 text-primary/70 hover:text-primary hover:bg-primary/15 cursor-pointer"
          title="Bỏ bộ lọc này"
          aria-label="Bỏ bộ lọc này"
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </span>
  );
}

export default InlineFilterChips;
