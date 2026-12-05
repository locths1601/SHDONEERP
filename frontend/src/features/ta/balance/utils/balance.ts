import { ENTITLEMENT_MAX_DAYS, ENTITLEMENT_MAX_YEAR, ENTITLEMENT_MIN_YEAR } from '../constants';

/** Số ngày theo vi-VN, tối đa 3 chữ số lẻ (nghỉ theo giờ quy đổi ra 0,125 ngày…): 0.5 → "0,5"; 12 → "12". */
const DAYS_VI = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });

export function formatDays(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  return DAYS_VI.format(value);
}

/** "Cả năm" hoặc "Tháng 03" — nhãn kỳ của một dòng khai báo. */
export const entitlementPeriodLabel = (month: number | null | undefined): string =>
  month ? `Tháng ${String(month).padStart(2, '0')}` : 'Cả năm';

/** Thứ tự hiển thị: dòng cả năm trước, rồi tháng 1 → 12. */
export const entitlementPeriodOrder = (month: number | null | undefined): number => month ?? 0;

/**
 * Đọc ô "Số ngày" người dùng gõ: nhận dấu phẩy hoặc dấu chấm thập phân ("1,5" / "1.5"), không nhận dấu phân cách hàng nghìn.
 * Trả `{ value }` khi hợp lệ (0 … 366, tối đa 2 chữ số lẻ như cột DECIMAL(6,2)), ngược lại `{ error }` để hiện dưới ô.
 */
export function parseDaysInput(text: string): { value: number; error?: undefined } | { value?: undefined; error: string } {
  const raw = text.trim();
  if (!raw) return { error: 'Số ngày không được để trống.' };
  if (!/^\d+([.,]\d+)?$/.test(raw)) return { error: 'Số ngày phải là số không âm, ví dụ 12 hoặc 1,5.' };
  const [, fraction = ''] = raw.split(/[.,]/);
  if (fraction.length > 2) return { error: 'Số ngày tối đa 2 chữ số thập phân.' };
  const value = Number(raw.replace(',', '.'));
  if (!Number.isFinite(value) || value > ENTITLEMENT_MAX_DAYS) return { error: `Số ngày phải từ 0 đến ${ENTITLEMENT_MAX_DAYS}.` };
  return { value };
}

/** Năm chọn được trên bộ lọc: hai năm trước → năm sau (khai báo quỹ đầu năm thường làm từ cuối năm trước). */
export function balanceYearOptions(currentYear: number, selectedYear?: number): number[] {
  const years = new Set<number>([currentYear - 2, currentYear - 1, currentYear, currentYear + 1]);
  if (selectedYear && isBalanceYear(selectedYear)) years.add(selectedYear);
  return [...years].filter(isBalanceYear).sort((a, b) => b - a);
}

export const isBalanceYear = (year: number): boolean =>
  Number.isInteger(year) && year >= ENTITLEMENT_MIN_YEAR && year <= ENTITLEMENT_MAX_YEAR;

/** Năm trên URL (`year`); sai / thiếu → năm hiện tại. */
export function readBalanceYear(raw: string | null, currentYear: number): number {
  const year = Number(raw);
  return raw && isBalanceYear(year) ? year : currentYear;
}

/**
 * Tông của ô "Còn lại": âm = quỹ bị giảm xuống dưới số đã nghỉ (cần HR xử lý); 0 = hết quỹ; còn lại = bình thường.
 */
export type RemainingTone = 'negative' | 'empty' | 'ok';

export const remainingTone = (remainingDays: number): RemainingTone => (remainingDays < 0 ? 'negative' : remainingDays === 0 ? 'empty' : 'ok');

/** Tháng còn thêm dòng được: chưa có dòng nào cho tháng đó. `null` = cả năm. */
export function availableEntitlementPeriods(existingMonths: ReadonlyArray<number | null>): Array<number | null> {
  const taken = new Set(existingMonths.map((m) => m ?? 0));
  const all: Array<number | null> = [null, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  return all.filter((m) => !taken.has(m ?? 0));
}
