import { toast } from 'sonner';

/**
 * Thông báo lỗi khi GHI dữ liệu (Rule 25 mục 1.5–1.6):
 * - 409 / CONCURRENCY_CONFLICT → báo dữ liệu đã bị người khác sửa, kèm nút "Tải lại" (gọi `onReload`).
 * - 403 → báo không có quyền thực hiện.
 * - còn lại → thông điệp từ API (+ mã tra cứu nếu có).
 */
export function notifyMutationError(err: unknown, fallback: string, opts: { onReload?: () => void } = {}) {
  const e = (err && typeof err === 'object' ? err : {}) as { status?: number; code?: string; message?: string; traceId?: string };
  if (e.status === 409 || e.code === 'CONCURRENCY_CONFLICT') {
    opts.onReload?.();
    toast.error('Dữ liệu vừa được người khác cập nhật', {
      description: opts.onReload ? 'Đã tải lại bản mới nhất — kiểm tra lại rồi thao tác lần nữa.' : 'Tải lại trang để xem bản mới nhất rồi thao tác lần nữa.',
      duration: 8000,
    });
    return;
  }
  if (e.status === 403) {
    toast.error('Bạn không có quyền thực hiện thao tác này.');
    return;
  }
  toast.error(e.message || fallback, e.traceId ? { description: `Mã tra cứu: ${e.traceId}` } : undefined);
}
