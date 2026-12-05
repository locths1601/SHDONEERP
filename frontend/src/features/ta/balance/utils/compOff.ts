import { COMP_OFF_ADJUST_MAX_MINUTES } from '../constants';
import type { TaCompOffExpiryState, TaCompOffSourceType } from '../types';

/**
 * Phút của sổ nghỉ bù → "2 giờ 15 phút" / "45 phút" / "8 giờ"; âm giữ dấu trừ ở đầu ("−1 giờ 30 phút"). Sổ lưu PHÚT
 * (đã nhân hệ số mức OT — Q-COMP-1), người dùng đọc giờ.
 */
export function formatCompOffMinutes(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  if (value === 0) return '0 phút';
  const abs = Math.abs(Math.trunc(value));
  const hours = Math.floor(abs / 60);
  const minutes = abs % 60;
  const text = [hours ? `${hours.toLocaleString('vi-VN')} giờ` : '', minutes ? `${minutes} phút` : ''].filter(Boolean).join(' ');
  return value < 0 ? `−${text}` : text;
}

/** Như {@link formatCompOffMinutes} nhưng luôn có dấu (+ / −) — cột "Số phút" của dòng sổ. */
export const formatSignedCompOffMinutes = (value: number): string => (value > 0 ? `+${formatCompOffMinutes(value)}` : formatCompOffMinutes(value));

export const COMP_OFF_SOURCE_LABELS: Readonly<Record<TaCompOffSourceType, string>> = {
  Ot: 'OT bù',
  LeaveUse: 'Dùng nghỉ bù',
  Adjust: 'Điều chỉnh',
  Expire: 'Hết hạn',
};

export const COMP_OFF_EXPIRY_LABELS: Readonly<Record<TaCompOffExpiryState, string>> = {
  Expired: 'Quá hạn',
  ExpiringSoon: 'Sắp hết hạn',
};

/**
 * Đọc ô "Số phút" của form điều chỉnh: số nguyên có dấu ("120", "-90", "+30"), khác 0, |phút| ≤ 60.000 — khớp backend.
 * Trả `{ value }` khi hợp lệ, ngược lại `{ error }` để hiện dưới ô.
 */
export function parseAdjustMinutes(text: string): { value: number; error?: undefined } | { value?: undefined; error: string } {
  const raw = text.trim().replace(/[−–]/g, '-');
  if (!raw) return { error: 'Số phút không được để trống.' };
  if (!/^[+-]?\d+$/.test(raw)) return { error: 'Số phút phải là số nguyên, ví dụ 120 hoặc -90.' };
  const value = Number(raw);
  if (value === 0) return { error: 'Số phút điều chỉnh phải khác 0.' };
  if (Math.abs(value) > COMP_OFF_ADJUST_MAX_MINUTES)
    return { error: `Mỗi lần điều chỉnh tối đa ${COMP_OFF_ADJUST_MAX_MINUTES.toLocaleString('vi-VN')} phút.` };
  return { value };
}
