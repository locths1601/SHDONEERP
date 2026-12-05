import { dateOnly } from '../../shared';
import { EXPLANATION_MISSING_TYPES, EXPLANATION_REASON_MAX_LENGTH } from '../constants';
import type { CreateExplanationPayload, CreateMyExplanationPayload, TaExplanationMissingType, TaRequestScope } from '../types';
import { timeOfDay } from './leave';

/** Phía bị thiếu có giờ vào / giờ ra cần đề xuất. */
export const hasIn = (type: TaExplanationMissingType | string) => type === 'In' || type === 'Both';
export const hasOut = (type: TaExplanationMissingType | string) => type === 'Out' || type === 'Both';

const asMissingType = (value: string | null | undefined): TaExplanationMissingType | undefined =>
  EXPLANATION_MISSING_TYPES.find((t) => t === value);

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// ------------------------------------------------------------------ Hiển thị

/** "Vào 08:00 · Ra 17:30"; chỉ phía bị thiếu; giờ ra thuộc ngày sau ngày giải trình thêm "(hôm sau)". */
export function formatExplanationTimes(r: { workDate: string; missingType: TaExplanationMissingType | string; proposedIn: string | null; proposedOut: string | null }): string {
  const parts: string[] = [];
  if (hasIn(r.missingType) && r.proposedIn) parts.push(`Vào ${timeOfDay(r.proposedIn)}`);
  if (hasOut(r.missingType) && r.proposedOut) {
    const nextDay = dateOnly(r.proposedOut) > dateOnly(r.workDate) ? ' (hôm sau)' : '';
    parts.push(`Ra ${timeOfDay(r.proposedOut)}${nextDay}`);
  }
  return parts.join(' · ');
}

// ------------------------------------------------------------------ Form lập đơn (backend vẫn kiểm lại)

export interface ExplanationFormValues {
  /** Chỉ dùng khi HR lập thay. */
  employeeId: string;
  workDate: string;
  missingType: TaExplanationMissingType;
  inTime: string;
  outTime: string;
  outNextDay: boolean;
  reason: string;
}

export type ExplanationFormErrors = Partial<Record<keyof ExplanationFormValues, string>>;

