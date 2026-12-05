import { toast } from 'sonner';
import {
  TA_CONFLICT_MESSAGE,
  TA_FORBIDDEN_MESSAGE,
  TA_PERIOD_LOCKED_MESSAGE,
  TA_PERIOD_LOCKED_TITLE,
  asTaApiError,
  isTaConcurrencyConflict,
  isTaForbidden,
  isTaPeriodLocked,
} from './errors';

/**
 * Toast lỗi chung của module TA cho `onError` của mutation. Mỗi khu vực tạo hàm của mình với bộ mã lỗi mà FORM
 * của khu vực đó tự hiển thị trong ngăn kéo (không bật thêm toast):
 *
 *   const logErrorToast = createTaErrorToast(TA_LOG_FORM_ERROR_CODES);
 *   useMutation({ …, onError: logErrorToast('Không thể lưu log.') });          // có form
 *   useMutation({ …, onError: logErrorToast('Không thể xoá log.', false) });   // xoá / đổi trạng thái: luôn toast
 *
 * 403 báo rõ không có quyền; 409 xung đột phiên bản có thông báo riêng (409 nghiệp vụ như HAS_DEPENDENT_RECORDS
 * dùng thông điệp của backend); kỳ công đã khóa (TA_PERIOD_LOCKED) có tiêu đề riêng kèm thông điệp nêu kỳ của backend.
 */
export const createTaErrorToast =
  (formErrorCodes: ReadonlySet<string>) =>
  (fallback: string, shownInForm = true) =>
  (err: unknown): void => {
    const e = asTaApiError(err);
    // Thao tác không có form (xoá, đổi trạng thái) thì luôn phải báo bằng toast.
    if (shownInForm && e.code && formErrorCodes.has(e.code)) return;
    if (isTaForbidden(err)) {
      toast.error(TA_FORBIDDEN_MESSAGE);
      return;
    }
    if (isTaPeriodLocked(err)) {
      toast.error(TA_PERIOD_LOCKED_TITLE, { description: e.message || TA_PERIOD_LOCKED_MESSAGE });
      return;
    }
    if (isTaConcurrencyConflict(err)) {
      toast.error(TA_CONFLICT_MESSAGE);
      return;
    }
    toast.error(e.message || fallback);
  };
