import type { StatusTone } from '@/components/common/StatusBadge';
import type { TaDayType } from '../shared';
import type { TaCalculationStatus } from './types';

export const TA_TIMECARD_VIEW_PERMISSION = 'ta.timecard.view';
export const TA_TIMECARD_MANAGE_PERMISSION = 'ta.timecard.manage';
/** Sửa tay bảng công (T32) — server kiểm lại tại pháp nhân của ngày. */
export const TA_TIMECARD_EDIT_PERMISSION = 'ta.timecard.edit';
/** Xuất Excel tổng hợp công + payroll-feed (T36) — độc lập với quyền xem; server kiểm lại tại pháp nhân của kỳ. */
export const TA_TIMECARD_EXPORT_PERMISSION = 'ta.timecard.export';

/** Gốc khoá truy vấn của khu vực — mọi truy vấn bảng công bắt đầu bằng khoá này. */
export const TA_TIMECARD_QUERY_KEY = ['ta-timecard'] as const;

/** Giới hạn khoảng ngày của GET /days và POST /recalculate (backend: TA_CALC_RANGE_TOO_LONG). */
export const MAX_TIMECARD_RANGE_DAYS = 62;

/**
 * Mã lỗi của lệnh tính lại mà MÀN HÌNH tự hiển thị trong banner phía trên lưới (không bật thêm toast) —
 * thông điệp kèm theo do backend soạn và an toàn để hiện cho người dùng.
 */
export const TA_TIMECARD_FORM_ERROR_CODES: ReadonlySet<string> = new Set([
  'TA_CALC_RANGE_TOO_LONG',
  'TA_CALC_INVALID_RANGE',
  'TA_CALC_EMPLOYEE_REQUIRED',
  'TA_CALC_EMPLOYEE_NOT_FOUND',
  'TA_CALC_MULTIPLE_LEGAL_ENTITIES',
  'TA_CALC_FAILED',
]);

/** Mã hiển thị cho ngày không có `calculationStatus` (backend trả null). */
export const NORMAL_CALCULATION_STATUS = 'Normal';
export const NORMAL_CALCULATION_STATUS_LABEL = 'Bình thường';

export const CALCULATION_STATUS_LABELS: Record<TaCalculationStatus, string> = {
  NoSchedule: 'Chưa có lịch',
  InvalidPeriodBalance: 'Lệch cân đối công',
  MissingIn: 'Thiếu giờ vào',
  MissingOut: 'Thiếu giờ ra',
  NeedsExplanation: 'Cần giải trình',
  Exempt: 'Miễn chấm công',
};

/** Đỏ = dữ liệu sai / thiếu phải xử lý; hổ phách = cần người xem lại; xanh dương = ngoại lệ hợp lệ. */
export const CALCULATION_STATUS_TONE: Record<TaCalculationStatus, StatusTone> = {
  NoSchedule: 'warning',
  InvalidPeriodBalance: 'danger',
  MissingIn: 'danger',
  MissingOut: 'danger',
  NeedsExplanation: 'warning',
  Exempt: 'info',
};

/** Tông của loại ngày — cùng quy ước với lịch làm việc: ngày thường xanh, nghỉ tuần xám, lễ đỏ. */
export const TIMECARD_DAY_TYPE_TONE: Record<TaDayType, StatusTone> = {
  Workday: 'success',
  Weekend: 'neutral',
  Holiday: 'danger',
};

// ------------------------------------------------------------------ Lưới bảng công — T16

export const TIMECARD_GRID_PAGE_SIZES = [25, 50, 100] as const;
export const TIMECARD_GRID_DEFAULT_PAGE_SIZE = 25;

export const CALC_TRIGGER_LABELS: Record<string, string> = {
  Manual: 'HR bấm tính lại',
  Nightly: 'Chạy đêm',
  RequestApproved: 'Đơn được duyệt',
  LogChanged: 'Log thay đổi',
};

export const CALC_RUN_STATUS_LABELS: Record<string, string> = {
  Queued: 'Đang chờ',
  Running: 'Đang chạy',
  Succeeded: 'Thành công',
  Failed: 'Thất bại',
  Skipped: 'Bỏ qua',
};

/** Tông trạng thái lần chạy (Rule 20): đã gửi xanh dương, đang xử lý hổ phách, xong xanh lá, lỗi đỏ, bỏ qua xám. */
export const CALC_RUN_STATUS_TONE: Record<string, StatusTone> = {
  Queued: 'info',
  Running: 'warning',
  Succeeded: 'success',
  Failed: 'danger',
  Skipped: 'neutral',
};

/** Danh sách lần tính công (T17) — màn riêng, chỉ người có quyền tính lại. */
export const TA_CALC_RUNS_PATH = 'ta/timecards/runs';
