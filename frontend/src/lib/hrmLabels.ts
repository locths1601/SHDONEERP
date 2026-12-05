/**
 * Nhãn tiếng Việt cho các mã HRM mà API trả về dạng mã (sự kiện, trạng thái HĐ, gói lương, quan hệ lao động).
 * Mã chưa có trong bảng → trả nguyên mã để không mất thông tin.
 */

export type LabelTone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';

/** Mã sự kiện trên sổ cái biến động / dòng thời gian (EmploymentEvents.EventCode + mã loại quyết định). */
export const HRM_EVENT_LABELS: Record<string, string> = {
  HIRED: 'Tiếp nhận',
  REHIRED: 'Tái tuyển dụng',
  TERMINATED: 'Nghỉ việc',
  EMPLOYMENT_TERMINATED: 'Nghỉ việc',
  EMPLOYMENT_TERMINATION_CANCELLED: 'Hủy nghỉ việc',
  ASSIGNMENT_TRANSFERRED: 'Điều chuyển / phân công',
  TRANSFERRED: 'Điều chuyển / phân công',
  PROBATION_PASSED: 'Hết thử việc',
  CONTRACT_SIGNED: 'Ký hợp đồng',
  CONTRACT_AMENDED: 'Ký phụ lục',
  CONTRACT_CANCELLED: 'Hủy hợp đồng',
  COMPENSATION_CHANGED: 'Thay đổi lương',
  COMPENSATION_ADJUSTED: 'Thay đổi lương',
  COMPENSATION_SOURCE_LINKED: 'Gắn lương với hợp đồng',
  ACTION_REVERTED: 'Hủy quyết định',
  ACTION_CORRECTED: 'Đính chính quyết định',
  TRANSFER: 'Đổi phòng ban / đơn vị',
  PROMOTE: 'Thăng chức',
  DEMOTE: 'Giáng chức / miễn nhiệm',
  APPOINT: 'Bổ nhiệm',
  DISMISS_POSITION: 'Miễn nhiệm',
  CHANGE_GRADE: 'Đổi cấp bậc',
  CHANGE_MANAGER: 'Đổi quản lý trực tiếp',
  RELOCATE: 'Đổi nơi làm việc',
  CONCURRENT_ASSIGN: 'Kiêm nhiệm',
  END_CONCURRENT: 'Thôi kiêm nhiệm',
  CHANGE_COMPENSATION: 'Điều chỉnh lương / phụ cấp',
  CONFIRM_PROBATION: 'Công nhận hết thử việc',
  RENEW_CONTRACT: 'Ký tiếp hợp đồng',
  TERMINATE: 'Nghỉ việc',
};

export const hrmEventLabel = (code?: string | null) => (code ? HRM_EVENT_LABELS[code] ?? code : '—');

/** Dòng thời gian: tiêu đề sự kiện cũ đôi khi là mã (VD "EMPLOYMENT_TERMINATED") — dịch nếu là mã. */
export const hrmEventTitle = (title: string) => (/^[A-Z][A-Z0-9_]+$/.test(title) ? HRM_EVENT_LABELS[title] ?? title : title);

const tone = (label: string, t: LabelTone) => ({ label, tone: t });

export const CONTRACT_STATUS_LABELS: Record<string, { label: string; tone: LabelTone }> = {
  Draft: tone('Chưa ký', 'warning'),
  Signed: tone('Đã ký', 'success'),
  Effective: tone('Đang hiệu lực', 'success'),
  Active: tone('Đang hiệu lực', 'success'),
  Expired: tone('Hết hạn', 'neutral'),
  Terminated: tone('Đã chấm dứt', 'neutral'),
  Cancelled: tone('Đã hủy', 'danger'),
};

export const PACKAGE_STATUS_LABELS: Record<string, { label: string; tone: LabelTone }> = {
  Draft: tone('Nháp', 'warning'),
  Approved: tone('Đang áp dụng', 'success'),
  Inactive: tone('Đã kết thúc', 'neutral'),
  Cancelled: tone('Đã hủy', 'danger'),
  /** Mã hiển thị suy ra theo ngày (xem packageDisplayStatus) — không lưu trong CSDL. */
  Upcoming: tone('Sắp hiệu lực', 'info'),
};

export const EMPLOYMENT_STATUS_LABELS: Record<string, { label: string; tone: LabelTone }> = {
  Active: tone('Đang làm việc', 'success'),
  Probation: tone('Thử việc', 'warning'),
  OnLeave: tone('Tạm hoãn', 'info'),
  Terminated: tone('Đã nghỉ việc', 'neutral'),
  Resigned: tone('Đã nghỉ việc', 'neutral'),
};

/** Trạng thái hồ sơ nhân viên (Employees.Status) — danh sách và trang hồ sơ dùng chung. */
export const EMPLOYEE_STATUS_LABELS: Record<string, { label: string; tone: LabelTone }> = {
  Active: tone('Đang làm việc', 'success'),
  Probation: tone('Thử việc', 'warning'),
  OnLeave: tone('Tạm nghỉ', 'info'),
  Resigned: tone('Đã nghỉ việc', 'neutral'),
};

export const statusLabel = (map: Record<string, { label: string; tone: LabelTone }>, code?: string | null) =>
  (code && map[code]) || { label: code || '—', tone: 'neutral' as LabelTone };

/** Lớp màu nhãn trạng thái (đồng bộ màu với Badge). */
export const TONE_CLASSES: Record<LabelTone, string> = {
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  info: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800',
  warning: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  danger: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
  neutral: 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800/60 dark:text-slate-300 dark:border-slate-700',
};

/** Gói lương còn hiệu lực vào ngày <paramref name="today"/> (yyyy-MM-dd). */
export const isPackageInForce = (p: { status: string; effectiveFrom: string; effectiveTo?: string | null }, today: string) =>
  (p.status === 'Approved' || p.status === 'Inactive') && p.effectiveFrom.slice(0, 10) <= today
  && (!p.effectiveTo || p.effectiveTo.slice(0, 10) >= today);

/**
 * Mã trạng thái HIỂN THỊ của gói lương tại ngày <paramref name="today"/> (yyyy-MM-dd).
 * Trong CSDL "Inactive" nghĩa là gói đã có ngày kết thúc nhưng VẪN hiệu lực tới ngày đó (vd. ghi
 * quyết định chuyển chính thức có hiệu lực tương lai), còn "Approved" có thể là gói chưa đến ngày.
 * Hiển thị theo mã thô làm gói đang trả lương bị ghi "Đã kết thúc" và gói tương lai ghi "Đang áp dụng".
 */
export const packageDisplayStatus = (p: { status: string; effectiveFrom: string; effectiveTo?: string | null }, today: string): string => {
  if (p.status !== 'Approved' && p.status !== 'Inactive') return p.status;
  if (p.effectiveFrom.slice(0, 10) > today) return 'Upcoming';
  if (p.effectiveTo && p.effectiveTo.slice(0, 10) < today) return 'Inactive';
  return 'Approved';
};
