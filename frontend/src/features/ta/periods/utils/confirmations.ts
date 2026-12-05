/**
 * Logic thuần của xác nhận công (T34): tiến độ của kỳ, các ngày khiếu nại chọn được, kiểm tra hộp thoại khiếu nại / xử lý.
 * Không phụ thuộc React — kiểm thử ở `__tests__/confirmations.test.ts`.
 */
import { addDays, dateOnly, formatDateVi } from '../../shared';
import { CONFIRMATION_COMMENT_MAX_LENGTH } from '../constants';
import type { TaMyConfirmation, TaPeriodConfirmationSummary } from '../types';

/** "5/8 đã trả lời · 1 khiếu nại chưa xử lý" — tóm tắt tiến độ xác nhận của một kỳ. */
export function confirmationProgress(s: TaPeriodConfirmationSummary | undefined): string {
  if (!s || s.totalCount === 0) return '';
  const answered = s.totalCount - s.pendingCount;
  const parts = [`${answered}/${s.totalCount} đã trả lời`];
  if (s.disputedCount > 0) parts.push(`${s.disputedCount} khiếu nại chưa xử lý`);
  if (s.autoConfirmedCount > 0) parts.push(`${s.autoConfirmedCount} tự xác nhận`);
  return parts.join(' · ');
}

/** Mọi ngày "yyyy-MM-dd" của kỳ [from, to] (tối đa 62) — các ô chọn khi khiếu nại. */
export function periodDays(fromDate: string, toDate: string): string[] {
  const from = dateOnly(fromDate);
  const to = dateOnly(toDate);
  const days: string[] = [];
  for (let d = from; d && d <= to && days.length < 62; d = addDays(d, 1)) days.push(d);
  return days;
}

export interface DisputeErrors {
  dates?: string;
  comment?: string;
}

/** Khiếu nại cần ít nhất một ngày và lý do (máy chủ kiểm lại — TA_CONFIRMATION_DATES_REQUIRED / _COMMENT_REQUIRED). */
export function disputeErrors(dates: readonly string[], comment: string): DisputeErrors {
  const errors: DisputeErrors = {};
  if (dates.length === 0) errors.dates = 'Chọn ít nhất một ngày công bạn không đồng ý.';
  if (!comment.trim()) errors.comment = 'Ghi rõ lý do để Phòng Nhân sự kiểm tra.';
  else if (comment.trim().length > CONFIRMATION_COMMENT_MAX_LENGTH) errors.comment = `Lý do tối đa ${CONFIRMATION_COMMENT_MAX_LENGTH} ký tự.`;
  return errors;
}

/** Ghi chú xử lý khiếu nại là bắt buộc. */
export function resolutionError(note: string): string | undefined {
  if (!note.trim()) return 'Ghi cách đã xử lý để nhân viên biết.';
  if (note.trim().length > CONFIRMATION_COMMENT_MAX_LENGTH) return `Ghi chú tối đa ${CONFIRMATION_COMMENT_MAX_LENGTH} ký tự.`;
  return undefined;
}

/** "05/04, 09/04" — danh sách ngày khiếu nại ngắn gọn. */
export function formatDisputedDates(dates: readonly string[]): string {
  return dates.map((d) => formatDateVi(d).slice(0, 5)).join(', ');
}

/** Dòng cần nhân viên trả lời trước (đang chờ, còn hạn), rồi kỳ mới nhất trước. */
export function sortMyConfirmations(items: readonly TaMyConfirmation[]): TaMyConfirmation[] {
  return [...items].sort((a, b) => Number(b.canRespond) - Number(a.canRespond) || b.fromDate.localeCompare(a.fromDate));
}

/** Câu nhắc hạn cho nhân viên. */
export function dueHint(c: Pick<TaMyConfirmation, 'canRespond' | 'confirmationDueDate' | 'status'>): string {
  const due = formatDateVi(c.confirmationDueDate);
  if (c.canRespond) return due ? `Hạn trả lời: hết ngày ${due}. Quá hạn, bảng công được tự xác nhận.` : 'Hãy xác nhận hoặc khiếu nại bảng công của kỳ.';
  if (c.status === 'Pending') return 'Kỳ không còn nhận trả lời.';
  return '';
}
