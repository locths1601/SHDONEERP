import type { TaOverrideWriteResult } from '../types';

/** Thông báo sau khi ghi đổi ca: `success` khi mọi lô đã lưu, `warning` khi còn ngày chưa lưu. */
export interface TaOverrideWriteNotice {
  tone: 'success' | 'warning';
  message: string;
  /** Phần chưa lưu và cách làm tiếp (chỉ có khi `tone` = 'warning'). */
  description?: string;
}

/** Còn ngày chưa lưu (có lô bị người khác tranh chấp) → form phải ở lại để người dùng lưu lại. */
export const hasUnsavedOverrideDays = (result: TaOverrideWriteResult | null | undefined): boolean => (result?.failed ?? 0) > 0;

/**
 * Máy chủ ghi đổi ca theo từng lô (T37). Mọi lô lưu được: thông báo như trước. Có lô không lưu được: nêu phần đã lưu
 * và còn bao nhiêu ngày / nhân viên chưa lưu — lưu lại cùng nội dung là an toàn vì ngày đã lưu chỉ bị ghi đè.
 */
export function describeOverrideWrite(kind: 'bulk' | 'import' | 'edit', result: TaOverrideWriteResult | null | undefined): TaOverrideWriteNotice {
  const created = result?.created ?? 0;
  const updated = result?.updated ?? 0;
  const message =
    kind === 'bulk'
      ? `Đã đổi ca: ${created} ngày tạo mới, ${updated} ngày cập nhật.`
      : kind === 'edit'
        ? `Đã lưu đổi ca: ${created} ngày thêm mới, ${updated} ngày ghi đè.`
        : `Đã nhập đổi ca: ${created} ngày thêm mới, ${updated} ngày ghi đè.`;
  if (!hasUnsavedOverrideDays(result)) return { tone: 'success', message };

  const employees = (result?.chunks ?? []).filter((chunk) => !chunk.saved).reduce((sum, chunk) => sum + chunk.employeeIds.length, 0);
  return {
    tone: 'warning',
    message,
    description: `Còn ${result?.failed} ngày của ${employees} nhân viên chưa lưu được vì vừa có người khác đổi ca. Bấm Lưu lần nữa để ghi nốt.`,
  };
}
