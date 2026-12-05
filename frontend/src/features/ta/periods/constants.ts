import type { StatusTone } from '@/components/common';
import type { TaPeriodStatus } from './types';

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
