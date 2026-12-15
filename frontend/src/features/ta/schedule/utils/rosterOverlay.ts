import { dateOnly, formatNumberVi } from '../../shared';
import { OT_COMPENSATION_LABELS } from '../../requests';
import { describeRosterTotals, formatRosterTotals, rosterRowTotals, rosterTotalCards, rosterTotalDays } from './roster';
import type { RosterCellKind } from './roster';
import type { TaRosterDay, TaRosterRequest, TaRosterRequestType, TaRosterRow, TaRosterShiftCount, TaRosterSummaryDay } from '../types';

/**
 * Roster tổng hợp (spec 2026-12-06-ta-roster-overlay §6.4): chế độ xem của bảng phân ca và cách vẽ đơn nghỉ / công tác /
 * OT / trễ-sớm của từng ô. Hàm thuần — không gọi API, không đụng DOM.
 */

export type RosterMode = 'overview' | 'shifts' | 'leave' | 'ot' | 'hours';

export const ROSTER_MODE_OPTIONS: { value: RosterMode; label: string; shortLabel: string }[] = [
  { value: 'overview', label: 'Lịch tổng hợp', shortLabel: 'Tổng hợp' },
  { value: 'shifts', label: 'Bảng phân ca', shortLabel: 'Phân ca' },
  // §9 (07/12/2026): tab chỉ có thông tin phép; giá trị URL `mode=leave` giữ nguyên để link cũ còn chạy.
  { value: 'leave', label: 'Nghỉ phép', shortLabel: 'Nghỉ phép' },
  { value: 'ot', label: 'Lịch tăng ca', shortLabel: 'Tăng ca' },
  { value: 'hours', label: 'Giờ làm việc', shortLabel: 'Giờ làm' },
];

/** Lựa chọn gần nhất của người dùng (URL `mode=` thắng). */
export const ROSTER_MODE_STORAGE_KEY = 'shd.ta.roster.mode';

export const DEFAULT_ROSTER_MODE: RosterMode = 'overview';

export const parseRosterMode = (raw: string | null | undefined): RosterMode | null =>
  ROSTER_MODE_OPTIONS.some((o) => o.value === raw) ? (raw as RosterMode) : null;

/** URL → lựa chọn đã nhớ → "Lịch tổng hợp". Đọc bộ nhớ bị chặn (chế độ riêng tư, chính sách) coi như chưa nhớ gì. */
export function resolveRosterMode(urlValue: string | null, readStored: () => string | null): RosterMode {
  const fromUrl = parseRosterMode(urlValue);
  if (fromUrl) return fromUrl;
  let stored: string | null = null;
  try {
    stored = readStored();
  } catch {
    stored = null;
  }
  return parseRosterMode(stored) ?? DEFAULT_ROSTER_MODE;
}

// ------------------------------------------------------------------ Gom đơn theo ô (nhân viên × ngày)

export const rosterRequestKey = (employeeId: string, date: string): string => `${employeeId.toLowerCase()}|${dateOnly(date)}`;

export function groupRosterRequests(list: readonly TaRosterRequest[]): Map<string, TaRosterRequest[]> {
  const map = new Map<string, TaRosterRequest[]>();
  for (const r of list) {
    const key = rosterRequestKey(r.employeeId, r.workDate);
    const bucket = map.get(key);
    if (bucket) bucket.push(r);
    else map.set(key, [r]);
  }
  return map;
}

// ------------------------------------------------------------------ Giờ làm việc

