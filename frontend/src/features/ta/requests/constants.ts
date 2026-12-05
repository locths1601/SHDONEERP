import type { StatusTone } from '@/components/common';
import { TA_REFERENCE_ERROR_CODES } from '../shared';
import type {
  TaApprovalCondition,
  TaExplanationMissingType,
  TaHalfDaySession,
  TaLateEarlyReasonType,
  TaLeaveUnit,
  TaListedRequestType,
  TaMissionKind,
  TaMissionUnit,
  TaOtCompensation,
  TaOtMode,
  TaRequestStatus,
  TaRequestType,
} from './types';

export const TA_LEAVE_REQUEST_VIEW_PERMISSION = 'ta.leave_request.view';
export const TA_LEAVE_REQUEST_CREATE_PERMISSION = 'ta.leave_request.create';
export const TA_LEAVE_REQUEST_APPROVE_PERMISSION = 'ta.leave_request.approve';

export const TA_MISSION_REQUEST_VIEW_PERMISSION = 'ta.mission_request.view';
export const TA_MISSION_REQUEST_CREATE_PERMISSION = 'ta.mission_request.create';
export const TA_MISSION_REQUEST_APPROVE_PERMISSION = 'ta.mission_request.approve';

export const TA_OT_REQUEST_VIEW_PERMISSION = 'ta.ot_request.view';
export const TA_OT_REQUEST_CREATE_PERMISSION = 'ta.ot_request.create';
export const TA_OT_REQUEST_APPROVE_PERMISSION = 'ta.ot_request.approve';

export const TA_EXPLANATION_VIEW_PERMISSION = 'ta.explanation.view';
export const TA_EXPLANATION_CREATE_PERMISSION = 'ta.explanation.create';
export const TA_EXPLANATION_APPROVE_PERMISSION = 'ta.explanation.approve';

export const TA_LATE_EARLY_REQUEST_VIEW_PERMISSION = 'ta.late_early_request.view';
export const TA_LATE_EARLY_REQUEST_CREATE_PERMISSION = 'ta.late_early_request.create';
export const TA_LATE_EARLY_REQUEST_APPROVE_PERMISSION = 'ta.late_early_request.approve';

/** Mã lỗi backend mà form lập đơn / hộp thoại duyệt – hủy tự hiển thị (không bật thêm toast). */
export const TA_REQUEST_FORM_ERROR_CODES: ReadonlySet<string> = new Set([
  ...TA_REFERENCE_ERROR_CODES,
  'NO_EMPLOYEE_PROFILE',
  'NO_WORKING_TIME',
  'LEAVE_OVERLAP',
  'LEAVE_UNIT_NOT_ALLOWED',
  'ATTACHMENT_REQUIRED',
  'INVALID_ATTACHMENT',
  'MAX_DAYS_EXCEEDED',
  'SINGLE_DAY_REQUIRED',
  'INVALID_DATE_RANGE',
  'DATE_RANGE_TOO_LONG',
  'INVALID_TIME_RANGE',
  'INVALID_HALF_DAY_SESSION',
  'COMMENT_REQUIRED',
  'REASON_REQUIRED',
  'CANCEL_REQUIRES_HR',
  'REQUEST_NOT_PENDING',
  'REQUEST_NOT_DRAFT',
  'REQUEST_ALREADY_CLOSED',
  'WORKFLOW_TERMINATED',
  // Đơn công tác
  'MISSION_OVERLAP',
  'INVALID_MISSION_KIND',
  'INVALID_MISSION_UNIT',
  'MULTI_DAY_REQUIRES_RANGE',
  'LOCATION_REQUIRED',
  'COUNTRY_REQUIRED',
  'INVALID_COUNTRY_CODE',
  'CURRENCY_REQUIRED',
  'INVALID_CURRENCY_CODE',
  'INVALID_COST',
  'TOO_MANY_ATTACHMENTS',
  // Đơn làm thêm giờ
  'OT_OVERLAP',
  'INVALID_OT_MODE',
  'INVALID_COMPENSATION',
  'INVALID_TIME',
  'INVALID_OT_HOURS',
  'OT_HOURS_REQUIRED',
  'OT_TOO_LONG',
  'COMP_OFF_DISABLED',
  'OT_LATE_REGISTRATION_EXPIRED',
  'REASON_TOO_LONG',
  // Giải trình công
  'EXPLANATION_OVERLAP',
  'INVALID_MISSING_TYPE',
  'WORK_DATE_IN_FUTURE',
  // Đơn vào trễ / ra sớm
  'LATE_EARLY_OVERLAP',
  'INVALID_MINUTES',
  'MINUTES_REQUIRED',
  'INVALID_REASON_TYPE',
  // Cấp duyệt bổ sung (T29): lỗi về ô của form cấu hình
  'LEGAL_ENTITY_REQUIRED',
  'REQUEST_TYPE_INVALID',
  'CONDITION_INVALID',
  'CONDITION_NOT_FOR_TYPE',
  'THRESHOLD_REQUIRED',
  'THRESHOLD_OUT_OF_RANGE',
  'SORT_ORDER_OUT_OF_RANGE',
  'NOTE_TOO_LONG',
  'APPROVER_NO_ACCOUNT',
]);

