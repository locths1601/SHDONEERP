import { dateOnly, monthRange } from '../../shared';
import type { MyTaAttendance, MyTaAttendanceDay, MyTaAttendanceLog, MyTaAttendanceQuery } from '../types';

/**
 * Logic thuần của màn "Công của tôi" (T07). Ngày và giờ log là giờ địa phương của pháp nhân, xử lý như CHUỖI — không đưa
 * qua `new Date()` (lệch theo múi giờ trình duyệt). "Hôm nay" lấy từ máy chủ (`MyTaAttendance.today`), không từ máy người dùng.
 */

const MONTH = /^(\d{4})-(\d{2})$/;

/** Tham số `month` trên URL: chỉ nhận "yyyy-MM" hợp lệ; null = tháng hiện tại (máy chủ tự chọn theo giờ pháp nhân). */
export function readMyAttendanceMonth(value: string | null | undefined): string | null {
  const match = MONTH.exec(value ?? '');
  if (!match) return null;
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? value! : null;
}

/** Tháng → khoảng ngày gửi API; không có tháng → không gửi ngày nào (máy chủ trả tháng hiện tại). */
export function myAttendanceQuery(month: string | null): MyTaAttendanceQuery {
  const range = month ? monthRange(month) : null;
  return range ? { fromDate: range.from, toDate: range.to } : {};
}

/** Một dòng của lưới: một ngày + các log của ngày đó. */
export interface MyAttendanceRow {
  /** "yyyy-MM-dd". */
  id: string;
  day: MyTaAttendanceDay;
  logs: MyTaAttendanceLog[];
  isToday: boolean;
  /** Ngày chưa tới: chỉ có lịch, chưa có log / công. */
  isFuture: boolean;
}

export function buildMyAttendanceRows(data: MyTaAttendance | undefined): MyAttendanceRow[] {
  if (!data?.employee) return [];
  const byDate = new Map<string, MyTaAttendanceLog[]>();
  for (const log of data.logs) {
    const key = dateOnly(log.logTime);
    byDate.set(key, [...(byDate.get(key) ?? []), log]);
  }
  return data.days.map((day) => {
    const id = dateOnly(day.workDate);
    return { id, day, logs: byDate.get(id) ?? [], isToday: id === data.today, isFuture: id > data.today };
  });
}

/**
 * Ngày được đặt liên kết "Giải trình" (T28b) — còn tuỳ trạng thái tính công, do `ExplainDayLink` quyết: ngày đã tính và đã qua.
 * Hôm nay không có: ngày chưa kết thúc nên "thiếu giờ ra" là bình thường cho tới khi nhân viên chấm ra (TBD – mặc định).
 */
export function canOfferExplanation(row: MyAttendanceRow): boolean {
  return row.day.isCalculated && !row.isToday && !row.isFuture;
}

export interface CheckInAvailability {
  allowed: boolean;
  /** Lý do không chấm được (hiện ở nút và tooltip); null khi chấm được hoặc chưa tải xong. */
  reason: string | null;
}

export const NO_EMPLOYEE_REASON = 'Tài khoản của bạn chưa được gắn với hồ sơ nhân sự. Hãy liên hệ Phòng Nhân sự.';
export const WEB_CHECK_IN_OFF_REASON = 'Bạn chưa được phép chấm công trên web. Hãy liên hệ Phòng Nhân sự để được bật chấm công web.';

/** Nút "Chấm công" chỉ là gợi ý giao diện; máy chủ vẫn tự kiểm lại hồ sơ của người đăng nhập. */
export function checkInAvailability(data: MyTaAttendance | undefined): CheckInAvailability {
  if (!data) return { allowed: false, reason: null };
  if (!data.employee) return { allowed: false, reason: NO_EMPLOYEE_REASON };
  if (!data.employee.hasProfile || !data.employee.webCheckInAllowed) return { allowed: false, reason: WEB_CHECK_IN_OFF_REASON };
  return { allowed: true, reason: null };
}

/** "2026-12-02T07:05:00" → "07:05"; sai định dạng → ''. */
export function logClock(value: string | null | undefined): string {
  const match = /T(\d{2}):(\d{2})/.exec(value ?? '');
  return match ? `${match[1]}:${match[2]}` : '';
}
