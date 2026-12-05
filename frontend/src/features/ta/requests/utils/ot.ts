import { dateOnly, formatDateVi, formatNumberVi } from '../../shared';
import { OT_MAX_HOURS } from '../constants';
import type { CreateMyOtRequestPayload, CreateOtRequestPayload, TaOtCompensation, TaOtMode, TaRequestScope } from '../types';
import { timeOfDay } from './leave';
import { formatMinutes } from './mission';

// ------------------------------------------------------------------ Hiển thị

/** "07/12/2026 · 17:30–20:00" (qua nửa đêm thêm "(hôm sau)"); theo số giờ: "07/12/2026 · 3 giờ 30 phút". */
export function formatOtRange(r: { workDate: string; mode: TaOtMode | string | null; startAt: string | null; endAt: string | null; requestedMinutes: number }): string {
  const day = formatDateVi(r.workDate);
  if (r.mode === 'TimeRange' && r.startAt && r.endAt) {
    const nextDay = dateOnly(r.endAt) > dateOnly(r.startAt) ? ' (hôm sau)' : '';
    return `${day} · ${timeOfDay(r.startAt)}–${timeOfDay(r.endAt)}${nextDay}`;
  }
  return `${day} · ${formatMinutes(r.requestedMinutes)}`;
}

/** "Trước 1 giờ · Giữa 0,5 giờ · Sau 2 giờ" — chỉ phần có giờ. */
export function formatOtHoursBreakdown(r: { beforeNonOtHours: number | null; centerNonOtHours: number | null; afterNonOtHours: number | null }): string {
  return [
    ['Trước', r.beforeNonOtHours],
    ['Giữa', r.centerNonOtHours],
    ['Sau', r.afterNonOtHours],
  ]
    .filter(([, hours]) => typeof hours === 'number' && hours > 0)
    .map(([label, hours]) => `${label} ${formatNumberVi(hours as number)} giờ`)
    .join(' · ');
}

/** Đăng ký bổ sung = ngày làm thêm đã qua (trước hôm nay) — như backend (TA-DEC-09). */
export function isOtLateRegistration(workDateIso: string, todayIso: string): boolean {
  return Boolean(workDateIso) && dateOnly(workDateIso) < dateOnly(todayIso);
}

// ------------------------------------------------------------------ Form lập đơn (backend vẫn kiểm lại)

export interface OtFormValues {
  /** Chỉ dùng khi HR lập thay. */
  employeeId: string;
  workDate: string;
  mode: TaOtMode;
  startTime: string;
  endTime: string;
  beforeHours: number | null;
  centerHours: number | null;
  afterHours: number | null;
  compensation: TaOtCompensation;
  reason: string;
}

export type OtFormErrors = Partial<Record<keyof OtFormValues, string>>;

