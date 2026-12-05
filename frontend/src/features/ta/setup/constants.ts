import { TA_REFERENCE_ERROR_CODES } from '../shared';
import type { TaCardCountMode, TaLeavePayType } from './types';

export const TA_SETUP_VIEW_PERMISSION = 'ta.setup.view';
export const TA_SETUP_MANAGE_PERMISSION = 'ta.setup.manage';

/** Mã lỗi backend mà form thiết lập tự hiển thị trong ngăn kéo (không bật thêm toast). */
export const TA_SETUP_FORM_ERROR_CODES: ReadonlySet<string> = new Set([
  'DUPLICATE_CODE',
  ...TA_REFERENCE_ERROR_CODES,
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

export const LEAVE_PAY_TYPE_LABELS: Record<TaLeavePayType, string> = {
  Paid: 'Có lương',
  Unpaid: 'Không lương',
  SocialInsurance: 'Hưởng BHXH',
};

export const LEAVE_PAY_TYPE_OPTIONS = (Object.keys(LEAVE_PAY_TYPE_LABELS) as TaLeavePayType[]).map((v) => ({
  value: v,
  label: LEAVE_PAY_TYPE_LABELS[v],
}));