export const REQUEST_STATUS_LABELS: Record<TaRequestStatus, string> = {
  Draft: 'Nháp',
  Submitted: 'Chờ duyệt',
  Approved: 'Đã duyệt',
  Rejected: 'Từ chối',
  Cancelled: 'Đã hủy',
};

export const REQUEST_STATUS_TONES: Record<TaRequestStatus, StatusTone> = {
  Draft: 'neutral',
  Submitted: 'warning',
  Approved: 'success',
  Rejected: 'danger',
  Cancelled: 'neutral',
};

export const REQUEST_STATUS_OPTIONS = (Object.keys(REQUEST_STATUS_LABELS) as TaRequestStatus[]).map((value) => ({
  value,
  label: REQUEST_STATUS_LABELS[value],
}));

export const REQUEST_TYPE_LABELS: Record<TaRequestType, string> = {
  Leave: 'Đơn nghỉ',
  Mission: 'Đơn công tác',
  Ot: 'Đơn làm thêm giờ',
  LateEarly: 'Đơn vào trễ / ra sớm',
  Explanation: 'Giải trình công',
};

export const LEAVE_UNIT_LABELS: Record<TaLeaveUnit, string> = {
  Day: 'Cả ngày',
  HalfDay: 'Nửa ngày',
  Hour: 'Theo giờ',
};

export const HALF_DAY_SESSION_LABELS: Record<TaHalfDaySession, string> = {
  AM: 'Buổi sáng',
  PM: 'Buổi chiều',
};

/** Nhãn hành động trong lịch sử duyệt (Wf_History.Action). */
export const HISTORY_ACTION_LABELS: Record<string, string> = {
  Submit: 'Gửi duyệt',
  Approve: 'Duyệt',
  // T29: duyệt một cấp chưa phải cấp cuối — đơn chuyển sang người duyệt cấp sau.
  ApproveLevel: 'Duyệt cấp (chuyển cấp sau)',
  Reject: 'Từ chối',
  Cancel: 'Hủy',
};

export const MAX_ATTACHMENTS = 10;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_ACCEPT = '.pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx';

// ------------------------------------------------------------------ Đơn công tác / làm việc từ xa (T22)

export const MISSION_KIND_LABELS: Record<TaMissionKind, string> = {
  Domestic: 'Công tác trong nước',
  Overseas: 'Công tác nước ngoài',
  Wfh: 'Làm việc từ xa',
};

export const MISSION_KIND_OPTIONS = (Object.keys(MISSION_KIND_LABELS) as TaMissionKind[]).map((value) => ({ value, label: MISSION_KIND_LABELS[value] }));

export const MISSION_UNIT_LABELS: Record<TaMissionUnit, string> = {
  Day: 'Cả ngày',
  MultiDay: 'Nhiều ngày',
  HalfDay: 'Nửa ngày',
  Hour: 'Theo giờ',
};

export const MISSION_UNITS = Object.keys(MISSION_UNIT_LABELS) as TaMissionUnit[];

/** Loại tiền chọn được cho chi phí dự kiến (ISO 4217). Backend nhận mọi mã 3 chữ cái. */
export const MISSION_CURRENCY_OPTIONS = ['VND', 'USD', 'EUR', 'JPY', 'KRW', 'CNY', 'SGD', 'THB', 'AUD', 'GBP'].map((value) => ({ value, label: value }));

/** Loại đơn đã có màn lập / xem — dùng cho bộ lọc loại đơn của "Đơn của tôi" và hộp chờ duyệt. */
export const LISTED_REQUEST_TYPES: TaListedRequestType[] = ['Leave', 'Mission', 'Ot', 'LateEarly', 'Explanation'];

export const LISTED_REQUEST_TYPE_OPTIONS = LISTED_REQUEST_TYPES.map((value) => ({ value, label: REQUEST_TYPE_LABELS[value] }));

/** Đường dẫn màn danh sách của HR theo loại đơn. */
export const HR_REQUEST_PATHS: Record<TaListedRequestType, string> = {
  Leave: '/ta/requests',
  Mission: '/ta/mission-requests',
  Ot: '/ta/ot-requests',
  Explanation: '/ta/explanations',
  LateEarly: '/ta/late-early-requests',
};

export const HR_REQUEST_VIEW_PERMISSIONS: Record<TaListedRequestType, string> = {
  Leave: TA_LEAVE_REQUEST_VIEW_PERMISSION,
  Mission: TA_MISSION_REQUEST_VIEW_PERMISSION,
  Ot: TA_OT_REQUEST_VIEW_PERMISSION,
  Explanation: TA_EXPLANATION_VIEW_PERMISSION,
  LateEarly: TA_LATE_EARLY_REQUEST_VIEW_PERMISSION,
};

