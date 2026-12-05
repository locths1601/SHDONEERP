import { dateOnly, formatDateVi, formatNumberVi } from '../../shared';
import { MISSION_UNIT_LABELS } from '../constants';
import type {
  CreateMissionRequestPayload,
  CreateMyMissionRequestPayload,
  TaHalfDaySession,
  TaMissionKind,
  TaMissionUnit,
  TaRequestScope,
} from '../types';
import { timeOfDay } from './leave';

// ------------------------------------------------------------------ Hiển thị

/** "2 giờ 30 phút", "4 giờ", "45 phút". */
export function formatMinutes(totalMinutes: number | null | undefined): string {
  const minutes = totalMinutes ?? 0;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 ? `${hours} giờ` : '', rest > 0 || hours === 0 ? `${rest} phút` : ''].filter(Boolean).join(' ');
}

/**
 * "07/12/2026 → 11/12/2026" (nhiều ngày), "07/12/2026" (cả ngày), "07/12/2026 · 13:00–17:00" (nửa ngày / theo giờ;
 * kết thúc sang ngày kế tiếp thì thêm "(hôm sau)"). Đơn nháp chưa có khoảng: ngày + tên đơn vị.
 */
export function formatMissionRange(r: { fromDate: string; toDate: string; unit: TaMissionUnit | null; startAt: string | null; endAt: string | null }): string {
  const from = formatDateVi(r.fromDate);
  if (r.unit === 'MultiDay' || dateOnly(r.fromDate) !== dateOnly(r.toDate)) return `${from} → ${formatDateVi(r.toDate)}`;
  if (r.unit === 'HalfDay' || r.unit === 'Hour') {
    if (!r.startAt || !r.endAt) return `${from} · ${MISSION_UNIT_LABELS[r.unit]}`;
    const nextDay = dateOnly(r.endAt) > dateOnly(r.startAt) ? ' (hôm sau)' : '';
    return `${from} · ${timeOfDay(r.startAt)}–${timeOfDay(r.endAt)}${nextDay}`;
  }
  return from;
}

/** Cả ngày / nhiều ngày: số ngày công tác; nửa ngày / theo giờ: giờ-phút. */
export function formatMissionTotal(unit: TaMissionUnit | null, totalMinutes: number | null | undefined, dayCount: number | null | undefined): string {
  return unit === 'Day' || unit === 'MultiDay' ? `${formatNumberVi(dayCount ?? 0)} ngày` : formatMinutes(totalMinutes);
}

/** "2.500.000 VND"; không ghi chi phí → chuỗi rỗng. */
export function formatMissionCost(cost: number | null | undefined, currencyCode: string | null | undefined): string {
  if (cost === null || cost === undefined) return '';
  return [formatNumberVi(cost), currencyCode].filter(Boolean).join(' ');
}

/** Đơn theo giờ có giờ kết thúc không lớn hơn giờ bắt đầu được hiểu là kết thúc vào ngày kế tiếp. */
export function missionCrossesMidnight(startTime: string, endTime: string): boolean {
  return Boolean(startTime) && Boolean(endTime) && endTime < startTime;
}

// ------------------------------------------------------------------ Form lập đơn (backend vẫn kiểm lại)

export interface MissionFormValues {
  /** Chỉ dùng khi HR lập thay. */
  employeeId: string;
  missionKind: TaMissionKind;
  unit: TaMissionUnit;
  fromDate: string;
  toDate: string;
  halfDaySession: TaHalfDaySession;
  startTime: string;
  endTime: string;
  location: string;
  countryCode: string;
  purpose: string;
  estimatedCost: number | null;
  currencyCode: string;
  contactName: string;
  contactPhone: string;
}

export type MissionFormErrors = Partial<Record<keyof MissionFormValues, string>>;

