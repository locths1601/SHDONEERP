/**
 * Phân loại lỗi API của module TA (dạng { status, code, message, traceId } do apiClient gắn vào Error).
 * Lưu ý: backend trả HTTP 409 cho cả xung đột phiên bản (CONCURRENCY_CONFLICT) lẫn lỗi nghiệp vụ
 * (DUPLICATE_CODE, HAS_DEPENDENT_RECORDS…) — chỉ loại đầu mới là "người khác vừa sửa, tải lại mới nhất".
 */
export interface TaApiError {
  status?: number;
  code?: string;
  message?: string;
  traceId?: string;
}

export const asTaApiError = (error: unknown): TaApiError =>
  error && typeof error === 'object' ? (error as TaApiError) : {};

export const isTaForbidden = (error: unknown): boolean => asTaApiError(error).status === 403;

export const isTaConcurrencyConflict = (error: unknown): boolean => {
  const e = asTaApiError(error);
  return e.code === 'CONCURRENCY_CONFLICT' || (e.status === 409 && !e.code);
};

/** Mã chung khi thay đổi chạm ngày của kỳ công đã khóa — mọi đường ghi của module TA trả đúng mã này (T31). */
export const TA_PERIOD_LOCKED_CODE = 'TA_PERIOD_LOCKED';

export const isTaPeriodLocked = (error: unknown): boolean => asTaApiError(error).code === TA_PERIOD_LOCKED_CODE;

export const TA_PERIOD_LOCKED_TITLE = 'Kỳ công đã khóa';
/** Chỉ dùng khi máy chủ không gửi thông điệp (thông điệp của máy chủ nêu đúng kỳ và khoảng ngày). */
export const TA_PERIOD_LOCKED_MESSAGE =
  'Ngày này thuộc kỳ công đã khóa nên không thay đổi được. Người có quyền quản lý kỳ công phải mở lại kỳ trước.';

export const TA_FORBIDDEN_MESSAGE = 'Bạn không có quyền thực hiện thao tác này.';
export const TA_CONFLICT_MESSAGE = 'Dữ liệu đã bị người khác thay đổi. Danh sách đã được tải lại, vui lòng kiểm tra và thao tác lại.';
