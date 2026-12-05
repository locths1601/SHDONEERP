/**
 * Ngày làm việc trao đổi với backend dạng "yyyy-MM-dd" (DateTime không múi giờ).
 * Không dùng Date.toISOString() để tránh lệch ngày theo múi giờ trình duyệt.
 */
import { ISO_WEEKDAYS } from '../constants';

const pad2 = (n: number) => String(n).padStart(2, '0');

export function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** "2026-12-04T00:00:00" | "2026-12-04" → "2026-12-04"; trống → ''. */
export function dateOnly(value: string | null | undefined): string {
  return value ? value.slice(0, 10) : '';
}

/** "yyyy-MM-dd" → Date (giờ địa phương 00:00); null khi sai định dạng. */
export function parseIsoDate(value: string | null | undefined): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '');
  if (!match) return null;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "2026-12-04..." → "04/12/2026". */
export function formatDateVi(value: string | null | undefined): string {
  const d = parseIsoDate(value);
  return d ? `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}` : '';
}

export function addDays(iso: string, days: number): string {
  const d = parseIsoDate(iso);
  if (!d) return iso;
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
}

/** Số ngày trong khoảng [from, to] tính cả hai đầu; 0 khi không hợp lệ. */
export function inclusiveDayCount(from: string, to: string): number {
  const a = parseIsoDate(from);
  const b = parseIsoDate(to);
  if (!a || !b) return 0;
  const diff = Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000);
  return diff < 0 ? 0 : diff + 1;
}

/** "2026-12" → { from: "2026-12-01", to: "2026-12-31" }. */
export function monthRange(month: string): { from: string; to: string } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  if (m < 1 || m > 12) return null;
  const last = new Date(y, m, 0).getDate();
  return { from: `${match[1]}-${match[2]}-01`, to: `${match[1]}-${match[2]}-${pad2(last)}` };
}

export function currentMonth(today = new Date()): string {
  return `${today.getFullYear()}-${pad2(today.getMonth() + 1)}`;
}

export function shiftMonth(month: string, delta: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return month;
  const d = new Date(Number(match[1]), Number(match[2]) - 1 + delta, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

/** Thứ ISO của một ngày (1 = Thứ 2 … 7 = Chủ nhật). */
export function isoDayOfWeek(iso: string): number {
  const d = parseIsoDate(iso);
  if (!d) return 1;
  const js = d.getDay();
  return js === 0 ? 7 : js;
}

/** "Thứ 5, 24/12/2026". */
export function formatWeekdayDateVi(workDate: string, isoDayOfWeek?: number): string {
  const weekday = isoDayOfWeek ? ISO_WEEKDAYS[isoDayOfWeek - 1]?.long : undefined;
  return [weekday, formatDateVi(workDate)].filter(Boolean).join(', ');
}

// ------------------------------------------------------------------ Tháng

/** "2026-12" → "Tháng 12/2026"; sai định dạng → trả nguyên chuỗi. */
export function formatMonthVi(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  return match ? `Tháng ${Number(match[2])}/${match[1]}` : month;
}

/** Danh sách tháng quanh tháng đang chọn (mặc định 12 tháng trước → 12 tháng sau) cho ô chọn tháng tiếng Việt. */
export function buildMonthOptions(month: string, before = 12, after = 12): { value: string; label: string }[] {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return [];
  const y = Number(match[1]);
  const m = Number(match[2]) - 1;
  const options: { value: string; label: string }[] = [];
  for (let delta = -before; delta <= after; delta++) {
    const d = new Date(y, m + delta, 1);
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    options.push({ value, label: formatMonthVi(value) });
  }
  return options;
}
