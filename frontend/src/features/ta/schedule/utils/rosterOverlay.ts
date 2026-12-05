import { dateOnly } from '../../shared';
import type { TaRosterDay, TaRosterRequest, TaRosterRequestType } from '../types';

/**
 * Roster tổng hợp (spec 2026-12-06-ta-roster-overlay §6.4): chế độ xem của bảng phân ca và cách vẽ đơn nghỉ / công tác /
 * OT / trễ-sớm của từng ô. Hàm thuần — không gọi API, không đụng DOM.
 */

export type RosterMode = 'overview' | 'shifts' | 'leave' | 'ot' | 'hours';

export const ROSTER_MODE_OPTIONS: { value: RosterMode; label: string; shortLabel: string }[] = [
  { value: 'overview', label: 'Lịch tổng hợp', shortLabel: 'Tổng hợp' },
  { value: 'shifts', label: 'Bảng phân ca', shortLabel: 'Phân ca' },
  { value: 'leave', label: 'Ca & Phép & Công tác', shortLabel: 'Ca & Phép' },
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

/** Loại đơn hiện trong từng chế độ ('shifts' và 'hours' không vẽ dấu hiệu). */
const MODE_KINDS: Record<RosterMode, readonly TaRosterRequestType[]> = {
  overview: ROSTER_MARKER_ORDER,
  shifts: [],
  leave: ['Leave', 'Mission'],
  ot: ['Ot'],
  hours: [],
};

export const ROSTER_STATUS_LABELS: Record<TaRosterRequest['status'], string> = { Submitted: 'Chờ duyệt', Approved: 'Đã duyệt' };
export const ROSTER_OT_COMPENSATION_LABELS: Record<string, string> = { Pay: 'Trả lương', CompOff: 'Nghỉ bù' };
const SESSION_TEXT: Record<string, string> = { AM: 'buổi sáng', PM: 'buổi chiều' };

/** "HH:mm" của một DateTime ISO (giờ địa phương như máy chủ trả, không đổi múi giờ). */
const clock = (iso: string | null): string | null => (iso && iso.length >= 16 ? iso.slice(11, 16) : null);

/** "18:00–20:00" khi có giờ; ngược lại null. */
export function rosterRequestClockRange(r: Pick<TaRosterRequest, 'startAt' | 'endAt'>): string | null {
  const from = clock(r.startAt);
  const to = clock(r.endAt);
  return from && to ? `${from}–${to}` : null;
}

/** Khung giờ hoặc số giờ của một đơn OT — dòng chính của ô ở chế độ Lịch tăng ca. */
export const rosterOtAmount = (r: TaRosterRequest): string => rosterRequestClockRange(r) ?? formatHoursShort(r.minutes);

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

function lateEarlyText(r: TaRosterRequest): { label: string; detail: string } {
  const late = r.lateInMinutes ?? 0;
  const early = r.earlyOutMinutes ?? 0;
  const parts = [late > 0 ? `Vào trễ ${late} phút` : null, early > 0 ? `Ra sớm ${early} phút` : null].filter(Boolean) as string[];
  const label = late > 0 && early <= 0 ? 'Trễ' : early > 0 && late <= 0 ? 'Sớm' : 'Trễ/sớm';
  return { label, detail: parts.join(' · ') || 'Vào trễ / ra sớm' };
}

/** Một dấu hiệu cho một đơn. `withLeaveType`: chế độ Ca & Phép hiện tên loại phép (nếu người xem được xem) ngay trên nhãn. */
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
      const comp = r.compensation ? ROSTER_OT_COMPENSATION_LABELS[r.compensation] ?? r.compensation : null;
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
