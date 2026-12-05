/**
 * Logic thuần của sửa tay ngày công (T32): trường nào sửa được, đọc giá trị người dùng gõ, kiểm lý do, dựng request.
 * Server là nơi quyết định (danh sách trường + khoảng giá trị ở `TaTimecardOverrideFields`); ở đây chỉ báo lỗi sớm theo cùng quy tắc.
 * Kiểm thử ở `__tests__/timecardOverride.test.ts`.
 */
import type { SetTaTimecardOverrideRequest } from '../types';
import { formatMinutes } from './timecard';

export type TimecardOverrideKind = 'minutes' | 'card';

/** Phút 0…1440 (một ngày), công 0…10 với tối đa 3 chữ số thập phân — khớp server. */
export const OVERRIDE_MAX_MINUTES = 1440;
export const OVERRIDE_MAX_CARD = 10;
export const OVERRIDE_CARD_DECIMALS = 3;
export const OVERRIDE_REASON_MAX_LENGTH = 1000;

const OT_FIELDS = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`Ot${i + 1}Minutes`, 'minutes' as const]));

/** Trường được sửa tay (tên cột PascalCase của server) → loại giá trị. Tổng (TotalOt, LeaveMinutes) không sửa trực tiếp. */
export const TIMECARD_OVERRIDE_FIELDS: Readonly<Record<string, TimecardOverrideKind>> = {
  WorkingMinutes: 'minutes',
  NonOtMinutes: 'minutes',
  PaidLeaveMinutes: 'minutes',
  UnpaidLeaveMinutes: 'minutes',
  SocialInsuranceLeaveMinutes: 'minutes',
  MissionMinutes: 'minutes',
  AbsentMinutes: 'minutes',
  NightMinutes: 'minutes',
  NightNonOtMinutes: 'minutes',
  CalculatedLateMinutes: 'minutes',
  CalculatedEarlyMinutes: 'minutes',
  ...OT_FIELDS,
  OtCompOffMinutes: 'minutes',
  WorkingCardCount: 'card',
  LeavePaidCardCount: 'card',
  LeaveUnpaidCardCount: 'card',
  LeaveSocialInsuranceCardCount: 'card',
  MissionCardCount: 'card',
  AbsentCardCount: 'card',
  HolidayCardCount: 'card',
  RecognizedCardCount: 'card',
};

export const isOverridableField = (field: string): boolean => Object.prototype.hasOwnProperty.call(TIMECARD_OVERRIDE_FIELDS, field);

export const overrideKindOf = (field: string): TimecardOverrideKind | null => (isOverridableField(field) ? TIMECARD_OVERRIDE_FIELDS[field] : null);

export type ParsedOverride = { value: number } | { error: string };

const MINUTES_ERROR = `Nhập "giờ:phút" (vd. 7:45) hoặc số phút nguyên, từ 0 đến 24:00.`;
const CARD_ERROR = `Nhập số công từ 0 đến ${OVERRIDE_MAX_CARD}, tối đa ${OVERRIDE_CARD_DECIMALS} chữ số thập phân (vd. 0,5).`;

/** Giá trị người dùng gõ → số gửi server. Phút: "7:45" hoặc "465"; công: "0,5" hoặc "0.5". */
export function parseOverrideInput(field: string, text: string): ParsedOverride {
  const kind = overrideKindOf(field);
  if (!kind) return { error: 'Trường này không sửa tay được.' };
  const t = text.trim();

  if (kind === 'minutes') {
    let minutes: number;
    const hm = /^(\d{1,2}):(\d{2})$/.exec(t);
    if (hm) {
      const m = Number(hm[2]);
      if (m >= 60) return { error: MINUTES_ERROR };
      minutes = Number(hm[1]) * 60 + m;
    } else if (/^\d{1,4}$/.test(t)) {
      minutes = Number(t);
    } else {
      return { error: MINUTES_ERROR };
    }
    return minutes <= OVERRIDE_MAX_MINUTES ? { value: minutes } : { error: MINUTES_ERROR };
  }

  if (!new RegExp(`^\\d{1,2}([.,]\\d{1,${OVERRIDE_CARD_DECIMALS}})?$`).test(t)) return { error: CARD_ERROR };
  const value = Number(t.replace(',', '.'));
  return value <= OVERRIDE_MAX_CARD ? { value } : { error: CARD_ERROR };
}

/** Giá trị đang có → chuỗi điền sẵn vào ô nhập (phân tích lại bằng `parseOverrideInput` ra đúng giá trị đó). */
export function formatOverrideInput(field: string, value: number): string {
  return overrideKindOf(field) === 'minutes' ? formatMinutes(value) : String(Number(value.toFixed(OVERRIDE_CARD_DECIMALS))).replace('.', ',');
}

/** Lý do bắt buộc, tối đa 1000 ký tự; null = hợp lệ. */
export function validateOverrideReason(reason: string): string | null {
  const t = reason.trim();
  if (!t) return 'Phải nhập lý do sửa tay.';
  if (t.length > OVERRIDE_REASON_MAX_LENGTH) return `Lý do tối đa ${OVERRIDE_REASON_MAX_LENGTH} ký tự.`;
  return null;
}

export const buildOverrideRequest = (fieldName: string, value: number, reason: string, rowVersionBase64: string): SetTaTimecardOverrideRequest => ({
  fieldName,
  value,
  reason: reason.trim(),
  rowVersionBase64,
});
