import type { TaLogImportRowResult, TaLogSource, TaLogStatus } from './types';

export const TA_LOG_VIEW_PERMISSION = 'ta.log.view';

/**
 * Quyền sửa hồ sơ chấm công. Q-PERM-1 (TBD – default applied): chưa có mã quyền riêng cho hồ sơ chấm công nên
 * dùng quyền thêm log, đúng với mô tả đã seed của `ta.log.create`.
 */
export const TA_LOG_CREATE_PERMISSION = 'ta.log.create';

/** Độ dài tối đa của mã trên máy chấm công (cột `AttendanceCode`). */
export const ATTENDANCE_CODE_MAX_LENGTH = 50;

/** Mã lỗi backend mà form hồ sơ chấm công tự hiển thị trong ngăn kéo (không bật thêm toast). */
export const TA_LOG_FORM_ERROR_CODES: ReadonlySet<string> = new Set(['DUPLICATE_CODE', 'DUPLICATE_LOG', 'LOG_TIME_IN_FUTURE']);

/** Quyền hủy (void) log — mã `.delete` theo spec §6 dù dòng log không bị xóa. */
export const TA_LOG_DELETE_PERMISSION = 'ta.log.delete';

/** Nhãn nguồn log. `Manual`: Q-LOGSRC (TBD – default applied) — hiện "HR nhập tay". */
export const LOG_SOURCE_LABELS: Record<TaLogSource, string> = {
  Device: 'Máy chấm công',
  Mobile: 'Điện thoại',
  Web: 'Web',
  Import: 'Nhập từ tệp',
  Explanation: 'Giải trình',
  Manual: 'HR nhập tay',
};

export const LOG_STATUS_LABELS: Record<TaLogStatus, string> = {
  Active: 'Hiệu lực',
  Voided: 'Đã hủy',
};

/** Độ dài tối đa của lý do hủy log (cột `VoidReason`). */
export const VOID_REASON_MAX_LENGTH = 500;

// ---------------------------------------------------------------- Nhập log từ tệp (T06)

/** Quyền nhập log từ tệp — độc lập với xem / thêm / hủy log (rule 40). */
export const TA_LOG_IMPORT_PERMISSION = 'ta.log.import';

export const LOG_IMPORT_ACCEPT = '.xlsx,.csv';
export const LOG_IMPORT_TEMPLATE_NAME = 'Mau_nhap_log_cham_cong.xlsx';
/** Giới hạn của một tệp (máy chủ kiểm: `TaLogsImportService.MaxRows`, 5 MB). */
export const LOG_IMPORT_MAX_ROWS = 10000;

// ---------------------------------------------------------------- Thiết bị chấm công (T08)

/** Độ dài tối đa (cột `Serial`, `Name` của Ta_Devices). */
export const DEVICE_SERIAL_MAX_LENGTH = 100;
export const DEVICE_NAME_MAX_LENGTH = 200;
/** Đường dẫn máy / middleware đẩy log (ghép sau địa chỉ API). */
export const DEVICE_PUSH_PATH = '/api/v1/ta/logs/device-push';
/** Số log tối đa một lần đẩy (máy chủ: `TaLogsDevicePushService.MaxLogsPerPush`). */
export const DEVICE_PUSH_MAX_LOGS = 1000;

export const LOG_IMPORT_RESULT_LABELS: Record<TaLogImportRowResult, string> = {
  Accepted: 'Nhận',
  Duplicate: 'Trùng log',
  UnknownCode: 'Mã lạ',
  OutsideEmployment: 'Ngoài thời gian làm việc',
  Invalid: 'Sai dữ liệu',
  PeriodLocked: 'Kỳ công đã khóa',
};

// ---------------------------------------------------------------- Xuất log ra Excel (T09)

/** Quyền xuất log — độc lập với xem / thêm / nhập / hủy log (rule 40). */
export const TA_LOG_EXPORT_PERMISSION = 'ta.log.export';
/** Số log tối đa một lần xuất (máy chủ: `TaLogsExportService.MaxRows`); vượt → 400 `EXPORT_TOO_LARGE`. */
export const LOG_EXPORT_MAX_ROWS = 20000;
