export const TA_LOG_VIEW_PERMISSION = 'ta.log.view';

/**
 * Quyền sửa hồ sơ chấm công. Q-PERM-1 (TBD – default applied): chưa có mã quyền riêng cho hồ sơ chấm công nên
 * dùng quyền thêm log, đúng với mô tả đã seed của `ta.log.create`.
 */
export const TA_LOG_CREATE_PERMISSION = 'ta.log.create';

/** Độ dài tối đa của mã trên máy chấm công (cột `AttendanceCode`). */
export const ATTENDANCE_CODE_MAX_LENGTH = 50;

/** Mã lỗi backend mà form hồ sơ chấm công tự hiển thị trong ngăn kéo (không bật thêm toast). */
export const TA_LOG_FORM_ERROR_CODES: ReadonlySet<string> = new Set(['DUPLICATE_CODE']);