const minuteOfDay = (time: string): number | null => {
  const match = /^(\d{1,2}):(\d{2})/.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

/** `today` = "yyyy-MM-dd" của hôm nay — không giải trình cho ngày chưa tới (như backend). */
export function validateExplanationForm(v: ExplanationFormValues, ctx: { scope: TaRequestScope; today: string }): ExplanationFormErrors {
  const errors: ExplanationFormErrors = {};
  if (ctx.scope === 'hr' && !v.employeeId) errors.employeeId = 'Chọn nhân viên.';
  if (!v.workDate) errors.workDate = 'Chọn ngày cần giải trình.';
  else if (dateOnly(v.workDate) > dateOnly(ctx.today)) errors.workDate = 'Không giải trình cho ngày chưa tới.';

  if (hasIn(v.missingType) && !v.inTime) errors.inTime = 'Chọn giờ vào đề xuất.';
  if (hasOut(v.missingType) && !v.outTime) errors.outTime = 'Chọn giờ ra đề xuất.';
  if (v.missingType === 'Both' && v.inTime && v.outTime && !v.outNextDay) {
    const start = minuteOfDay(v.inTime);
    const end = minuteOfDay(v.outTime);
    if (start !== null && end !== null && end <= start) errors.outTime = 'Giờ ra phải sau giờ vào — ca qua đêm thì chọn giờ ra thuộc hôm sau.';
  }

  const reason = v.reason.trim();
  if (!reason) errors.reason = 'Ghi lý do giải trình.';
  else if (reason.length > EXPLANATION_REASON_MAX_LENGTH) errors.reason = `Lý do tối đa ${EXPLANATION_REASON_MAX_LENGTH} ký tự.`;
  return errors;
}

export function buildExplanationPayload(v: ExplanationFormValues, ctx: { scope: TaRequestScope; submit: boolean }): CreateMyExplanationPayload | CreateExplanationPayload {
  const out = hasOut(v.missingType);
  const payload: CreateMyExplanationPayload = {
    workDate: v.workDate,
    missingType: v.missingType,
    // Chỉ gửi giờ của phía bị thiếu (backend cũng chỉ giữ phía đó).
    proposedInTime: hasIn(v.missingType) ? v.inTime : null,
    proposedOutTime: out ? v.outTime : null,
    outNextDay: out && v.outNextDay,
    reason: v.reason.trim() || null,
    submit: ctx.submit,
  };
  // Tự phục vụ: KHÔNG gửi mã nhân viên (backend lấy từ tài khoản đăng nhập).
  return ctx.scope === 'hr' ? { employeeId: v.employeeId, ...payload } : payload;
}

/** Tên trường của request (backend) → ô của form. */
const SERVER_FIELDS: Record<string, keyof ExplanationFormValues> = {
  employeeid: 'employeeId',
  workdate: 'workDate',
  missingtype: 'missingType',
  proposedintime: 'inTime',
  proposedouttime: 'outTime',
  outnextday: 'outNextDay',
  reason: 'reason',
};

/** Lỗi theo ô mà backend trả về (`error.details`) → lỗi của form; trường lạ bị bỏ qua (đã có banner). */
export function explanationServerFieldErrors(error: unknown): ExplanationFormErrors {
  const details = error && typeof error === 'object' ? (error as { details?: { field?: string; message?: string }[] }).details : undefined;
  const errors: ExplanationFormErrors = {};
  for (const d of Array.isArray(details) ? details : []) {
    const field = SERVER_FIELDS[(d.field ?? '').replace(/[^a-z]/gi, '').toLowerCase()];
    if (field && d.message && !errors[field]) errors[field] = d.message;
  }
  return errors;
}

// ------------------------------------------------------------------ Mở đơn điền sẵn từ một ngày cần giải trình

/**
 * Trạng thái tính công của một ngày → phía bị thiếu để điền sẵn đơn; null = ngày đó không cần giải trình.
 * `NeedsExplanation` (ngày cần giải trình nhưng không rõ phía) → thiếu cả hai (TBD – mặc định; người lập đổi được).
 */
export function missingTypeForCalculationStatus(status: string | null | undefined): TaExplanationMissingType | null {
  if (status === 'MissingIn') return 'In';
  if (status === 'MissingOut') return 'Out';
  if (status === 'NeedsExplanation') return 'Both';
  return null;
}

/** Trang cá nhân: tab "Đơn từ" của "Công của tôi" mở sẵn form giải trình (tham số tiền tố `lr` của `MyRequestsPanel`). */
export function myExplanationHref(r: { workDate: string; missingType?: TaExplanationMissingType | null }): string {
  const params = new URLSearchParams({ tab: 'requests', lrExplain: dateOnly(r.workDate) });
  if (r.missingType) params.set('lrMissing', r.missingType);
  return `/me/attendance?${params.toString()}`;
}

/** HR: màn "Giải trình công" mở sẵn form lập thay cho nhân viên và ngày đó. */
export function hrExplanationHref(r: { employeeId: string; workDate: string; missingType?: TaExplanationMissingType | null }): string {
  const params = new URLSearchParams({ new: '1', newEmp: r.employeeId, newDate: dateOnly(r.workDate) });
  if (r.missingType) params.set('newMissing', r.missingType);
  return `/ta/explanations?${params.toString()}`;
}

export interface ExplanationPrefill {
  employeeId?: string;
  workDate?: string;
  missingType?: TaExplanationMissingType;
}

/** Điền sẵn của "Đơn của tôi" (`lrExplain`, `lrMissing`); null = URL không yêu cầu mở form. */
export function readMyExplanationPrefill(params: URLSearchParams): ExplanationPrefill | null {
  const workDate = params.get('lrExplain');
  if (!workDate || !ISO_DATE.test(workDate)) return null;
  return { workDate, missingType: asMissingType(params.get('lrMissing')) };
}

/** Điền sẵn của màn HR (`new=1`, `newEmp`, `newDate`, `newMissing`); null = URL không yêu cầu mở form. */
export function readHrExplanationPrefill(params: URLSearchParams): ExplanationPrefill | null {
  if (params.get('new') !== '1') return null;
  const workDate = params.get('newDate');
  return {
    employeeId: params.get('newEmp') || undefined,
    workDate: workDate && ISO_DATE.test(workDate) ? workDate : undefined,
    missingType: asMissingType(params.get('newMissing')),
  };
}
