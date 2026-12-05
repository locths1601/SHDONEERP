import { dateOnly, formatDateVi, inclusiveDayCount } from '../../shared';
import { LATE_EARLY_MAX_DAYS, LATE_EARLY_MAX_MINUTES, LATE_EARLY_REASON_MAX_LENGTH } from '../constants';
import type { CreateLateEarlyPayload, CreateMyLateEarlyPayload, TaLateEarlyReasonType, TaRequestScope } from '../types';

// ------------------------------------------------------------------ Hiển thị

/** "Trễ 30 phút · Sớm 15 phút"; chỉ phía có phút. */
export function formatLateEarlyMinutes(r: { lateInMinutes?: number | null; earlyOutMinutes?: number | null }): string {
  const parts: string[] = [];
  if (r.lateInMinutes) parts.push(`Trễ ${r.lateInMinutes} phút`);
  if (r.earlyOutMinutes) parts.push(`Sớm ${r.earlyOutMinutes} phút`);
  return parts.join(' · ');
}

/** "07/12/2026" (một ngày) hoặc "07/12/2026 → 31/12/2026". */
export function formatLateEarlyRange(r: { fromDate: string; toDate: string }): string {
  const from = formatDateVi(r.fromDate);
  return dateOnly(r.fromDate) === dateOnly(r.toDate) ? from : `${from} → ${formatDateVi(r.toDate)}`;
}

// ------------------------------------------------------------------ Form lập đơn (backend vẫn kiểm lại)

export interface LateEarlyFormValues {
  /** Chỉ dùng khi HR lập thay. */
  employeeId: string;
  fromDate: string;
  toDate: string;
  /** Số phút được vào trễ thêm mỗi ngày; null = không xin. */
  lateInMinutes: number | null;
  /** Số phút được ra sớm thêm mỗi ngày; null = không xin. */
  earlyOutMinutes: number | null;
  reasonType: TaLateEarlyReasonType;
  reason: string;
}

export type LateEarlyFormErrors = Partial<Record<keyof LateEarlyFormValues, string>>;

const minutesError = (value: number | null): string | undefined =>
  value !== null && (!Number.isInteger(value) || value < 0 || value > LATE_EARLY_MAX_MINUTES)
    ? `Nhập số phút nguyên từ 0 đến ${LATE_EARLY_MAX_MINUTES}.`
    : undefined;

/** Cùng các luật của backend (TaLateEarlyRequest.Check): khoảng ngày, số phút mỗi phía, ít nhất một phía, lý do. */
export function validateLateEarlyForm(v: LateEarlyFormValues, ctx: { scope: TaRequestScope }): LateEarlyFormErrors {
  const errors: LateEarlyFormErrors = {};
  if (ctx.scope === 'hr' && !v.employeeId) errors.employeeId = 'Chọn nhân viên.';
  if (!v.fromDate) errors.fromDate = 'Chọn ngày bắt đầu.';
  if (!v.toDate) errors.toDate = 'Chọn ngày kết thúc.';
  else if (v.fromDate && dateOnly(v.toDate) < dateOnly(v.fromDate)) errors.toDate = 'Ngày kết thúc phải từ ngày bắt đầu trở đi.';
  else if (v.fromDate && inclusiveDayCount(v.fromDate, v.toDate) > LATE_EARLY_MAX_DAYS) errors.toDate = `Một đơn tối đa ${LATE_EARLY_MAX_DAYS} ngày.`;

  const late = minutesError(v.lateInMinutes);
  const early = minutesError(v.earlyOutMinutes);
  if (late) errors.lateInMinutes = late;
  if (early) errors.earlyOutMinutes = early;
  if (!late && !early && !(v.lateInMinutes ?? 0) && !(v.earlyOutMinutes ?? 0)) errors.lateInMinutes = 'Nhập số phút vào trễ hoặc ra sớm (ít nhất một phía).';

  const reason = v.reason.trim();
  if (v.reasonType === 'Other' && !reason) errors.reason = 'Lý do khác: ghi rõ lý do.';
  else if (reason.length > LATE_EARLY_REASON_MAX_LENGTH) errors.reason = `Lý do tối đa ${LATE_EARLY_REASON_MAX_LENGTH} ký tự.`;
  return errors;
}

export function buildLateEarlyPayload(v: LateEarlyFormValues, ctx: { scope: TaRequestScope; submit: boolean }): CreateMyLateEarlyPayload | CreateLateEarlyPayload {
  const payload: CreateMyLateEarlyPayload = {
    fromDate: v.fromDate,
    toDate: v.toDate,
    lateInMinutes: v.lateInMinutes ?? 0,
    earlyOutMinutes: v.earlyOutMinutes ?? 0,
    reasonType: v.reasonType,
    reason: v.reason.trim() || null,
    submit: ctx.submit,
  };
  // Tự phục vụ: KHÔNG gửi mã nhân viên (backend lấy từ tài khoản đăng nhập).
  return ctx.scope === 'hr' ? { employeeId: v.employeeId, ...payload } : payload;
}

/** Tên trường của request (backend) → ô của form. */
const SERVER_FIELDS: Record<string, keyof LateEarlyFormValues> = {
  employeeid: 'employeeId',
  fromdate: 'fromDate',
  todate: 'toDate',
  lateinminutes: 'lateInMinutes',
  earlyoutminutes: 'earlyOutMinutes',
  reasontype: 'reasonType',
  reason: 'reason',
};

/** Lỗi theo ô mà backend trả về (`error.details`) → lỗi của form; trường lạ bị bỏ qua (đã có banner). */
export function lateEarlyServerFieldErrors(error: unknown): LateEarlyFormErrors {
  const details = error && typeof error === 'object' ? (error as { details?: { field?: string; message?: string }[] }).details : undefined;
  const errors: LateEarlyFormErrors = {};
  for (const d of Array.isArray(details) ? details : []) {
    const field = SERVER_FIELDS[(d.field ?? '').replace(/[^a-z]/gi, '').toLowerCase()];
    if (field && d.message && !errors[field]) errors[field] = d.message;
  }
  return errors;
}