export function validateMissionForm(v: MissionFormValues, ctx: { scope: TaRequestScope }): MissionFormErrors {
  const errors: MissionFormErrors = {};
  if (ctx.scope === 'hr' && !v.employeeId) errors.employeeId = 'Chọn nhân viên.';
  if (!v.fromDate) errors.fromDate = 'Chọn ngày công tác.';
  if (v.unit === 'MultiDay') {
    if (!v.toDate) errors.toDate = 'Chọn ngày kết thúc.';
    else if (v.fromDate && v.toDate <= v.fromDate) errors.toDate = 'Đơn nhiều ngày phải kết thúc sau ngày bắt đầu; đi một ngày hãy chọn "Cả ngày".';
  }
  if (v.unit === 'Hour') {
    if (!v.startTime) errors.startTime = 'Chọn giờ bắt đầu.';
    if (!v.endTime) errors.endTime = 'Chọn giờ kết thúc.';
    else if (v.startTime && v.startTime === v.endTime) errors.endTime = 'Giờ kết thúc phải khác giờ bắt đầu.';
  }

  if (v.missionKind !== 'Wfh' && !v.location.trim()) errors.location = 'Ghi địa điểm công tác.';
  else if (v.location.trim().length > 300) errors.location = 'Địa điểm tối đa 300 ký tự.';
  if (v.missionKind === 'Overseas') {
    const country = v.countryCode.trim();
    if (!country) errors.countryCode = 'Công tác nước ngoài phải ghi quốc gia.';
    else if (!/^[A-Za-z]{2,3}$/.test(country)) errors.countryCode = 'Mã quốc gia gồm 2 hoặc 3 chữ cái, vd. JP.';
  }

  if (v.estimatedCost !== null) {
    if (v.estimatedCost < 0) errors.estimatedCost = 'Chi phí dự kiến phải từ 0 trở lên.';
    else if (!v.currencyCode) errors.currencyCode = 'Đã ghi chi phí thì phải chọn loại tiền.';
  }
  if (v.purpose.trim().length > 1000) errors.purpose = 'Mục đích tối đa 1000 ký tự.';
  if (v.contactName.trim().length > 200) errors.contactName = 'Tên người liên hệ tối đa 200 ký tự.';
  if (v.contactPhone.trim().length > 50) errors.contactPhone = 'Số điện thoại tối đa 50 ký tự.';
  return errors;
}

const orNull = (value: string): string | null => value.trim() || null;

export function buildMissionPayload(
  v: MissionFormValues,
  ctx: { scope: TaRequestScope; attachmentIds: string[]; submit: boolean }
): CreateMyMissionRequestPayload | CreateMissionRequestPayload {
  const hasCost = v.estimatedCost !== null;
  const payload: CreateMyMissionRequestPayload = {
    missionKind: v.missionKind,
    unit: v.unit,
    fromDate: v.fromDate,
    // Chỉ đơn nhiều ngày mới có ngày kết thúc riêng.
    toDate: v.unit === 'MultiDay' ? v.toDate : v.fromDate,
    halfDaySession: v.unit === 'HalfDay' ? v.halfDaySession : null,
    startTime: v.unit === 'Hour' ? v.startTime : null,
    endTime: v.unit === 'Hour' ? v.endTime : null,
    location: orNull(v.location),
    countryCode: v.missionKind === 'Overseas' ? orNull(v.countryCode)?.toUpperCase() ?? null : null,
    purpose: orNull(v.purpose),
    estimatedCost: v.estimatedCost,
    currencyCode: hasCost ? orNull(v.currencyCode) : null,
    contactName: orNull(v.contactName),
    contactPhone: orNull(v.contactPhone),
    attachmentDocumentIds: ctx.attachmentIds,
    submit: ctx.submit,
  };
  // Tự phục vụ: KHÔNG gửi mã nhân viên (backend lấy từ tài khoản đăng nhập).
  return ctx.scope === 'hr' ? { ...payload, employeeId: v.employeeId } : payload;
}
