import type { TaDayType } from './types';

/**
 * Hằng dùng chung giữa các khu vực TA. Nhãn / quyền / giới hạn riêng của một khu vực nằm ở `<khu vực>/constants.ts`.
 */

/**
 * Giá trị đại diện cho "dùng chung tập đoàn" / "tất cả" trong các ô chọn.
 * Không dùng chuỗi rỗng vì Select dùng chung coi '' là chưa chọn.
 */
export const GROUP_WIDE_SCOPE = '__GROUP_WIDE__';
export const ALL_SCOPES = '__ALL_SCOPES__';
export const NONE_OPTION = '__NONE__';

/**
 * Mã lỗi khi form tham chiếu một mục thiết lập (ca, mẫu ngày, mẫu tuần…) không hợp lệ — khu vực nào có form
 * chọn mục thiết lập thì gộp bộ này vào bộ mã lỗi form của mình (xem `createTaErrorToast`).
 */
export const TA_REFERENCE_ERROR_CODES: readonly string[] = ['REFERENCE_SCOPE_MISMATCH', 'REFERENCE_INACTIVE', 'REFERENCE_NOT_FOUND'];

export const DAY_TYPE_LABELS: Record<TaDayType, string> = {
  Workday: 'Ngày thường',
  Weekend: 'Ngày nghỉ tuần',
  Holiday: 'Ngày lễ',
};

export const DAY_TYPE_OPTIONS = (Object.keys(DAY_TYPE_LABELS) as TaDayType[]).map((v) => ({
  value: v,
  label: DAY_TYPE_LABELS[v],
}));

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
