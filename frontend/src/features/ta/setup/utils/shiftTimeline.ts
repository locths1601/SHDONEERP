import type { ShiftPeriodInput } from './shiftPeriods';
import { MAX_OFFSET_MINUTES, MINUTES_PER_DAY } from '../../shared';

/** Loại đoạn trên thanh thời gian của ca. */
export type ShiftSegmentKind = 'work' | 'break' | 'ot';

export interface ShiftTimelineSegment {
  /** Chỉ số khoảng theo thứ tự người dùng nhập. */
  index: number;
  kind: ShiftSegmentKind;
  otIndex: number;
  start: number;
  end: number;
  /** Vị trí / độ rộng theo % của trục (0–24h hoặc 0–48h). */
  leftPct: number;
  widthPct: number;
}

export interface ShiftTimelineTick {
  minutes: number;
  leftPct: number;
  /** "00", "06" … "24"; mốc sau nửa đêm lặp lại giờ trong ngày (trục 48h: 00 06 12 18 00 06 12 18 24). */
  label: string;
  /** true = mốc 24:00 (ranh giới sang ngày hôm sau). */
  isDayBoundary: boolean;
}

export interface ShiftTimeline {
  /** 1440 = ca trong ngày; 2880 = ca có mốc sang hôm sau. */
  spanMinutes: number;
  segments: ShiftTimelineSegment[];
  ticks: ShiftTimelineTick[];
  shiftStart: number | null;
  shiftEnd: number | null;
  /** Độ dài ca = mốc kết thúc muộn nhất − mốc bắt đầu sớm nhất. */
  shiftMinutes: number;
  /** Tổng khoảng làm việc thường (không OT) = giờ công chuẩn. */
  workMinutes: number;
  breakMinutes: number;
  otMinutes: number;
}

export const periodKind = (p: Pick<ShiftPeriodInput, 'isWorking' | 'otIndex'>): ShiftSegmentKind =>
  !p.isWorking ? 'break' : p.otIndex > 0 ? 'ot' : 'work';

const isValidRange = (p: ShiftPeriodInput) =>
  Number.isFinite(p.startOffsetMinutes) &&
  Number.isFinite(p.endOffsetMinutes) &&
  p.startOffsetMinutes >= 0 &&
  p.endOffsetMinutes > p.startOffsetMinutes &&
  p.endOffsetMinutes <= MAX_OFFSET_MINUTES;

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * Dựng thanh thời gian của ca từ các khoảng (bỏ qua khoảng chưa hợp lệ): đoạn làm việc / nghỉ / OT theo % trục,
 * vạch giờ mỗi 6 tiếng và các tổng (giờ ca, giờ công chuẩn, nghỉ, OT).
 */
export function computeShiftTimeline(periods: ShiftPeriodInput[]): ShiftTimeline {
  const valid = periods.map((p, index) => ({ p, index })).filter(({ p }) => isValidRange(p));
  const maxEnd = valid.reduce((m, { p }) => Math.max(m, p.endOffsetMinutes), 0);
  const spanMinutes = maxEnd > MINUTES_PER_DAY ? MAX_OFFSET_MINUTES : MINUTES_PER_DAY;

  const segments: ShiftTimelineSegment[] = valid
    .map(({ p, index }) => ({
      index,
      kind: periodKind(p),
      otIndex: p.otIndex,
      start: p.startOffsetMinutes,
      end: p.endOffsetMinutes,
      leftPct: (p.startOffsetMinutes / spanMinutes) * 100,
      widthPct: ((p.endOffsetMinutes - p.startOffsetMinutes) / spanMinutes) * 100,
    }))
    .sort((a, b) => a.start - b.start || a.index - b.index);

  const ticks: ShiftTimelineTick[] = [];
  for (let m = 0; m <= spanMinutes; m += 360) {
    ticks.push({
      minutes: m,
      leftPct: (m / spanMinutes) * 100,
      label: m === spanMinutes ? '24' : pad2((m % MINUTES_PER_DAY) / 60),
      isDayBoundary: m === MINUTES_PER_DAY && spanMinutes > MINUTES_PER_DAY,
    });
  }

  const sum = (kind: ShiftSegmentKind) => segments.filter((s) => s.kind === kind).reduce((t, s) => t + (s.end - s.start), 0);
  const shiftStart = segments.length ? segments[0].start : null;
  const shiftEnd = segments.length ? maxEnd : null;

  return {
    spanMinutes,
    segments,
    ticks,
    shiftStart,
    shiftEnd,
    shiftMinutes: shiftStart !== null && shiftEnd !== null ? shiftEnd - shiftStart : 0,
    workMinutes: sum('work'),
    breakMinutes: sum('break'),
    otMinutes: sum('ot'),
  };
}

/** Các khoảng đã theo thứ tự giờ bắt đầu chưa (khoảng chưa nhập giờ được bỏ qua). */
export function isChronological(periods: ShiftPeriodInput[]): boolean {
  let prev = -1;
  for (const p of periods) {
    if (!Number.isFinite(p.startOffsetMinutes)) continue;
    if (p.startOffsetMinutes < prev) return false;
    prev = p.startOffsetMinutes;
  }
  return true;
}

/** Thứ tự chỉ số dòng sau khi sắp theo giờ bắt đầu (dòng chưa nhập giờ xuống cuối, giữ thứ tự tương đối). */
export function chronologicalOrder(periods: ShiftPeriodInput[]): number[] {
  const key = (p: ShiftPeriodInput) => (Number.isFinite(p.startOffsetMinutes) ? p.startOffsetMinutes : Number.POSITIVE_INFINITY);
  return periods
    .map((p, index) => ({ k: key(p), index }))
    .sort((a, b) => a.k - b.k || a.index - b.index)
    .map((x) => x.index);
}

/**
 * Mốc gợi ý cho khoảng thêm mới: bắt đầu = mốc kết thúc muộn nhất hiện có, kết thúc = +60 phút
 * (không vượt 23:59 hôm sau). Chưa có khoảng nào → 08:00 – 17:00.
 */
export function suggestNextPeriod(periods: ShiftPeriodInput[]): { start: number; end: number } {
  const ends = periods.filter(isValidRange).map((p) => p.endOffsetMinutes);
  if (ends.length === 0) return { start: 480, end: 1020 };
  const limit = MAX_OFFSET_MINUTES - 1;
  const start = Math.min(Math.max(...ends), limit);
  return { start, end: Math.min(start + 60, limit) };
}
