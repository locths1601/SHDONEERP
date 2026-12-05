import { formatUtcDate } from './utils';

/**
 * Định dạng dùng chung cho cả phân hệ HRM (Rule 25 mục 1.4): MỘT nguồn duy nhất —
 * các hàm cũ (`formatDay`, `dmy`, `formatDate` của từng feature) chỉ còn là bí danh trỏ về đây.
 */

/** Ngày nghiệp vụ (`yyyy-MM-dd…`, không đổi múi giờ) → `dd/MM/yyyy`; rỗng → `empty`. */
export const hrmDate = (iso?: string | null, empty = '—'): string => {
  if (!iso) return empty;
  const m = iso.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
};

/** Mốc thời gian UTC từ API (`*AtUtc`) → giờ địa phương `dd/MM/yyyy HH:mm`. */
export const hrmDateTime = (utc?: string | null): string => formatUtcDate(utc);

/** Số tiền VND: `12.500.000 đ`; rỗng → `—`. */
export const hrmMoney = (n?: number | null, withUnit = true): string =>
  n == null || Number.isNaN(Number(n)) ? '—' : `${new Intl.NumberFormat('vi-VN').format(Number(n))}${withUnit ? ' đ' : ''}`;

/** Số đếm theo kiểu Việt Nam: `1.234`. */
export const hrmCount = (n?: number | null): string => (n == null ? '—' : n.toLocaleString('vi-VN'));

/** `yyyy-MM-dd` hôm nay theo giờ máy. */
export const todayIso = (): string => new Date().toLocaleDateString('en-CA');
