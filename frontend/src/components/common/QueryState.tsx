import { AlertTriangle, RefreshCw, ShieldAlert, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Skeleton } from './Skeleton';

/**
 * Trạng thái Loading / Error / Forbidden / Conflict dùng chung cho mọi view dữ liệu (Rule 25 mục 1).
 * - Loading: khung xương đúng hình dạng vùng dữ liệu (không nhảy layout).
 * - Error: thông điệp thân thiện + mã tra cứu (traceId) + nút Thử lại.
 * - 403: báo không có quyền thay vì màn trắng / lỗi chung chung.
 * - 409: cảnh báo xung đột phiên bản đồng thời + nút Tải lại dữ liệu mới nhất.
 */

export interface ApiErrorLike {
  status?: number;
  code?: string;
  message?: string;
  traceId?: string;
}

export const asApiError = (error: unknown): ApiErrorLike =>
  error && typeof error === 'object' ? (error as ApiErrorLike) : {};

export const isForbiddenError = (error: unknown) => asApiError(error).status === 403;

export const isConflictError = (error: unknown) => {
  const e = asApiError(error);
  return e.status === 409 || e.code === 'CONCURRENCY_CONFLICT';
};

/** Khung xương dạng bảng: thanh tiêu đề + `rows` dòng. */
export function TableSkeleton({ rows = 8, cols = 5, className }: { rows?: number; cols?: number; className?: string }) {
  return (
    <div className={cn('w-full', className)} role="status" aria-busy="true" aria-label="Đang tải dữ liệu">
      <div className="flex gap-4 border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/60">
        {Array.from({ length: cols }, (_, i) => (
          <Skeleton key={i} className={cn('h-3', i === 0 ? 'w-40' : 'flex-1')} />
        ))}
      </div>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="flex items-center gap-4 px-4 py-3 short:py-2.5">
            {Array.from({ length: cols }, (_, c) => (
              <Skeleton
                key={c}
                className={cn('h-3.5', c === 0 ? 'w-40' : 'flex-1', (r + c) % 3 === 0 && c > 0 && 'max-w-[60%]')}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Khung xương dạng khối/thẻ (trang chi tiết, tab, danh sách thẻ). */
export function BlockSkeleton({ blocks = 3, className }: { blocks?: number; className?: string }) {
  return (
    <div className={cn('space-y-3', className)} role="status" aria-busy="true" aria-label="Đang tải dữ liệu">
      {Array.from({ length: blocks }, (_, i) => (
        <div key={i} className="space-y-2.5 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      ))}
    </div>
  );
}

export interface QueryErrorStateProps {
  error: unknown;
  onRetry?: () => void;
  /** Tiêu đề khi lỗi thường (không phải 403). */
  title?: string;
  /** Gọn (trong thẻ / tab / ngăn kéo) thay vì khối lớn giữa bảng. */
  compact?: boolean;
  className?: string;
}

export function QueryErrorState({
  error,
  onRetry,
  title = 'Không tải được dữ liệu',
  compact,
  className,
}: QueryErrorStateProps) {
  const e = asApiError(error);
  const forbidden = e.status === 403;
  const offline = e.code === 'NETWORK_ERROR';
  const Icon = forbidden ? ShieldAlert : offline ? WifiOff : AlertTriangle;
  const heading = forbidden
    ? 'Bạn không có quyền xem nội dung này'
    : offline
      ? 'Mất kết nối tới máy chủ'
      : title;
  const detail = forbidden
    ? 'Liên hệ quản trị hệ thống hoặc quản lý đơn vị nếu bạn cần được cấp quyền.'
    : offline
      ? 'Kiểm tra kết nối mạng hoặc dịch vụ API rồi thử lại.'
      : e.message || 'Đã có lỗi xảy ra. Vui lòng thử lại.';

  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center text-center',
        compact ? 'gap-1.5 px-4 py-6' : 'gap-2 px-4 py-12 short:py-8',
        className
      )}
    >
      <span
        className={cn(
          'flex items-center justify-center rounded-full',
          compact ? 'h-8 w-8' : 'h-11 w-11',
          forbidden
            ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300'
            : 'bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-300'
        )}
      >
        <Icon className={compact ? 'h-4 w-4' : 'h-5 w-5'} />
      </span>
      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{heading}</p>
      <p className="max-w-md text-xs text-slate-500 dark:text-slate-400">{detail}</p>
      {!forbidden && e.traceId && (
        <p className="text-2xs text-slate-400">
          Mã tra cứu: <span className="select-all font-mono">{e.traceId}</span>
        </p>
      )}
      {!forbidden && onRetry && (
        <Button variant="outline" size="sm" className="mt-1" onClick={onRetry}>
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Thử lại
        </Button>
      )}
    </div>
  );
}

/**
 * Khối cảnh báo lỗi mutation / xung đột phiên bản 409 dùng trong Form / SideDrawer / Modal (Rule 25 mục 1 & Rule 50 DO #4–#5).
 */
export function MutationErrorBanner({
  error,
  onReloadLatest,
  isReloading = false,
  className,
}: {
  error: unknown;
  onReloadLatest?: () => void;
  isReloading?: boolean;
  className?: string;
}) {
  if (!error) return null;
  const e = asApiError(error);
  const conflict = isConflictError(error);

  if (conflict) {
    return (
      <div
        role="alert"
        className={cn(
          'flex flex-wrap items-start justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50/90 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
          className
        )}
      >
        <div className="flex items-start gap-2 min-w-0 flex-1">
          <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5 min-w-0">
            <p className="font-semibold">Xung đột phiên bản dữ liệu (409 Conflict)</p>
            <p className="text-amber-800/90 dark:text-amber-300/90">
              {e.message || 'Bản ghi đã được người dùng khác cập nhật. Tải lại dữ liệu mới nhất trước khi lưu lại.'}
            </p>
          </div>
        </div>
        {onReloadLatest && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={isReloading}
            onClick={onReloadLatest}
            className="shrink-0 border-amber-400 bg-white text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Tải lại mới nhất
          </Button>
        )}
      </div>
    );
  }

  return (
    <div
      role="alert"
      className={cn(
        'flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50/90 p-3 text-xs text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-200',
        className
      )}
    >
      <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
      <div className="space-y-0.5 min-w-0 flex-1">
        <p className="font-medium">{e.message || 'Không thực hiện được thao tác. Vui lòng kiểm tra lại.'}</p>
        {e.traceId && (
          <p className="text-2xs text-rose-600/80 dark:text-rose-300/80">
            Mã tra cứu: <span className="select-all font-mono">{e.traceId}</span>
          </p>
        )}
      </div>
    </div>
  );
}
