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

export const TA_FORBIDDEN_MESSAGE = 'Bạn không có quyền thực hiện thao tác này.';
export const TA_CONFLICT_MESSAGE = 'Dữ liệu đã bị người khác thay đổi. Danh sách đã được tải lại, vui lòng kiểm tra và thao tác lại.';
