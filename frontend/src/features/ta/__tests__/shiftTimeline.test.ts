import { describe, expect, it } from 'vitest';
import type { ShiftPeriodInput } from '../utils/shiftPeriods';
import {
  chronologicalOrder,
  computeShiftTimeline,
  isChronological,
  periodKind,
  suggestNextPeriod,
} from '../utils/shiftTimeline';

const p = (start: number, end: number, over: Partial<ShiftPeriodInput> = {}): ShiftPeriodInput => ({
  startOffsetMinutes: start,
  endOffsetMinutes: end,
  isWorking: true,
  useForCardCount: true,
  isRequired: true,
  otIndex: 0,
  autoApproveOt: false,
  ...over,
});
const brk = (start: number, end: number) => p(start, end, { isWorking: false, useForCardCount: false, isRequired: false });
const ot = (start: number, end: number, otIndex = 1) => p(start, end, { otIndex, useForCardCount: false, isRequired: false });

describe('computeShiftTimeline', () => {
  it('ca hành chính: trục 24h, đoạn làm việc / nghỉ / OT và các tổng', () => {
    const t = computeShiftTimeline([p(480, 720), brk(720, 780), p(780, 1020), ot(1080, 1200)]);
    expect(t.spanMinutes).toBe(1440);
    expect(t.segments.map((s) => s.kind)).toEqual(['work', 'break', 'work', 'ot']);
    expect(t.shiftStart).toBe(480);
    expect(t.shiftEnd).toBe(1200);
    expect(t.shiftMinutes).toBe(720);
    expect(t.workMinutes).toBe(480);
    expect(t.breakMinutes).toBe(60);
    expect(t.otMinutes).toBe(120);
    expect(t.segments[0].leftPct).toBeCloseTo((480 / 1440) * 100);
    expect(t.segments[0].widthPct).toBeCloseTo((240 / 1440) * 100);
    expect(t.ticks.map((x) => x.label)).toEqual(['00', '06', '12', '18', '24']);
    expect(t.ticks.some((x) => x.isDayBoundary)).toBe(false);
  });

  it('ca qua đêm: trục 48h có mốc sang ngày, % tính theo 2880 phút', () => {
    const t = computeShiftTimeline([p(1320, 1800)]);
    expect(t.spanMinutes).toBe(2880);
    expect(t.segments[0].leftPct).toBeCloseTo((1320 / 2880) * 100);
    expect(t.segments[0].widthPct).toBeCloseTo((480 / 2880) * 100);
    expect(t.workMinutes).toBe(480);
    expect(t.ticks.map((x) => x.label)).toEqual(['00', '06', '12', '18', '00', '06', '12', '18', '24']);
    expect(t.ticks.filter((x) => x.isDayBoundary).map((x) => x.minutes)).toEqual([1440]);
  });

  it('sắp theo giờ bắt đầu nhưng giữ chỉ số dòng gốc; bỏ qua khoảng chưa hợp lệ', () => {
    const t = computeShiftTimeline([p(780, 1020), p(Number.NaN, 600), p(480, 720), p(900, 900)]);
    expect(t.segments.map((s) => s.index)).toEqual([2, 0]);
    expect(t.shiftStart).toBe(480);
    expect(t.shiftEnd).toBe(1020);
  });

  it('không có khoảng hợp lệ → trục 24h rỗng', () => {
    const t = computeShiftTimeline([]);
    expect(t.segments).toEqual([]);
    expect(t.shiftStart).toBeNull();
    expect(t.shiftMinutes).toBe(0);
    expect(t.spanMinutes).toBe(1440);
  });
});

describe('thứ tự & gợi ý khoảng', () => {
  it('periodKind', () => {
    expect(periodKind(p(0, 60))).toBe('work');
    expect(periodKind(brk(0, 60))).toBe('break');
    expect(periodKind(ot(0, 60, 2))).toBe('ot');
  });

  it('isChronological / chronologicalOrder (dòng chưa nhập giờ xuống cuối)', () => {
    expect(isChronological([p(480, 720), p(720, 780)])).toBe(true);
    expect(isChronological([p(780, 1020), p(480, 720)])).toBe(false);
    expect(isChronological([p(480, 720), p(Number.NaN, 0), p(780, 1020)])).toBe(true);
    expect(chronologicalOrder([p(780, 1020), p(Number.NaN, 0), p(480, 720)])).toEqual([2, 0, 1]);
  });

  it('suggestNextPeriod: bắt đầu = mốc kết thúc muộn nhất, dài 60 phút, không vượt 23:59 hôm sau', () => {
    expect(suggestNextPeriod([])).toEqual({ start: 480, end: 1020 });
    expect(suggestNextPeriod([p(780, 1020), p(480, 720)])).toEqual({ start: 1020, end: 1080 });
    expect(suggestNextPeriod([p(1320, 1800)])).toEqual({ start: 1800, end: 1860 });
    expect(suggestNextPeriod([p(1320, 2860)])).toEqual({ start: 2860, end: 2879 });
  });
});
