import { DAY_TYPE_LABELS, dateOnly, formatDateVi, formatNumberVi, formatOffsetRange, formatWeekdayDateVi, inclusiveDayCount, toIsoDate } from '../../shared';
import { OVERRIDE_SOURCE_LABELS, RESOLVED_SOURCE_LABELS } from '../constants';
import type { TaOverrideSource, TaResolvedScheduleDay } from '../types';

// ------------------------------------------------------------------ Trạng thái hiệu lực của gán lịch

export type TaAssignmentStatus = 'Active' | 'Upcoming' | 'Ended';

export const ASSIGNMENT_STATUS_LABELS: Record<TaAssignmentStatus, string> = {
  Active: 'Đang hiệu lực',
  Upcoming: 'Sắp hiệu lực',
  Ended: 'Đã kết thúc',
};

/**
 * Trạng thái hiệu lực của một gán lịch so với ngày `today` ("yyyy-MM-dd"):
 * chưa tới ngày bắt đầu → sắp hiệu lực; đã qua ngày kết thúc → đã kết thúc; còn lại → đang hiệu lực
 * (hai đầu khoảng đều tính là còn hiệu lực; không có ngày kết thúc = không thời hạn).
 */
export function getAssignmentStatus(
  effectiveFrom: string | null | undefined,
  effectiveTo: string | null | undefined,
  today: string = toIsoDate(new Date())
): TaAssignmentStatus {
  const from = dateOnly(effectiveFrom);
  const to = dateOnly(effectiveTo);
  if (from && from > today) return 'Upcoming';
  if (to && to < today) return 'Ended';
  return 'Active';
}

/** Diễn giải ngắn cho tooltip của nhãn trạng thái hiệu lực. */
export function describeAssignmentStatus(
  effectiveFrom: string | null | undefined,
  effectiveTo: string | null | undefined,
  today: string = toIsoDate(new Date())
): string {
  const status = getAssignmentStatus(effectiveFrom, effectiveTo, today);
  const from = dateOnly(effectiveFrom);
  const to = dateOnly(effectiveTo);
  if (status === 'Upcoming') return `Bắt đầu sau ${inclusiveDayCount(today, from) - 1} ngày (từ ${formatDateVi(from)})`;
  if (status === 'Ended') return `Đã kết thúc từ ${formatDateVi(to)}`;
  if (!to) return 'Đang hiệu lực, không thời hạn';
  const left = inclusiveDayCount(today, to) - 1;
  return left === 0 ? `Hết hiệu lực sau hôm nay (${formatDateVi(to)})` : `Còn ${left} ngày (đến ${formatDateVi(to)})`;
}

// ------------------------------------------------------------------ Lịch đã resolve

/** Loại ngày hiển thị trên lịch: ngày thường / nghỉ tuần / lễ / làm bù / chưa gán lịch. */
export type TaResolvedDayKind = 'Workday' | 'Weekend' | 'Holiday' | 'Compensatory' | 'None';

export const RESOLVED_DAY_KIND_LABELS: Record<TaResolvedDayKind, string> = {
  Workday: DAY_TYPE_LABELS.Workday,
  Weekend: DAY_TYPE_LABELS.Weekend,
  Holiday: DAY_TYPE_LABELS.Holiday,
  Compensatory: 'Ngày làm bù',
  None: 'Chưa gán lịch',
};

export function resolvedDayKind(day: TaResolvedScheduleDay): TaResolvedDayKind {
  if (day.source === 'None') return 'None';
  if (day.dayType === 'Holiday') return 'Holiday';
  if (day.isCompensatoryWorkingDay) return 'Compensatory';
  if (day.dayType === 'Weekend') return 'Weekend';
  return 'Workday';
}

/** Tên đối tượng của tầng gán lịch đã quyết định lịch ngày (đơn vị / chi nhánh / pháp nhân…). */
export function resolvedSourceScopeName(day: TaResolvedScheduleDay): string | null {
  switch (day.source) {
    case 'OrgUnit':
      return day.orgUnitName ?? null;
    case 'Branch':
      return day.branchName ?? null;
    case 'LegalEntity':
      return day.legalEntityName ?? null;
    case 'Global':
      return 'Toàn tập đoàn';
    default:
      return null;
  }
}

export const overrideSourceLabel = (source: string | null | undefined): string =>
  source ? OVERRIDE_SOURCE_LABELS[source as TaOverrideSource] ?? source : '';