/** Màu của nhãn loại đơn trong các danh sách chung (hộp chờ duyệt, "Đơn của tôi"). */
export const REQUEST_TYPE_TONES: Record<TaListedRequestType, StatusTone> = {
  Leave: 'info',
  Mission: 'purple',
  Ot: 'warning',
  Explanation: 'neutral',
  LateEarly: 'success',
};

// ------------------------------------------------------------------ Đơn làm thêm giờ (T24)

export const OT_MODE_LABELS: Record<TaOtMode, string> = {
  TimeRange: 'Theo khoảng giờ',
  ByHour: 'Theo số giờ',
};

export const OT_MODES = Object.keys(OT_MODE_LABELS) as TaOtMode[];

export const OT_COMPENSATION_LABELS: Record<TaOtCompensation, string> = {
  Pay: 'Trả lương',
  CompOff: 'Nghỉ bù',
};

export const OT_COMPENSATION_OPTIONS = (Object.keys(OT_COMPENSATION_LABELS) as TaOtCompensation[]).map((value) => ({ value, label: OT_COMPENSATION_LABELS[value] }));

export const OT_MODE_OPTIONS = OT_MODES.map((value) => ({ value, label: OT_MODE_LABELS[value] }));

/** Một đơn (và mỗi ô số giờ) tối đa một ngày — như backend. */
export const OT_MAX_HOURS = 24;

// ------------------------------------------------------------------ Giải trình công (T28)

export const EXPLANATION_MISSING_TYPE_LABELS: Record<TaExplanationMissingType, string> = {
  In: 'Thiếu giờ vào',
  Out: 'Thiếu giờ ra',
  Both: 'Thiếu cả giờ vào và giờ ra',
};

export const EXPLANATION_MISSING_TYPES = Object.keys(EXPLANATION_MISSING_TYPE_LABELS) as TaExplanationMissingType[];

export const EXPLANATION_MISSING_TYPE_OPTIONS = EXPLANATION_MISSING_TYPES.map((value) => ({ value, label: EXPLANATION_MISSING_TYPE_LABELS[value] }));

/** Nhãn trạng thái của log chấm công do đơn tạo ra. */
export const EXPLANATION_LOG_STATUS_LABELS: Record<string, string> = {
  Active: 'Đang hiệu lực',
  Voided: 'Đã hủy',
};

export const EXPLANATION_REASON_MAX_LENGTH = 1000;

// ------------------------------------------------------------------ Đơn vào trễ / ra sớm (T27)

export const LATE_EARLY_REASON_TYPE_LABELS: Record<TaLateEarlyReasonType, string> = {
  ChildCare: 'Nuôi con nhỏ',
  Personal: 'Việc cá nhân',
  Other: 'Lý do khác',
};

export const LATE_EARLY_REASON_TYPES = Object.keys(LATE_EARLY_REASON_TYPE_LABELS) as TaLateEarlyReasonType[];

export const LATE_EARLY_REASON_TYPE_OPTIONS = LATE_EARLY_REASON_TYPES.map((value) => ({ value, label: LATE_EARLY_REASON_TYPE_LABELS[value] }));

/** Số phút tối đa mỗi phía, mỗi ngày — như backend (8 giờ). */
export const LATE_EARLY_MAX_MINUTES = 480;
/** Một đơn phủ tối đa 366 ngày — như backend. */
export const LATE_EARLY_MAX_DAYS = 366;
export const LATE_EARLY_REASON_MAX_LENGTH = 1000;

// ------------------------------------------------------------------ Cấp duyệt bổ sung theo điều kiện (T29)

/** Điều kiện thêm cấp duyệt — khớp TaApprovalConditions (backend) và CHECK của Ta_ApprovalLevelRules (migration 0169). */
export const APPROVAL_CONDITION_LABELS: Record<TaApprovalCondition, string> = {
  Always: 'Mọi đơn',
  LeaveDaysAbove: 'Nghỉ trên N ngày',
  MissionOverseas: 'Công tác nước ngoài',
  OtMonthHoursAbove: 'OT trong tháng trên N giờ',
};

/** Loại đơn mà điều kiện áp dụng; điều kiện không có ở đây ("Mọi đơn") dùng cho mọi loại đơn. */
export const APPROVAL_CONDITION_REQUEST_TYPE: Partial<Record<TaApprovalCondition, TaListedRequestType>> = {
  LeaveDaysAbove: 'Leave',
  MissionOverseas: 'Mission',
  OtMonthHoursAbove: 'Ot',
};

export const APPROVAL_THRESHOLD_MAX = 9999;
export const APPROVAL_SORT_ORDER_MAX = 99;
export const APPROVAL_NOTE_MAX_LENGTH = 500;
