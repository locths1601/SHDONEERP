import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Đọc mốc thời gian UTC từ API. Backend (.NET/SQL Server) trả DateTime UTC **không kèm hậu tố `Z`**
 * (vd. `2026-11-15T07:39:41.3928001`) — `new Date()` sẽ hiểu nhầm là giờ địa phương (lệch 7 tiếng ở VN).
 * Hàm này gắn `Z` khi chuỗi chưa có múi giờ và trả `null` nếu không hợp lệ (tránh RangeError của date-fns).
 */
export function parseUtcDate(value?: string | null): Date | null {
  if (!value) return null;
  const raw = value.trim();
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(raw);
  const d = new Date(hasZone || !raw.includes('T') ? raw : `${raw}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Định dạng mốc UTC từ API sang giờ địa phương `dd/MM/yyyy HH:mm:ss`; '—' nếu rỗng/không hợp lệ. */
export function formatUtcDateTime(value?: string | null): string {
  const d = parseUtcDate(value);
  return d ? d.toLocaleString('vi-VN') : '—';
}

/**
 * Định dạng MỐC THỜI GIAN UTC từ API (các trường *AtUtc / *Utc) theo giờ địa phương: `dd/MM/yyyy HH:mm`.
 * Dùng thay formatDate cho mốc UTC — formatDate hiểu chuỗi không có `Z` là giờ địa phương (lệch 7 tiếng, có thể lệch ngày).
 */
export function formatUtcDate(value?: string | null): string {
  const d = parseUtcDate(value);
  return d
    ? d.toLocaleDateString('vi-VN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    : '—';
}

/** Ngày `dd/MM/yyyy` (giờ địa phương) của một mốc UTC từ API — dùng thay formatDateOnly cho các trường *Utc. */
export function formatUtcDateOnly(value?: string | null): string {
  const d = parseUtcDate(value);
  return d ? d.toLocaleDateString('vi-VN', { year: 'numeric', month: '2-digit', day: '2-digit' }) : '—';
}

export function formatDate(dateString?: string | null): string {
  if (!dateString) return '—';
  try {
    const d = new Date(dateString);
    return d.toLocaleDateString('vi-VN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return dateString;
  }
}

export function formatDateOnly(dateString?: string | null): string {
  if (!dateString) return '—';
  const raw = dateString.trim();
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }
  try {
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return raw;
    return d.toLocaleDateString('vi-VN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    return raw;
  }
}
