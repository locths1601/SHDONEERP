/**
 * Mốc giờ của ca được lưu bằng "phút kể từ 00:00 của ngày công" (0 … 2880).
 * > 1440 nghĩa là sang ngày hôm sau, hiển thị dạng "HH:mm (+1)" (giống TaShift.Format ở backend).
 */

export const MINUTES_PER_DAY = 1440;
export const MAX_OFFSET_MINUTES = 2 * MINUTES_PER_DAY;

const pad2 = (n: number) => String(n).padStart(2, '0');

/** 510 → "08:30"; 1830 → "06:30 (+1)"; 2880 → "00:00 (+2)". */
export function formatOffset(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return '';
  const total = Math.max(0, Math.trunc(minutes));
  const dayOffset = Math.floor(total / MINUTES_PER_DAY);
  const m = total % MINUTES_PER_DAY;
  const text = `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
  return dayOffset > 0 ? `${text} (+${dayOffset})` : text;
}

/** "08:00 – 17:00" / "22:00 – 06:00 (+1)"; trống khi thiếu một đầu. */
export function formatOffsetRange(start: number | null | undefined, end: number | null | undefined): string {
  if (start === null || start === undefined || end === null || end === undefined) return '';
  return `${formatOffset(start)} – ${formatOffset(end)}`;
}

/** Tách mốc thành giờ trong ngày + cờ "hôm sau" cho ô nhập giờ. */
export function splitOffset(minutes: number): { time: string; nextDay: boolean } {
  const total = Math.max(0, Math.trunc(minutes));
  // 2880 (24:00 hôm sau) không biểu diễn được bằng ô giờ — coi như 00:00 (+2) không hợp lệ; ca thực tế không chạm mốc này.
  const nextDay = total >= MINUTES_PER_DAY;
  const m = total % MINUTES_PER_DAY;
  return { time: `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`, nextDay };
}

/** "HH:mm" → số phút trong ngày; null khi sai định dạng. */
export function parseTimeOfDay(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h > 23 || m > 59) return null;
  return h * 60 + m;
}

/** Ghép giờ + cờ "hôm sau" thành offset; null khi giờ không hợp lệ. */
export function joinOffset(time: string | null | undefined, nextDay: boolean): number | null {
  const m = parseTimeOfDay(time);
  if (m === null) return null;
  return m + (nextDay ? MINUTES_PER_DAY : 0);
}

/** Số phút trong ngày (0 … 1439) → "HH:mm" (dùng cho khung giờ đêm của pháp nhân). */
export function minutesToTime(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return '';
  const m = ((Math.trunc(minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
}

/** 480 → "8 giờ"; 450 → "7 giờ 30 phút"; 45 → "45 phút". */
export function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes) || minutes <= 0) return '0 phút';
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m} phút`;
  return m === 0 ? `${h} giờ` : `${h} giờ ${m} phút`;
}