/** Tóm tắt ca của một ngày bằng chữ: "Ca HC (Hành chính) 08:00 – 17:00, 1 công" / "Nghỉ" / "Chưa gán lịch". */
export function describeResolvedShift(day: TaResolvedScheduleDay): string {
  if (day.source === 'None') return 'Chưa gán lịch';
  if (!day.shiftCode) return day.dailyPatternCode ? `Nghỉ (mẫu ngày ${day.dailyPatternCode})` : 'Nghỉ';
  const range = formatOffsetRange(day.startOffsetMinutes, day.endOffsetMinutes);
  const card = day.shiftCardCount != null ? `${formatNumberVi(day.shiftCardCount)} công` : '';
  return [`Ca ${day.shiftCode}${day.shiftName ? ` (${day.shiftName})` : ''}${range ? ` ${range}` : ''}`, card].filter(Boolean).join(', ');
}

/** "Gán theo đơn vị (Phòng Kế toán) · mẫu tuần W_T2T6" / "Đổi ca theo ngày · lý do: …". */
export function describeResolvedSource(day: TaResolvedScheduleDay): string {
  const meta = RESOLVED_SOURCE_LABELS[day.source] ?? RESOLVED_SOURCE_LABELS.None;
  const scopeName = resolvedSourceScopeName(day);
  return [
    scopeName && day.source !== 'Global' ? `${meta.long} (${scopeName})` : meta.long,
    day.source !== 'DailyOverride' && day.weeklyPatternCode ? `mẫu tuần ${day.weeklyPatternCode}` : null,
    day.source === 'DailyOverride' && day.overrideSource ? overrideSourceLabel(day.overrideSource).toLowerCase() : null,
    day.source === 'DailyOverride' && day.overrideReason ? `lý do: ${day.overrideReason}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Nhãn đọc được của một ô ngày trên lịch (trình đọc màn hình / tooltip): ngày, loại ngày, ca, nguồn lịch. */
export function describeResolvedDay(day: TaResolvedScheduleDay, today?: string): string {
  const kind = resolvedDayKind(day);
  const iso = dateOnly(day.workDate);
  return [
    `${formatWeekdayDateVi(day.workDate, day.isoDayOfWeek)}${today && iso === today ? ' (hôm nay)' : ''}`,
    kind === 'Holiday' ? `Ngày lễ${day.holidayName ? `: ${day.holidayName}` : ''}` : kind !== 'Workday' && kind !== 'None' ? RESOLVED_DAY_KIND_LABELS[kind] : null,
    describeResolvedShift(day),
    day.source !== 'None' ? `Nguồn: ${describeResolvedSource(day)}` : null,
    !day.hasEmployment ? 'Không có quá trình công tác hiệu lực' : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export interface TaResolvedSummary {
  work: number;
  off: number;
  holiday: number;
  unassigned: number;
  override: number;
  /** Số ngày lễ có ca được tính công lễ (xem `holidayShiftCards`). */
  holidayWork: number;
  /** Công lễ: tổng công của các ngày lễ có ca. */
  holidayCards: number;
  /** Tổng công chuẩn = công ngày thường + công lễ. */
  cards: number;
}

/**
 * Công lễ (PO chốt 2026-12-05): ngày lễ mà ca xếp cho ngày đó CÓ định nghĩa giờ công / ngày công thì vẫn tính công.
 * Trả số công của ngày lễ đó; null khi không phải ngày lễ, ngày lễ rơi vào ngày nghỉ (không có ca),
 * hoặc ca không định nghĩa cả giờ công lẫn ngày công.
 */
export function holidayShiftCards(
  d: Pick<TaResolvedScheduleDay, 'dayType' | 'shiftCode' | 'shiftCardCount' | 'startOffsetMinutes' | 'endOffsetMinutes'>
): number | null {
  if (d.dayType !== 'Holiday' || !d.shiftCode) return null;
  const cards = Number(d.shiftCardCount ?? 0);
  const hasHours = d.startOffsetMinutes != null && d.endOffsetMinutes != null && d.endOffsetMinutes > d.startOffsetMinutes;
  return cards > 0 || hasHours ? cards : null;
}

export function summarizeResolvedDays(days: TaResolvedScheduleDay[]): TaResolvedSummary {
  const s: TaResolvedSummary = { work: 0, off: 0, holiday: 0, unassigned: 0, override: 0, holidayWork: 0, holidayCards: 0, cards: 0 };
  days.forEach((d) => {
    if (d.source === 'None') s.unassigned++;
    else if (d.dayType === 'Holiday') s.holiday++;
    else if (d.shiftCode) s.work++;
    else s.off++;
    if (d.source === 'DailyOverride') s.override++;
    if (d.source === 'None' || !d.shiftCode) return;
    const holidayCards = holidayShiftCards(d);
    if (holidayCards != null) {
      s.holidayWork++;
      s.holidayCards += holidayCards;
      s.cards += holidayCards;
    } else if (d.dayType !== 'Holiday') {
      s.cards += Number(d.shiftCardCount ?? 0);
    }
  });
  s.cards = Math.round(s.cards * 100) / 100;
  s.holidayCards = Math.round(s.holidayCards * 100) / 100;
  return s;
}
