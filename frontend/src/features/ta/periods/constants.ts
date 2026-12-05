import type { StatusTone } from '@/components/common';
import type { TaConfirmationStatus, TaPeriodStatus, TaUnitApprovalStatus } from './types';

/**
 * Quyền của kỳ công: tạo / chuyển trạng thái / khóa / mở lại cần `ta.period.manage`; xem danh sách dùng quyền xem bảng công
 * (không có mã quyền xem kỳ riêng — Q-PERM-1, TBD – default applied).
 */
export const TA_PERIOD_MANAGE_PERMISSION = 'ta.period.manage';
export const TA_PERIOD_VIEW_PERMISSION = 'ta.timecard.view';

/** Một kỳ tối đa 62 ngày tính cả hai đầu — khớp `TaTimecardPeriod.MaxDays` (backend) và giới hạn của lưới bảng công. */
export const PERIOD_MAX_DAYS = 62;
export const PERIOD_CODE_MAX_LENGTH = 20;
export const PERIOD_REOPEN_REASON_MAX_LENGTH = 1000;

export const PERIOD_STATUSES: readonly TaPeriodStatus[] = ['Open', 'EmployeeConfirming', 'ManagerApproving', 'Locked'];

export const PERIOD_STATUS_META: Record<TaPeriodStatus, { label: string; tone: StatusTone; hint: string }> = {
  Open: { label: 'Đang mở', tone: 'info', hint: 'Tính lại tự do; chưa mở cho nhân viên xác nhận.' },
  EmployeeConfirming: { label: 'Nhân viên xác nhận', tone: 'warning', hint: 'Nhân viên xác nhận hoặc khiếu nại ngày công; vẫn tính lại được.' },
  ManagerApproving: { label: 'Quản lý duyệt', tone: 'purple', hint: 'Các đơn vị duyệt bảng công; dữ liệu đổi thì đơn vị đã duyệt quay về chờ duyệt.' },
  Locked: { label: 'Đã khóa', tone: 'danger', hint: 'Không tính lại, không sửa tay, không duyệt đơn có ngày trong kỳ.' },
};

/** Mã lỗi backend mà form tạo kỳ tự hiển thị tại ô nhập (không bật thêm toast). */
export const TA_PERIOD_FORM_ERROR_CODES: ReadonlySet<string> = new Set([
  'DUPLICATE_CODE',
  'TA_PERIOD_CODE_INVALID',
  'TA_PERIOD_OVERLAP',
  'TA_PERIOD_INVALID_RANGE',
  'TA_PERIOD_RANGE_TOO_LONG',
]);

/** Khóa truy vấn của khu vực — khu vực khác làm đổi số ngày công của kỳ có thể invalidate khóa này. */
export const TA_PERIODS_QUERY_KEY = ['ta-periods'] as const;

// ---------------------------------------------------------------- Bảng công đơn vị (T35)

/** Duyệt thay đơn vị chưa có người được giao (HR). Trưởng đơn vị duyệt đơn vị được giao mà không cần quyền này. */
export const TA_TIMECARD_APPROVE_PERMISSION = 'ta.timecard.approve';
export const UNIT_APPROVAL_COMMENT_MAX_LENGTH = 1000;

export const UNIT_APPROVAL_STATUS_META: Record<TaUnitApprovalStatus, { label: string; tone: StatusTone; hint: string }> = {
  Pending: { label: 'Chờ duyệt', tone: 'warning', hint: 'Chờ người duyệt của đơn vị.' },
  InProgress: { label: 'Đang duyệt', tone: 'info', hint: 'Đã qua một cấp, chờ cấp duyệt tiếp theo.' },
  Approved: { label: 'Đã duyệt', tone: 'success', hint: 'Dữ liệu công của đơn vị thay đổi thì quay về chờ duyệt.' },
  Rejected: { label: 'Bị từ chối', tone: 'danger', hint: 'HR xử lý lý do từ chối rồi gửi duyệt lại.' },
};

/** Khóa truy vấn bảng công đơn vị (danh sách theo kỳ, hộp duyệt, chi tiết). */
export const TA_PERIOD_APPROVALS_QUERY_KEY = ['ta-period-approvals'] as const;

// ---------------------------------------------------------------- Xác nhận công của nhân viên (T34)

/** Lý do khiếu nại / ghi chú xử lý tối đa — khớp `TaTimecardConfirmation.CommentMaxLength` (backend). */
export const CONFIRMATION_COMMENT_MAX_LENGTH = 1000;

/** Thứ tự hiển thị: việc cần làm trước. */
export const CONFIRMATION_STATUSES: readonly TaConfirmationStatus[] = ['Disputed', 'Pending', 'Confirmed', 'AutoConfirmed', 'Resolved'];

export const CONFIRMATION_STATUS_META: Record<TaConfirmationStatus, { label: string; tone: StatusTone; hint: string }> = {
  Pending: { label: 'Chờ xác nhận', tone: 'warning', hint: 'Chưa trả lời; quá hạn thì hệ thống tự xác nhận.' },
  Confirmed: { label: 'Đã xác nhận', tone: 'success', hint: 'Nhân viên đồng ý bảng công của kỳ.' },
  AutoConfirmed: { label: 'Tự xác nhận', tone: 'neutral', hint: 'Không trả lời trước hạn — hệ thống tự xác nhận.' },
  Disputed: { label: 'Khiếu nại', tone: 'danger', hint: 'Không đồng ý một số ngày; HR phải xử lý trước khi chuyển kỳ.' },
  Resolved: { label: 'Đã xử lý', tone: 'info', hint: 'HR đã xử lý khiếu nại.' },
};

/** Khóa truy vấn xác nhận công (tiến độ / danh sách theo kỳ, của tôi). */
export const TA_PERIOD_CONFIRMATIONS_QUERY_KEY = ['ta-period-confirmations'] as const;
