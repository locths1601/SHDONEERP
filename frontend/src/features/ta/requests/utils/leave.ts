import { dateOnly, formatDateVi, formatNumberVi } from '../../shared';
import { HALF_DAY_SESSION_LABELS, LEAVE_UNIT_LABELS } from '../constants';
import type {
  CreateLeaveRequestPayload,
  CreateMyLeaveRequestPayload,
  TaHalfDaySession,
  TaLeaveTypeOption,
  TaLeaveUnit,
  TaRequestScope,
  TaRequestStatus,
} from '../types';

// ------------------------------------------------------------------ Hiển thị

/** "07/12/2026", "07/12/2026 → 11/12/2026", "07/12/2026 · Buổi chiều", "07/12/2026 · Theo giờ". */
export function formatLeaveRange(r: { fromDate: string; toDate: string; unit: TaLeaveUnit | null; halfDaySession: TaHalfDaySession | null }): string {
  const from = formatDateVi(r.fromDate);
  if (r.unit === 'HalfDay') return `${from} · ${r.halfDaySession ? HALF_DAY_SESSION_LABELS[r.halfDaySession] : LEAVE_UNIT_LABELS.HalfDay}`;
  if (r.unit === 'Hour') return `${from} · ${LEAVE_UNIT_LABELS.Hour}`;
  return dateOnly(r.fromDate) === dateOnly(r.toDate) ? from : `${from} → ${formatDateVi(r.toDate)}`;
}

/** Nghỉ theo giờ hiện giờ-phút ("2 giờ 30 phút"); còn lại hiện số ngày ("0,5 ngày"). */
export function formatLeaveTotal(totalDays: number | null | undefined, totalMinutes: number | null | undefined, unit: TaLeaveUnit | null): string {
  if (unit === 'Hour') {
    const minutes = totalMinutes ?? 0;
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return [hours > 0 ? `${hours} giờ` : '', rest > 0 || hours === 0 ? `${rest} phút` : ''].filter(Boolean).join(' ');
  }
  return `${formatNumberVi(totalDays ?? 0)} ngày`;
}

/** "2026-12-07T08:00:00" → "08:00" (giờ địa phương của pháp nhân, không đổi múi giờ). */
export function timeOfDay(localDateTime: string | null | undefined): string {
  return /T(\d{2}:\d{2})/.exec(localDateTime ?? '')?.[1] ?? '';
}

// ------------------------------------------------------------------ Quy tắc phía giao diện (backend vẫn kiểm lại)

/**
 * Nhân viên tự hủy được đơn nháp / đang chờ; đơn đã duyệt thì chỉ khi CHƯA tới ngày đầu của đơn (Q-LEAVE-1).
 * `todayIso` = "yyyy-MM-dd" của hôm nay.
 */
export function canEmployeeCancel(r: { status: TaRequestStatus; fromDate: string }, todayIso: string): boolean {
  if (r.status === 'Draft' || r.status === 'Submitted') return true;
  return r.status === 'Approved' && todayIso < dateOnly(r.fromDate);
}

const ALL_UNITS: TaLeaveUnit[] = ['Day', 'HalfDay', 'Hour'];

export function allowedLeaveUnits(leaveType: TaLeaveTypeOption | undefined): TaLeaveUnit[] {
  if (!leaveType) return ALL_UNITS;
  return ALL_UNITS.filter((u) => (u === 'Day' ? leaveType.allowDay : u === 'HalfDay' ? leaveType.allowHalfDay : leaveType.allowHour));
}

// ------------------------------------------------------------------ Form lập đơn

export interface LeaveFormValues {
  /** Chỉ dùng khi HR lập thay. */
  employeeId: string;
  leaveTypeId: string;
  unit: TaLeaveUnit;
  fromDate: string;
  toDate: string;
  halfDaySession: TaHalfDaySession;
  startTime: string;
  endTime: string;
  reason: string;
}

export type LeaveFormErrors = Partial<Record<keyof LeaveFormValues | 'attachments', string>>;

export function validateLeaveForm(
  v: LeaveFormValues,
  leaveType: TaLeaveTypeOption | undefined,
  ctx: { scope: TaRequestScope; attachmentCount: number; submit: boolean }
): LeaveFormErrors {
  const errors: LeaveFormErrors = {};
  if (ctx.scope === 'hr' && !v.employeeId) errors.employeeId = 'Chọn nhân viên.';
  if (!v.leaveTypeId) errors.leaveTypeId = 'Chọn loại nghỉ.';
  if (!v.fromDate) errors.fromDate = 'Chọn ngày nghỉ.';
  if (v.unit === 'Day') {
    if (!v.toDate) errors.toDate = 'Chọn ngày kết thúc.';
    else if (v.fromDate && v.toDate < v.fromDate) errors.toDate = 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.';
  }
  if (v.unit === 'Hour') {
    if (!v.startTime) errors.startTime = 'Chọn giờ bắt đầu.';
    if (!v.endTime) errors.endTime = 'Chọn giờ kết thúc.';
    else if (v.startTime && v.startTime === v.endTime) errors.endTime = 'Giờ kết thúc phải khác giờ bắt đầu.';
  }
  if (v.reason.trim().length > 1000) errors.reason = 'Lý do tối đa 1000 ký tự.';
  if (ctx.submit && leaveType?.requiresAttachment && ctx.attachmentCount === 0) {
    errors.attachments = `Loại nghỉ ${leaveType.name} bắt buộc có tệp đính kèm.`;
  }
  return errors;
}

export function buildLeavePayload(
  v: LeaveFormValues,
  ctx: { scope: TaRequestScope; attachmentIds: string[]; submit: boolean; approveNow?: boolean }
): CreateMyLeaveRequestPayload | CreateLeaveRequestPayload {
  const payload: CreateMyLeaveRequestPayload = {
    leaveTypeId: v.leaveTypeId,
    fromDate: v.fromDate,
    // Nửa ngày / theo giờ chỉ lập cho một ngày.
    toDate: v.unit === 'Day' ? v.toDate : v.fromDate,
    unit: v.unit,
    halfDaySession: v.unit === 'HalfDay' ? v.halfDaySession : null,
    startTime: v.unit === 'Hour' ? v.startTime : null,
    endTime: v.unit === 'Hour' ? v.endTime : null,
    reason: v.reason.trim() || null,
    attachmentDocumentIds: ctx.attachmentIds,
    submit: ctx.submit,
  };
  // Tự phục vụ: KHÔNG gửi mã nhân viên (backend lấy từ tài khoản đăng nhập).
  if (ctx.scope !== 'hr') return payload;
  // Duyệt luôn chỉ đi kèm gửi duyệt (§9); không yêu cầu thì nội dung gửi đi giữ nguyên như trước.
  return ctx.approveNow && ctx.submit ? { ...payload, employeeId: v.employeeId, approveNow: true } : { ...payload, employeeId: v.employeeId };
}