const minuteOfDay = (time: string): number | null => {
  const match = /^(\d{1,2}):(\d{2})/.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

/** Số phút xin làm thêm theo nội dung form: khoảng giờ (kết thúc ≤ bắt đầu = hôm sau) hoặc tổng số giờ × 60. */
export function otFormMinutes(v: OtFormValues): number {
  if (v.mode === 'ByHour') return Math.round(((v.beforeHours ?? 0) + (v.centerHours ?? 0) + (v.afterHours ?? 0)) * 60);
  const start = minuteOfDay(v.startTime);
  const end = minuteOfDay(v.endTime);
  if (start === null || end === null || start === end) return 0;
  return end > start ? end - start : end + 1440 - start;
}

const badHours = (hours: number | null) => hours !== null && (hours < 0 || hours > OT_MAX_HOURS || Math.round(hours * 100) !== hours * 100);

export function validateOtForm(
  v: OtFormValues,
  ctx: { scope: TaRequestScope; compOffEnabled: boolean; earliestWorkDate: string | null }
): OtFormErrors {
  const errors: OtFormErrors = {};
  if (ctx.scope === 'hr' && !v.employeeId) errors.employeeId = 'Chọn nhân viên.';
  if (!v.workDate) errors.workDate = 'Chọn ngày làm thêm.';
  else if (ctx.earliestWorkDate && dateOnly(v.workDate) < dateOnly(ctx.earliestWorkDate))
    errors.workDate = `Chỉ đăng ký được làm thêm từ ngày ${formatDateVi(ctx.earliestWorkDate)} trở đi.`;

  if (v.mode === 'TimeRange') {
    if (!v.startTime) errors.startTime = 'Chọn giờ bắt đầu.';
    if (!v.endTime) errors.endTime = 'Chọn giờ kết thúc.';
    else if (v.startTime && v.startTime === v.endTime) errors.endTime = 'Giờ kết thúc phải khác giờ bắt đầu.';
  } else {
    if (badHours(v.beforeHours)) errors.beforeHours = 'Từ 0 đến 24 giờ, tối đa 2 chữ số thập phân.';
    if (badHours(v.centerHours)) errors.centerHours = 'Từ 0 đến 24 giờ, tối đa 2 chữ số thập phân.';
    if (badHours(v.afterHours)) errors.afterHours = 'Từ 0 đến 24 giờ, tối đa 2 chữ số thập phân.';
    else {
      const total = (v.beforeHours ?? 0) + (v.centerHours ?? 0) + (v.afterHours ?? 0);
      if (total <= 0) errors.afterHours = 'Nhập số giờ làm thêm trước, giữa hoặc sau giờ làm.';
      else if (total > OT_MAX_HOURS) errors.afterHours = 'Tổng số giờ làm thêm của một đơn tối đa 24 giờ.';
    }
  }

  if (v.compensation === 'CompOff' && !ctx.compOffEnabled) errors.compensation = 'Pháp nhân chưa bật nghỉ bù — chỉ chọn được trả lương.';
  if (v.reason.trim().length > 1000) errors.reason = 'Lý do tối đa 1000 ký tự.';
  return errors;
}

export function buildOtPayload(v: OtFormValues, ctx: { scope: TaRequestScope; submit: boolean }): CreateMyOtRequestPayload | CreateOtRequestPayload {
  const byHour = v.mode === 'ByHour';
  const payload: CreateMyOtRequestPayload = {
    workDate: v.workDate,
    mode: v.mode,
    // Chỉ gửi các ô của chế độ đã chọn (như CHECK của bảng).
    startTime: byHour ? null : v.startTime,
    endTime: byHour ? null : v.endTime,
    beforeNonOtHours: byHour ? v.beforeHours : null,
    centerNonOtHours: byHour ? v.centerHours : null,
    afterNonOtHours: byHour ? v.afterHours : null,
    compensation: v.compensation,
    reason: v.reason.trim() || null,
    submit: ctx.submit,
  };
  // Tự phục vụ: KHÔNG gửi mã nhân viên (backend lấy từ tài khoản đăng nhập).
  return ctx.scope === 'hr' ? { ...payload, employeeId: v.employeeId } : payload;
}

/** Tên trường của request (backend) → ô của form. */
const SERVER_FIELDS: Record<string, keyof OtFormValues> = {
  employeeid: 'employeeId',
  workdate: 'workDate',
  mode: 'mode',
  starttime: 'startTime',
  endtime: 'endTime',
  beforenonothours: 'beforeHours',
  centernonothours: 'centerHours',
  afternonothours: 'afterHours',
  compensation: 'compensation',
  reason: 'reason',
};

/** Lỗi theo ô mà backend trả về (`error.details`) → lỗi của form; trường lạ bị bỏ qua (đã có banner). */
export function otServerFieldErrors(error: unknown): OtFormErrors {
  // apiClient gắn `error.details` = mảng `{ field, message }` của phong bì lỗi.
  const details = error && typeof error === 'object' ? (error as { details?: { field?: string; message?: string }[] }).details : undefined;
  const errors: OtFormErrors = {};
  for (const d of Array.isArray(details) ? details : []) {
    const field = SERVER_FIELDS[(d.field ?? '').replace(/[^a-z]/gi, '').toLowerCase()];
    if (field && d.message && !errors[field]) errors[field] = d.message;
  }
  return errors;
}
