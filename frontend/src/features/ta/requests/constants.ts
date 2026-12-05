import type { StatusTone } from '@/components/common';
import { TA_REFERENCE_ERROR_CODES } from '../shared';
import type { TaHalfDaySession, TaLeaveUnit, TaRequestStatus, TaRequestType } from './types';

export const TA_LEAVE_REQUEST_VIEW_PERMISSION = 'ta.leave_request.view';
export const TA_LEAVE_REQUEST_CREATE_PERMISSION = 'ta.leave_request.create';
export const TA_LEAVE_REQUEST_APPROVE_PERMISSION = 'ta.leave_request.approve';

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
  Reject: 'Từ chối',
  Cancel: 'Hủy',
};

export const MAX_ATTACHMENTS = 10;
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_ACCEPT = '.pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx';
