import { MAX_OFFSET_MINUTES, formatOffset } from './timeOffset';
import type { TaShiftPeriod } from '../types';

/** Một khoảng thời gian của ca trước khi gửi (chưa đánh số thứ tự). */
export type ShiftPeriodInput = Omit<TaShiftPeriod, 'seq'>;

export interface ShiftPeriodIssue {
  /** Chỉ số khoảng theo thứ tự người dùng nhập (null = lỗi chung của ca). */
  index: number | null;
  code: string;
  message: string;
}

export interface ShiftPeriodValidationOptions {
  shiftCardCount: number;
  otScaleSetSelected: boolean;
  /** Các mức OT có trong bộ hệ số OT đã chọn; undefined = không kiểm tra. */
  allowedOtIndexes?: number[];
}

const rangeText = (p: ShiftPeriodInput) => `${formatOffset(p.startOffsetMinutes)} – ${formatOffset(p.endOffsetMinutes)}`;

/**
 * Kiểm tra phía client giống TaShift.Apply (backend): khoảng hợp lệ, không chồng lấn, cờ của khoảng nghỉ / OT,
 * có khoảng làm việc thường khi ca có công, có bộ hệ số OT khi dùng mức OT.
 */
export function validateShiftPeriods(periods: ShiftPeriodInput[], options: ShiftPeriodValidationOptions): ShiftPeriodIssue[] {
  const issues: ShiftPeriodIssue[] = [];
  if (periods.length === 0) {
    issues.push({ index: null, code: 'TA_SHIFT_PERIODS_REQUIRED', message: 'Ca cần ít nhất một khoảng thời gian.' });
    return issues;
  }
  if (periods.length > 20) {
    issues.push({ index: null, code: 'TA_SHIFT_PERIODS_TOO_MANY', message: 'Ca tối đa 20 khoảng thời gian.' });
  }

  periods.forEach((p, index) => {
    if (
      !Number.isFinite(p.startOffsetMinutes) ||
      !Number.isFinite(p.endOffsetMinutes) ||
      p.startOffsetMinutes < 0 ||
      p.endOffsetMinutes <= p.startOffsetMinutes ||
      p.endOffsetMinutes > MAX_OFFSET_MINUTES
    ) {
      issues.push({
        index,
        code: 'TA_INVALID_PERIOD_RANGE',
        message: 'Giờ kết thúc phải sau giờ bắt đầu (bật "hôm sau" nếu khoảng qua nửa đêm).',
      });
    }
    if (!p.isWorking && (p.otIndex > 0 || p.useForCardCount || p.isRequired || p.autoApproveOt)) {
      issues.push({
        index,
        code: 'TA_BREAK_PERIOD_FLAGS',
        message: 'Khoảng nghỉ không được tính công, bắt buộc hay OT.',
      });
    }
    if (p.otIndex > 0 && (p.useForCardCount || p.isRequired)) {
      issues.push({ index, code: 'TA_OT_PERIOD_FLAGS', message: 'Khoảng OT không được đồng thời tính công chuẩn hoặc bắt buộc.' });
    }
    if (p.otIndex === 0 && p.autoApproveOt) {
      issues.push({ index, code: 'TA_AUTO_OT_WITHOUT_INDEX', message: 'Chỉ khoảng có mức OT mới được tự duyệt OT.' });
    }
    if (p.otIndex > 0 && options.allowedOtIndexes && !options.allowedOtIndexes.includes(p.otIndex)) {
      issues.push({ index, code: 'OT_INDEX_NOT_IN_SCALE', message: `Bộ hệ số OT đã chọn chưa khai báo OT${p.otIndex}.` });
    }
  });

  // Chồng lấn: xét theo thứ tự giờ bắt đầu (backend sắp xếp trước khi kiểm tra).
  const sorted = periods
    .map((p, index) => ({ p, index }))
    .filter(({ p }) => Number.isFinite(p.startOffsetMinutes) && Number.isFinite(p.endOffsetMinutes))
    .sort((a, b) => a.p.startOffsetMinutes - b.p.startOffsetMinutes);
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const cur = sorted[i];
    if (cur.p.startOffsetMinutes < prev.p.endOffsetMinutes) {
      issues.push({
        index: cur.index,
        code: 'TA_PERIOD_OVERLAP',
        message: `Khoảng ${rangeText(cur.p)} chồng lấn khoảng ${rangeText(prev.p)}.`,
      });
    }
  }

  if (options.shiftCardCount > 0 && !periods.some((p) => p.isWorking && p.otIndex === 0)) {
    issues.push({ index: null, code: 'TA_SHIFT_NO_WORKING_PERIOD', message: 'Ca có công cần ít nhất một khoảng làm việc thường.' });
  }
  if (periods.some((p) => p.otIndex > 0) && !options.otScaleSetSelected) {
    issues.push({ index: null, code: 'TA_OT_SCALE_REQUIRED', message: 'Ca có khoảng OT phải chọn bộ hệ số OT.' });
  }
  return issues;
}

/** Phút làm việc chuẩn = tổng các khoảng làm việc không phải OT (giống TheoryNonOtMinutes ở backend). */
export function computeTheoryMinutes(periods: ShiftPeriodInput[]): number {
  return periods
    .filter((p) => p.isWorking && p.otIndex === 0 && p.endOffsetMinutes > p.startOffsetMinutes)
    .reduce((sum, p) => sum + (p.endOffsetMinutes - p.startOffsetMinutes), 0);
}

/** Sắp xếp theo giờ bắt đầu và đánh số seq từ 1 (payload gửi backend). */
export function toPeriodPayload(periods: ShiftPeriodInput[]): TaShiftPeriod[] {
  return [...periods]
    .sort((a, b) => a.startOffsetMinutes - b.startOffsetMinutes)
    .map((p, i) => ({ ...p, seq: i + 1 }));
}
