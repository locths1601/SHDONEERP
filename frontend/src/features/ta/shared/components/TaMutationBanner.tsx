import { Lock, ShieldAlert } from 'lucide-react';
import { MutationErrorBanner } from '@/components/common/QueryState';
import { cn } from '@/lib/utils';
import {
  TA_PERIOD_LOCKED_MESSAGE,
  TA_PERIOD_LOCKED_TITLE,
  asTaApiError,
  isTaConcurrencyConflict,
  isTaForbidden,
  isTaPeriodLocked,
} from '../utils/errors';

interface Props {
  error: unknown;
  /** Chỉ truyền khi đang SỬA bản ghi có rowVersion — hiện nút "Tải lại mới nhất" khi xung đột phiên bản. */
  onReloadLatest?: () => void;
  /** Danh sách nguồn còn đang tải lại → khoá nút để không nạp nhầm bản cũ. */
  isReloading?: boolean;
  className?: string;
}

/**
 * Banner lỗi lưu trong ngăn kéo TA (Rule 25 mục 1):
 * - 403 → báo rõ "không có quyền" (không dùng thông điệp lỗi chung).
 * - Kỳ công đã khóa (TA_PERIOD_LOCKED, T31) → tiêu đề riêng + thông điệp của backend (nêu kỳ và khoảng ngày).
 * - 409 xung đột phiên bản (CONCURRENCY_CONFLICT) → cảnh báo + "Tải lại mới nhất".
 * - 409 nghiệp vụ khác (HAS_DEPENDENT_RECORDS…) và lỗi còn lại → thông điệp của backend + mã tra cứu.
 */
export function TaMutationBanner({ error, onReloadLatest, isReloading, className }: Props) {
  if (!error) return null;
  const e = asTaApiError(error);

  if (isTaForbidden(error)) {
    return (
      <div
        role="alert"
        className={cn(
          'flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50/90 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
          className
        )}
      >
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="font-semibold">Bạn không có quyền thực hiện thao tác này</p>
          <p className="text-amber-800/90 dark:text-amber-300/90">
            {e.message && !/^forbidden$/i.test(e.message) ? `${e.message} ` : ''}
            Liên hệ quản trị hệ thống hoặc quản lý đơn vị nếu bạn cần được cấp quyền.
          </p>
          {e.traceId && (
            <p className="text-2xs text-amber-700/80 dark:text-amber-300/80">
              Mã tra cứu: <span className="select-all font-mono">{e.traceId}</span>
            </p>
          )}
        </div>
      </div>
    );
  }

  if (isTaPeriodLocked(error)) {
    return (
      <div
        role="alert"
        data-testid="ta-period-locked-banner"
        className={cn(
          'flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50/90 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
          className
        )}
      >
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="font-semibold">{TA_PERIOD_LOCKED_TITLE}</p>
          <p className="text-amber-800/90 dark:text-amber-300/90">{e.message || TA_PERIOD_LOCKED_MESSAGE}</p>
          {e.traceId && (
            <p className="text-2xs text-amber-700/80 dark:text-amber-300/80">
              Mã tra cứu: <span className="select-all font-mono">{e.traceId}</span>
            </p>
          )}
        </div>
      </div>
    );
  }

  if (isTaConcurrencyConflict(error)) {
    return <MutationErrorBanner error={error} onReloadLatest={onReloadLatest} isReloading={isReloading} className={className} />;
  }

  // 409 nghiệp vụ: bỏ `status` để banner dùng chung không hiểu nhầm thành xung đột phiên bản.
  return <MutationErrorBanner error={{ code: e.code, message: e.message, traceId: e.traceId }} className={className} />;
}
