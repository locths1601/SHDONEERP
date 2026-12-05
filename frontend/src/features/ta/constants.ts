import type {
  TaCardCountMode,
  TaDayType,
  TaLeavePayType,
  TaOverrideSource,
  TaResolvedSource,
  TaScheduleScopeType,
} from './types';

export const TA_SETUP_VIEW_PERMISSION = 'ta.setup.view';
export const TA_SETUP_MANAGE_PERMISSION = 'ta.setup.manage';
export const TA_SCHEDULE_VIEW_PERMISSION = 'ta.schedule.view';
export const TA_SCHEDULE_EDIT_PERMISSION = 'ta.schedule.edit';

/**
 * Giá trị đại diện cho "dùng chung tập đoàn" / "tất cả" trong các ô chọn.
 * Không dùng chuỗi rỗng vì Select dùng chung coi '' là chưa chọn.
 */
export const GROUP_WIDE_SCOPE = '__GROUP_WIDE__';
export const ALL_SCOPES = '__ALL_SCOPES__';
export const NONE_OPTION = '__NONE__';

/** Mã lỗi backend gắn được vào form (hiển thị trong ngăn kéo, không bật thêm toast). */
export const TA_FORM_ERROR_CODES: ReadonlySet<string> = new Set([
  'DUPLICATE_CODE',
  'REFERENCE_SCOPE_MISMATCH',
  'REFERENCE_INACTIVE',
  'REFERENCE_NOT_FOUND',
  'OT_INDEX_NOT_IN_SCALE',
  'TA_PERIOD_OVERLAP',
  'TA_INVALID_PERIOD_RANGE',
  'TA_BREAK_PERIOD_FLAGS',
  'TA_OT_PERIOD_FLAGS',
  'TA_AUTO_OT_WITHOUT_INDEX',
  'TA_SHIFT_NO_WORKING_PERIOD',
  'TA_SHIFT_PERIODS_REQUIRED',
  'TA_OT_SCALE_REQUIRED',
  'TA_THRESHOLD_NOT_INCREASING',
  'TA_THRESHOLDS_REQUIRED',
  'TA_INVALID_THRESHOLD',
  'TA_OT_DAYTYPE_DUPLICATE',
  'TA_OT_INDEX_DUPLICATE',
  'TA_OT_LINES_REQUIRED',
  'TA_DEDUCT_ONLY_PAID',
  'TA_LEAVE_UNIT_REQUIRED',
  'SCHEDULE_OVERLAP',
  'SCOPE_ID_REQUIRED',
  'INVALID_DATE_RANGE',
]);

export const ROUNDING_FORMULA_OPTIONS = [
  { value: '0', label: 'Làm tròn lên' },
  { value: '1', label: 'Làm tròn' },
  { value: '2', label: 'Làm tròn xuống' },
];

export const ROUNDING_FORMULA_LABELS: Record<number, string> = { 0: 'Lên', 1: 'Làm tròn', 2: 'Xuống' };

export const CARD_COUNT_MODE_OPTIONS: { value: TaCardCountMode; label: string; helper: string }[] = [
  { value: 'Ratio', label: 'Theo tỷ lệ', helper: 'Công = phút tính công / phút chuẩn × công của ca.' },
  { value: 'HalfStep', label: 'Theo bước nửa công', helper: 'Như theo tỷ lệ nhưng làm tròn theo bước 0,5 công.' },
  { value: 'Threshold', label: 'Theo ngưỡng', helper: 'Đủ x phút = y công (khai báo các bậc).' },
  { value: 'PresenceFixed', label: 'Có mặt = đủ công', helper: 'Có log là đủ công của ca, không phụ thuộc số phút.' },
];

export const CARD_COUNT_MODE_LABELS: Record<TaCardCountMode, string> = {
  Ratio: 'Tỷ lệ',
  HalfStep: 'Nửa công',
  Threshold: 'Ngưỡng',
  PresenceFixed: 'Có mặt',
};

export const DAY_TYPE_LABELS: Record<TaDayType, string> = {
  Workday: 'Ngày thường',
  Weekend: 'Ngày nghỉ tuần',
  Holiday: 'Ngày lễ',
};

export const DAY_TYPE_OPTIONS = (Object.keys(DAY_TYPE_LABELS) as TaDayType[]).map((v) => ({
  value: v,
  label: DAY_TYPE_LABELS[v],
}));

export const LEAVE_PAY_TYPE_LABELS: Record<TaLeavePayType, string> = {
  Paid: 'Có lương',
  Unpaid: 'Không lương',
  SocialInsurance: 'Hưởng BHXH',
};

export const LEAVE_PAY_TYPE_OPTIONS = (Object.keys(LEAVE_PAY_TYPE_LABELS) as TaLeavePayType[]).map((v) => ({
  value: v,
  label: LEAVE_PAY_TYPE_LABELS[v],
}));

export const SCOPE_TYPE_LABELS: Record<TaScheduleScopeType, string> = {
  Global: 'Toàn tập đoàn',
  LegalEntity: 'Pháp nhân',
  Branch: 'Chi nhánh',
  OrgUnit: 'Đơn vị',
  Employee: 'Nhân viên',
};

export const SCOPE_TYPE_OPTIONS = (['Employee', 'OrgUnit', 'Branch', 'LegalEntity', 'Global'] as TaScheduleScopeType[]).map(
  (v) => ({ value: v, label: SCOPE_TYPE_LABELS[v] })
);

export const OVERRIDE_SOURCE_LABELS: Record<TaOverrideSource, string> = {
  Manual: 'Thủ công',
  Import: 'Nhập Excel',
  MissionWeekend: 'Công tác cuối tuần',
};

/** Nhãn ngắn nguồn lịch (lưới / lịch tháng). */
export const RESOLVED_SOURCE_LABELS: Record<TaResolvedSource, { short: string; long: string }> = {
  DailyOverride: { short: 'Đổi ca', long: 'Đổi ca theo ngày' },
  Employee: { short: 'NV', long: 'Gán theo nhân viên' },
  OrgUnit: { short: 'Đơn vị', long: 'Gán theo đơn vị' },
  Branch: { short: 'CN', long: 'Gán theo chi nhánh' },
  LegalEntity: { short: 'PN', long: 'Gán theo pháp nhân' },
  Global: { short: 'Chung', long: 'Lịch chung tập đoàn' },
  None: { short: 'Chưa gán', long: 'Chưa gán lịch' },
};

/** Thứ ISO: 1 = Thứ 2 … 7 = Chủ nhật. */
export const ISO_WEEKDAYS: { iso: number; short: string; long: string }[] = [
  { iso: 1, short: 'T2', long: 'Thứ 2' },
  { iso: 2, short: 'T3', long: 'Thứ 3' },
  { iso: 3, short: 'T4', long: 'Thứ 4' },
  { iso: 4, short: 'T5', long: 'Thứ 5' },
  { iso: 5, short: 'T6', long: 'Thứ 6' },
  { iso: 6, short: 'T7', long: 'Thứ 7' },
  { iso: 7, short: 'CN', long: 'Chủ nhật' },
];

export const MAX_BULK_EMPLOYEES = 200;
export const MAX_RANGE_DAYS = 62;