/** "8h", "7h30", "2h05", "0h". */
export function formatHoursShort(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`;
}

/**
 * Giờ kế hoạch của một ô — đúng công thức của dòng tổng (migration 0183, R2):
 * R = giờ chuẩn, A = MIN(R, Σ phút nghỉ đã duyệt), P = Σ phút nghỉ chờ duyệt;
 * có ca ⇔ R > 0 và không phải ngày lễ; kế hoạch = có ca ? R − A : 0; có thể mất = MIN(kế hoạch, P).
 * Công tác là đi làm (không trừ), OT không cộng, trễ / sớm không trừ.
 */
export function rosterDayHours(
  day: TaRosterDay,
  requests: readonly TaRosterRequest[]
): { plannedMinutes: number; atRiskMinutes: number; isHoliday: boolean } {
  const isHoliday = day.dayType === 'Holiday';
  const required = Math.max(0, day.requiredMinutes ?? 0);
  let approved = 0;
  let pending = 0;
  for (const r of requests) {
    if (r.requestType !== 'Leave') continue;
    if (r.status === 'Approved') approved += r.minutes;
    else if (r.status === 'Submitted') pending += r.minutes;
  }
  if (isHoliday || required <= 0) return { plannedMinutes: 0, atRiskMinutes: 0, isHoliday };
  const plannedMinutes = required - Math.min(required, approved);
  return { plannedMinutes, atRiskMinutes: Math.min(plannedMinutes, pending), isHoliday };
}

// ------------------------------------------------------------------ Dấu hiệu trong ô

export interface RosterMarker {
  kind: TaRosterRequestType;
  /** Chờ duyệt → nét đứt; đã duyệt → nét liền. */
  pending: boolean;
  /** Chữ ngắn trên ô (kiểu tuần). */
  label: string;
  /** Toàn văn cho tooltip / nhãn đọc được. */
  title: string;
}

export const ROSTER_MARKER_ORDER: readonly TaRosterRequestType[] = ['Leave', 'Mission', 'Ot', 'LateEarly'];
export const ROSTER_MAX_MARKERS = 3;

/** Loại đơn hiện trong từng chế độ ('shifts' và 'hours' không vẽ dấu hiệu; 'leave' chỉ đơn nghỉ — §9). */
const MODE_KINDS: Record<RosterMode, readonly TaRosterRequestType[]> = {
  overview: ROSTER_MARKER_ORDER,
  shifts: [],
  leave: ['Leave'],
  ot: ['Ot'],
  hours: [],
};

export const ROSTER_STATUS_LABELS: Record<TaRosterRequest['status'], string> = { Submitted: 'Chờ duyệt', Approved: 'Đã duyệt' };
/**
 * Nhãn hình thức bù OT: dùng ĐÚNG hằng chung của phân hệ đơn từ (`OT_COMPENSATION_LABELS`) để roster, ngăn chi tiết đơn
 * và form đơn không bao giờ lệch chữ. Mã lạ (máy chủ thêm giá trị mới) hiện nguyên văn.
 */
export const rosterOtCompensationLabel = (compensation: string | null | undefined): string | null =>
  compensation ? (OT_COMPENSATION_LABELS as Record<string, string>)[compensation] ?? compensation : null;
const SESSION_TEXT: Record<string, string> = { AM: 'buổi sáng', PM: 'buổi chiều' };

/** "HH:mm" của một DateTime ISO (giờ địa phương như máy chủ trả, không đổi múi giờ). */
const clock = (iso: string | null): string | null => (iso && iso.length >= 16 ? iso.slice(11, 16) : null);

/** "18:00" → "18"; "18:30" → "18:30" (giờ chẵn bỏ phút để ô hẹp đọc được). */
const compactClock = (hhmm: string): string => (hhmm.endsWith(':00') ? hhmm.slice(0, 2) : hhmm);

/** "18:00–20:00" khi có giờ; ngược lại null. */
export function rosterRequestClockRange(r: Pick<TaRosterRequest, 'startAt' | 'endAt'>): string | null {
  const from = clock(r.startAt);
  const to = clock(r.endAt);
  return from && to ? `${from}–${to}` : null;
}

/** Khung giờ hoặc số giờ của một đơn OT — dòng chính của ô ở chế độ Lịch tăng ca. */
export const rosterOtAmount = (r: TaRosterRequest): string => rosterRequestClockRange(r) ?? formatHoursShort(r.minutes);

/**
 * Nhãn gọn của MỘT đơn OT trên ô chế độ Lịch tăng ca: chỉ khung giờ gọn ("18–20", ô tuần) hoặc số giờ ("2h", ô hẹp / đơn
 * theo giờ). Hình thức bù hiện bằng màu dấu hiệu (`rosterOtIsCompOff`), trạng thái bằng nét viền; toàn văn ở tooltip.
 */
export function rosterOtChipLabel(r: TaRosterRequest, wide: boolean): string {
  const from = clock(r.startAt);
  const to = clock(r.endAt);
  return wide && from && to ? `${compactClock(from)}–${compactClock(to)}` : formatHoursShort(r.minutes);
}

/** OT nghỉ bù → dấu hiệu tông riêng (OT trả lương giữ tông OT). */
export const rosterOtIsCompOff = (r: Pick<TaRosterRequest, 'compensation'>): boolean => r.compensation === 'CompOff';

/** Giờ ca gọn cho dòng chính của ô tuần khi dòng phụ dành cho dấu hiệu đơn: 480–1050 → "08–17:30"; 1320–1800 → "22–06 (+1)". */
export function rosterCompactShiftRange(start: number | null | undefined, end: number | null | undefined): string {
  if (start == null || end == null) return '';
  const part = (m: number) => {
    const total = Math.max(0, Math.trunc(m));
    const dayOffset = Math.floor(total / 1440);
    const inDay = total % 1440;
    const hh = String(Math.floor(inDay / 60)).padStart(2, '0');
    const mm = inDay % 60;
    return { text: mm === 0 ? hh : `${hh}:${String(mm).padStart(2, '0')}`, dayOffset };
  };
  const a = part(start);
  const b = part(end);
  return `${a.text}–${b.text}${b.dayOffset > 0 ? ` (+${b.dayOffset})` : ''}`;
}

function leaveSuffix(r: TaRosterRequest): string {
  if (r.unit === 'HalfDay') return r.halfDaySession ?? '½';
  if (r.unit === 'Hour') return formatHoursShort(r.minutes);
  return '';
}

function leaveDetail(r: TaRosterRequest): string {
  if (r.unit === 'HalfDay') return `nửa ngày${r.halfDaySession && SESSION_TEXT[r.halfDaySession] ? ` (${SESSION_TEXT[r.halfDaySession]})` : ''}`;
  if (r.unit === 'Hour') {
    const range = rosterRequestClockRange(r);
    return `${formatHoursShort(r.minutes)}${range ? ` (${range})` : ''}`;
  }
  return 'cả ngày';
}

/**
 * Chữ của một đơn nghỉ trên ô chế độ "Nghỉ phép" (§9), gọn dần theo bề rộng ô:
 * `head` = loại phép (bị che → "Nghỉ phép", §6.3) — nhãn chính ô tuần; `detail` = cả ngày / buổi / giờ — dòng phụ ô tuần;
 * `short` = nhãn ô 2 tuần (76px); `tiny` = nhãn ô tháng (44px). Toàn văn ở tooltip (`rosterMarker(r, true).title`).
 */
export function rosterLeaveCellText(r: TaRosterRequest): { head: string; detail: string; short: string; tiny: string } {
  const head = r.leaveTypeName ?? 'Nghỉ phép';
  if (r.unit === 'HalfDay') {
    const session = r.halfDaySession;
    if (session === 'AM') return { head, detail: 'Buổi sáng', short: 'Sáng', tiny: 'AM' };
    if (session === 'PM') return { head, detail: 'Buổi chiều', short: 'Chiều', tiny: 'PM' };
    return { head, detail: 'Nửa ngày', short: '½ ngày', tiny: '½' };
  }
  if (r.unit === 'Hour') {
    const hours = formatHoursShort(r.minutes);
    const range = rosterRequestClockRange(r);
    return { head, detail: range ? `${hours} · ${range}` : hours, short: hours, tiny: hours };
  }
  return { head, detail: 'Cả ngày', short: 'Cả ngày', tiny: 'Phép' };
}

function lateEarlyText(r: TaRosterRequest): { label: string; detail: string } {
  const late = r.lateInMinutes ?? 0;
  const early = r.earlyOutMinutes ?? 0;
  const parts = [late > 0 ? `Vào trễ ${late} phút` : null, early > 0 ? `Ra sớm ${early} phút` : null].filter(Boolean) as string[];
  const label = late > 0 && early <= 0 ? 'Trễ' : early > 0 && late <= 0 ? 'Sớm' : 'Trễ/sớm';
  return { label, detail: parts.join(' · ') || 'Vào trễ / ra sớm' };
}

/** Một dấu hiệu cho một đơn. `withLeaveType`: chế độ Nghỉ phép hiện tên loại phép (nếu người xem được xem) ngay trên nhãn. */
export function rosterMarker(r: TaRosterRequest, withLeaveType = false): RosterMarker {
  const pending = r.status !== 'Approved';
  const status = ROSTER_STATUS_LABELS[r.status] ?? r.status;
  switch (r.requestType) {
    case 'Leave': {
      const suffix = leaveSuffix(r);
      const head = withLeaveType && r.leaveTypeName ? r.leaveTypeName : 'Phép';
      return {
        kind: 'Leave',
        pending,
        label: suffix ? `${head} ${suffix}` : head,
        title: `${r.leaveTypeName ?? 'Nghỉ phép'} · ${leaveDetail(r)} · ${status}`,
      };
    }
    case 'Mission': {
      const range = rosterRequestClockRange(r);
      return { kind: 'Mission', pending, label: 'CT', title: `Công tác${range ? ` · ${range}` : ''} · ${status}` };
    }
    case 'Ot': {
      const comp = rosterOtCompensationLabel(r.compensation);
      return {
        kind: 'Ot',
        pending,
        label: `OT ${formatHoursShort(r.minutes)}`,
        title: ['Tăng ca', rosterOtAmount(r), comp, status].filter(Boolean).join(' · '),
      };
    }
    case 'LateEarly':
    default: {
      const { label, detail } = lateEarlyText(r);
      return { kind: 'LateEarly', pending, label, title: `${detail} · ${status}` };
    }
  }
}

/** Đơn của một ô sắp theo Phép → Công tác → OT → Trễ/sớm (giữ thứ tự máy chủ trong cùng loại), đã lọc theo chế độ. */
export function rosterModeRequests(requests: readonly TaRosterRequest[], mode: RosterMode): TaRosterRequest[] {
  const kinds = MODE_KINDS[mode];
  return requests
    .filter((r) => kinds.includes(r.requestType))
    .map((r, i) => ({ r, i }))
    .sort((a, b) => ROSTER_MARKER_ORDER.indexOf(a.r.requestType) - ROSTER_MARKER_ORDER.indexOf(b.r.requestType) || a.i - b.i)
    .map(({ r }) => r);
}

/**
 * Thẻ một đơn trong ngăn chi tiết ngày: nhãn chính (loại đơn; đơn nghỉ là tên loại phép nếu người xem được xem, bị che thì
 * "Nghỉ phép") + một dòng dữ liệu (giờ / buổi / số giờ). Trạng thái hiện bằng badge riêng nên không nằm ở đây.
 */
export function rosterRequestCard(r: TaRosterRequest): { label: string; detail: string } {
  switch (r.requestType) {
    case 'Leave':
      return { label: r.leaveTypeName ?? 'Nghỉ phép', detail: leaveDetail(r) };
    case 'Mission':
      return { label: 'Công tác', detail: rosterRequestClockRange(r) ?? 'cả ngày' };
    case 'Ot': {
      const comp = rosterOtCompensationLabel(r.compensation);
      return { label: 'Tăng ca', detail: [rosterOtAmount(r), comp].filter(Boolean).join(' · ') };
    }
    case 'LateEarly':
    default:
      return { label: 'Vào trễ / ra sớm', detail: lateEarlyText(r).detail };
  }
}

/** Tối đa 3 dấu hiệu theo thứ tự cố định; phần còn lại thành "+N". */
export function rosterDayMarkers(requests: readonly TaRosterRequest[], mode: RosterMode): { markers: RosterMarker[]; overflow: number } {
  const list = rosterModeRequests(requests, mode);
  const markers = list.slice(0, ROSTER_MAX_MARKERS).map((r) => rosterMarker(r, mode === 'leave'));
  return { markers, overflow: Math.max(0, list.length - ROSTER_MAX_MARKERS) };
}

/** Nhãn loại đơn của chú giải / chấm màu ô hẹp. */
export const ROSTER_KIND_LABELS: Record<TaRosterRequestType, string> = { Leave: 'Phép', Mission: 'Công tác', Ot: 'OT', LateEarly: 'Trễ/sớm' };

/**
 * Ô hẹp (2 tuần / tháng): tối đa MỘT chấm cho mỗi loại đơn (tối đa 3 loại, còn lại "+N"). Chấm nét đứt khi loại đó còn
 * đơn chờ duyệt; tooltip gom toàn văn các đơn cùng loại.
 */
export function rosterDayDots(requests: readonly TaRosterRequest[], mode: RosterMode): { markers: RosterMarker[]; overflow: number } {
  const list = rosterModeRequests(requests, mode);
  const kinds = ROSTER_MARKER_ORDER.filter((k) => list.some((r) => r.requestType === k));
  const markers = kinds.slice(0, ROSTER_MAX_MARKERS).map((kind) => {
    const same = list.filter((r) => r.requestType === kind);
    return {
      kind,
      pending: same.some((r) => r.status !== 'Approved'),
      label: ROSTER_KIND_LABELS[kind],
      title: same.map((r) => rosterMarker(r, mode === 'leave').title).join('; '),
    };
  });
  return { markers, overflow: Math.max(0, kinds.length - ROSTER_MAX_MARKERS) };
}

/** Toàn văn mọi đơn của ô theo chế độ (kể cả phần "+N") — ghép vào nhãn đọc được và tooltip của ô. */
export const describeRosterRequests = (requests: readonly TaRosterRequest[], mode: RosterMode): string[] =>
  rosterModeRequests(requests, mode).map((r) => rosterMarker(r, mode === 'leave').title);

export interface RosterLeaveCellTooltip {
  /** Tooltip kiểu Excel: "C1: Thứ 3, 08/12/2026" ⏎ "Giá trị: …" ⏎ ngày lễ / ngày nghỉ ⏎ đơn ⏎ gợi ý. */
  title: string;
  /** Nhãn đọc được: nhân viên · ngày · phép của ngày. */
  label: string;
}

/**
 * §9 (QA 07/12/2026): ô của tab "Nghỉ phép" không nói về ca — tooltip và nhãn đọc được chỉ nói phép của ngày, loại ngày
 * (lễ / nghỉ — phép không tính vào các ngày đó) và việc bấm sẽ làm gì.
 */
export function rosterLeaveCellTooltip(input: {
  address: string;
  /** "Thứ 3, 08/12/2026". */
  dateTitle: string;
  person: string;
  day: Pick<TaRosterDay, 'holidayName'>;
  kind: RosterCellKind;
  requests: readonly TaRosterRequest[];
  /** Người xem được gán phép: ô trống (có quá trình công tác) bấm vào là mở ngăn "Gán phép". */
  canAssign: boolean;
}): RosterLeaveCellTooltip {
  const { address, dateTitle, person, day, kind, requests, canAssign } = input;
  const leaves = describeRosterRequests(requests, 'leave');
  const value =
    kind === 'NotEmployed' ? 'Chưa có hợp đồng trong ngày này' : leaves.length === 0 ? 'Không có phép' : leaves.length === 1 ? leaves[0] : `${leaves.length} đơn nghỉ`;
  const dayLine =
    kind === 'Holiday' ? `Ngày lễ${day.holidayName ? `: ${day.holidayName}` : ''} (không tính phép)` : kind === 'Off' ? 'Ngày nghỉ theo lịch (không tính phép)' : null;
  const detail = leaves.length > 1 ? leaves : [];
  const hint = canAssign && kind !== 'NotEmployed' && leaves.length === 0 ? 'Bấm để gán phép' : 'Bấm để xem chi tiết';
  return {
    title: [`${address}: ${dateTitle}`, `Giá trị: ${value}`, dayLine, ...detail, hint].filter(Boolean).join('\n'),
    label: [person, dateTitle, value, dayLine, ...detail].filter(Boolean).join(' · '),
  };
}

// ------------------------------------------------------------------ Cột tổng mỗi người & dòng tổng mỗi ngày

/** Dòng tổng thu gọn hay mở (R9: mặc định mở). */
export const ROSTER_SUMMARY_COLLAPSED_KEY = 'shd.ta.roster.summaryCollapsed';

/** Tooltip tiêu đề cột Tổng: cột đang đo gì ở từng chế độ. */
export const ROSTER_TOTAL_MEASURE: Record<RosterMode, string[]> = {
  overview: ['Số ngày làm · số ngày nghỉ phép đã duyệt trong khoảng đang xem', 'Nghỉ nửa ngày / theo giờ vẫn tính là ngày làm; ngày phép tính phần lẻ (nửa ngày = 0,5)'],
  shifts: ['Số ngày có ca và tổng công chuẩn trong khoảng đang xem', 'Ngày lễ có ca vẫn tính công (công lễ)'],
  leave: ['Số ngày nghỉ phép đã duyệt · số ngày phép chờ duyệt trong khoảng đang xem', 'Ngày phép tính phần lẻ (nửa ngày = 0,5)'],
  ot: ['Giờ OT đã duyệt · giờ OT chờ duyệt trong khoảng đang xem'],
  hours: ['Tổng giờ kế hoạch cả kỳ (giờ chuẩn trừ phép đã duyệt)', 'Công tác không trừ, OT không cộng; ngày lễ 0 giờ'],
};

/** Ngày có ca bắt buộc (cùng định nghĩa `ScheduledCount` của dòng tổng): giờ chuẩn > 0 và không phải ngày lễ. */
const isScheduledDay = (d: TaRosterDay): boolean => d.dayType !== 'Holiday' && (d.requiredMinutes ?? 0) > 0;

const approvedLeaveMinutes = (requests: readonly TaRosterRequest[]): number =>
  requests.reduce((sum, r) => (r.requestType === 'Leave' && r.status === 'Approved' ? sum + r.minutes : sum), 0);
const pendingLeaveMinutes = (requests: readonly TaRosterRequest[]): number =>
  requests.reduce((sum, r) => (r.requestType === 'Leave' && r.status === 'Submitted' ? sum + r.minutes : sum), 0);

interface PersonTally {
  /** Ngày có ca mà phép đã duyệt không phủ hết giờ chuẩn (nghỉ một phần vẫn là đi làm — như `WorkingCount`). */
  workDays: number;
  /** R10: Σ MIN(1, phút phép đã duyệt / giờ chuẩn) trên các ngày có ca. */
  leaveDays: number;
  /** §9: phần ngày còn lại (sau phép đã duyệt) mà phép chờ duyệt phủ — Σ MIN(1 − đã duyệt, phút chờ / giờ chuẩn). */
  pendingLeaveDays: number;
  missionDays: number;
  otApproved: number;
  otPending: number;
  planned: number;
  atRisk: number;
}

function tallyPerson(row: TaRosterRow, requestsByKey: Map<string, TaRosterRequest[]>): PersonTally {
  const t: PersonTally = { workDays: 0, leaveDays: 0, pendingLeaveDays: 0, missionDays: 0, otApproved: 0, otPending: 0, planned: 0, atRisk: 0 };
  for (const d of row.days) {
    const requests = requestsByKey.get(rosterRequestKey(row.employeeId, d.workDate)) ?? [];
    if (isScheduledDay(d)) {
      const ratio = Math.min(1, approvedLeaveMinutes(requests) / d.requiredMinutes);
      t.leaveDays += ratio;
      t.pendingLeaveDays += Math.min(1 - ratio, pendingLeaveMinutes(requests) / d.requiredMinutes);
      if (ratio < 1) {
        t.workDays++;
        // Như `MissionCount` của dòng tổng (0183: Working AND HasMission): công tác chỉ đếm trên ngày đi làm.
        if (requests.some((r) => r.requestType === 'Mission' && r.status === 'Approved')) t.missionDays++;
      }
    }
    for (const r of requests) {
      if (r.requestType !== 'Ot') continue;
      if (r.status === 'Approved') t.otApproved += r.minutes;
      else t.otPending += r.minutes;
    }
    const hours = rosterDayHours(d, requests);
    t.planned += hours.plannedMinutes;
    t.atRisk += hours.atRiskMinutes;
  }
  t.leaveDays = Math.round(t.leaveDays * 100) / 100;
  t.pendingLeaveDays = Math.round(t.pendingLeaveDays * 100) / 100;
  return t;
}

/**
 * Cột tổng của một người. `text` = toàn văn (nhãn đọc được, tooltip); `main` / `sub` = nhãn gọn hiển thị trên ô — một nhãn chính
 * + tối đa một dòng phụ (Rule 25 §6), đủ ngắn cho cột 72px (2 tuần / tháng, ~56px chữ) với số 2 chữ số và phần lẻ ("10,5 phép").
 * `subNarrow`: dòng phụ ở cột hẹp khi khác `sub` (chỉ phân ca: công lễ chỉ hiện ở kiểu tuần, cột hẹp để trong tooltip).
 * `title` = giải thích cho tooltip.
 */
export interface RosterPersonTotals {
  text: string;
  title: string;
  main: string;
  sub: string | null;
  subNarrow: string | null;
  /** Nhãn chính là 0 và không có dòng phụ: làm mờ số, không thêm chữ (Rule 25 §6). */
  empty?: boolean;
}

/** Cột tổng mỗi người theo chế độ (spec §6.4). */
export function rosterPersonTotals(mode: RosterMode, row: TaRosterRow, requestsByKey: Map<string, TaRosterRequest[]>): RosterPersonTotals {
  const n = formatNumberVi;
  if (mode === 'shifts') {
    const totals = rosterRowTotals(row.days);
    const cards = `${n(rosterTotalCards(totals))} công`;
    const sub = totals.holidayDays > 0 ? `${cards} · lễ ${n(totals.holidayCards)}` : cards;
    return {
      text: formatRosterTotals(totals),
      title: `${ROSTER_TOTAL_MEASURE.shifts[0]} · ${describeRosterTotals(totals)}`,
      main: `${n(rosterTotalDays(totals))} ngày`,
      sub,
      subNarrow: cards,
    };
  }
  const t = tallyPerson(row, requestsByKey);
  const leave = n(t.leaveDays);
  const parts = (text: string, title: string, main: string, sub: string | null): RosterPersonTotals => ({ text, title, main, sub, subNarrow: sub });
  switch (mode) {
    case 'overview':
      return parts(
        `${n(t.workDays)} ngày làm · ${leave} ngày phép`,
        ROSTER_TOTAL_MEASURE.overview.join(' · '),
        `${n(t.workDays)} làm`,
        t.leaveDays > 0 ? `${leave} phép` : null
      );
    case 'leave': {
      // §9: chỉ phép — đã duyệt là nhãn chính, chờ duyệt là dòng phụ (chỉ khi có); không còn ngày công tác.
      const pending = t.pendingLeaveDays > 0 ? n(t.pendingLeaveDays) : null;
      return {
        ...parts(
          `${leave} ngày phép${pending ? ` · chờ duyệt ${pending} ngày` : ''}`,
          ROSTER_TOTAL_MEASURE.leave.join(' · '),
          `${leave} phép`,
          pending ? `chờ ${pending}` : null
        ),
        empty: t.leaveDays === 0 && !pending,
      };
    }
    case 'ot': {
      const pending = t.otPending > 0 ? `chờ ${formatHoursShort(t.otPending)}` : null;
      return {
        ...parts(
          `${formatHoursShort(t.otApproved)} OT${pending ? ` · ${pending}` : ''}`,
          ROSTER_TOTAL_MEASURE.ot.join(' · '),
          `${formatHoursShort(t.otApproved)} OT`,
          pending
        ),
        empty: t.otApproved === 0 && !pending,
      };
    }
    case 'hours':
    default:
      return parts(
        formatHoursShort(t.planned),
        [...ROSTER_TOTAL_MEASURE.hours, ...(t.atRisk > 0 ? [`Có thể mất ${formatHoursShort(t.atRisk)} nếu phép chờ duyệt được duyệt`] : [])].join(' · '),
        formatHoursShort(t.planned),
        null
      );
  }
}

/**
 * Ô dòng tổng: `main` + tối đa một dòng phụ (Rule 25 §6), toàn văn ở `title`. `sub` = dòng phụ ô rộng (tuần);
 * `subNarrow` = dòng phụ ô hẹp (2 tuần / tháng, màn thấp) — Tổng hợp chỉ còn MỘT ngoại lệ quan trọng nhất
 * (cảnh báo) theo ký hiệu gọn: "−N" nghỉ chắc chắn → "?N" có thể vắng; không có ngoại lệ → không có dòng phụ.
 */
export interface RosterSummaryCellText {
  main: string;
  sub: string | null;
  subNarrow: string | null;
  title: string;
}

/** Ô dòng tổng của một ngày theo chế độ (xem `RosterSummaryCellText`). */
export function rosterSummaryCell(
  mode: RosterMode,
  day: TaRosterSummaryDay,
  shiftCounts: readonly TaRosterShiftCount[]
): RosterSummaryCellText {
  switch (mode) {
    case 'shifts': {
      const date = dateOnly(day.workDate);
      const parts = shiftCounts
        .filter((s) => dateOnly(s.workDate) === date && s.count > 0)
        .map((s, i) => ({ s, i }))
        .sort((a, b) => b.s.count - a.s.count || a.i - b.i)
        .map(({ s }) => `${s.shiftCode} ${formatNumberVi(s.count)}`);
      const main = parts.length ? parts.join(' · ') : '0';
      return { main, sub: null, subNarrow: null, title: parts.length ? `Số người theo ca: ${main}` : 'Không ai có ca ngày này' };
    }
    case 'ot': {
      const pending = day.otPendingMinutes > 0 ? `chờ ${formatHoursShort(day.otPendingMinutes)}` : null;
      return {
        main: formatHoursShort(day.otApprovedMinutes),
        sub: pending,
        subNarrow: pending,
        title: `OT đã duyệt ${formatHoursShort(day.otApprovedMinutes)} · chờ duyệt ${formatHoursShort(day.otPendingMinutes)}`,
      };
    }
    case 'hours': {
      const risk = day.plannedMinutesAtRisk > 0 ? formatHoursShort(day.plannedMinutesAtRisk) : null;
      return {
        main: formatHoursShort(day.plannedMinutes),
        sub: risk ? `có thể −${risk}` : null,
        subNarrow: risk ? `có thể −${risk}` : null,
        title: `Giờ kế hoạch ${formatHoursShort(day.plannedMinutes)}${risk ? ` · có thể mất ${risk} nếu phép chờ duyệt được duyệt` : ''}`,
      };
    }
    case 'leave': {
      // §9: chỉ phép — Nghỉ (chắc chắn) là nhãn chính, Chờ duyệt (có thể vắng) là dòng phụ cảnh báo; không Có ca / Đi làm / Công tác.
      const n = formatNumberVi;
      const pending = day.maybeAbsentCount > 0 ? `chờ ${n(day.maybeAbsentCount)}` : null;
      return {
        main: n(day.onLeaveSureCount),
        sub: pending,
        subNarrow: pending,
        title: `Nghỉ ${n(day.onLeaveSureCount)} · Chờ duyệt (có thể vắng) ${n(day.maybeAbsentCount)}`,
      };
    }
    case 'overview':
    default: {
      const n = formatNumberVi;
      const inner = [day.missionCount > 0 ? `công tác ${n(day.missionCount)}` : null, day.maybeAbsentCount > 0 ? `có thể vắng ${n(day.maybeAbsentCount)}` : null].filter(
        Boolean
      ) as string[];
      const title = `Có ca ${n(day.scheduledCount)} · Đi làm ${n(day.workingCount)}${inner.length ? ` (${inner.join(' · ')})` : ''} · Nghỉ ${n(day.onLeaveSureCount)}`;
      const subParts = [
        day.onLeaveSureCount > 0 ? `Nghỉ ${n(day.onLeaveSureCount)}` : null,
        day.maybeAbsentCount > 0 ? `có thể vắng ${n(day.maybeAbsentCount)}` : null,
        day.missionCount > 0 ? `CT ${n(day.missionCount)}` : null,
      ].filter(Boolean) as string[];
      // Chỉ ngoại lệ (vắng) thành dòng phụ hẹp; công tác là đi làm — nằm ở tooltip, không chiếm dòng phụ.
      const subNarrow = day.onLeaveSureCount > 0 ? `−${n(day.onLeaveSureCount)}` : day.maybeAbsentCount > 0 ? `?${n(day.maybeAbsentCount)}` : null;
      return { main: n(day.workingCount), sub: subParts.length ? subParts.join(' · ') : null, subNarrow, title };
    }
  }
}
