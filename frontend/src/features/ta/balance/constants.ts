/** Ba quyền độc lập của quỹ phép (rule 40): xem, khai báo / sửa, nhập Excel. Có quyền này không suy ra quyền kia. */
export const TA_LEAVE_BALANCE_VIEW_PERMISSION = 'ta.leave_balance.view';
export const TA_LEAVE_BALANCE_EDIT_PERMISSION = 'ta.leave_balance.edit';
export const TA_LEAVE_BALANCE_IMPORT_PERMISSION = 'ta.leave_balance.import';

/** Giới hạn của một dòng khai báo — khớp `TaLeaveEntitlement` (backend) và cột `Days DECIMAL(6,2)`. */
export const ENTITLEMENT_MAX_DAYS = 366;
export const ENTITLEMENT_NOTE_MAX_LENGTH = 500;
export const ENTITLEMENT_MIN_YEAR = 2000;
export const ENTITLEMENT_MAX_YEAR = 2100;

export const ENTITLEMENT_IMPORT_ACCEPT = '.xlsx,.csv';
export const ENTITLEMENT_IMPORT_TEMPLATE_NAME = 'Mau_nhap_quy_phep.xlsx';
export const ENTITLEMENT_IMPORT_MAX_ROWS = 2000;

/** Mã lỗi backend mà form khai báo quỹ tự hiển thị trong ngăn kéo (không bật thêm toast). */
export const TA_BALANCE_FORM_ERROR_CODES: ReadonlySet<string> = new Set([
  'DUPLICATE_ENTITLEMENT',
  'LEAVE_TYPE_NOT_DEDUCTING',
  'INVALID_DAYS',
  'INVALID_YEAR',
  'INVALID_MONTH',
  'REFERENCE_SCOPE_MISMATCH',
  'REFERENCE_INACTIVE',
  'REFERENCE_NOT_FOUND',
  'IMPORT_HAS_ERRORS',
]);

// ---------------------------------------------------------------- Sổ nghỉ bù (T26) — dùng chung ba quyền của quỹ phép

/** Khớp `TaCompOffLedgerEntry` (backend): điều chỉnh khác 0, |phút| ≤ 60.000; ghi chú bắt buộc, ≤ 500 ký tự. */
export const COMP_OFF_ADJUST_MAX_MINUTES = 60000;
export const COMP_OFF_NOTE_MAX_LENGTH = 500;
/** Số ngày cảnh báo "sắp hết hạn" — khớp `TaCompOffDefaults.WarnDays`. */
export const COMP_OFF_WARN_DAYS = 30;
