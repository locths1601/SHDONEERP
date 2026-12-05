import { describe, expect, it } from 'vitest';
import type { TaTimecardDayDetail } from '../types';
import { buildTimecardDetailRows, formatUtcDateTimeVi, parseLogPairs } from '../utils/timecardDetail';

const detail = (over: { day?: Record<string, unknown>; effective?: Record<string, unknown>; overrides?: TaTimecardDayDetail['overrides'] } = {}) =>
  ({
    day: { workingCardCount: 0.5, recognizedCardCount: 0.5, workingMinutes: 240, calculatedLateMinutes: 20, ot1Minutes: 30, ot3Minutes: 15, ...over.day },
    effective: { workingCardCount: 0.5, recognizedCardCount: 0.5, workingMinutes: 240, calculatedLateMinutes: 20, ot1Minutes: 30, ot3Minutes: 15, totalOtMinutes: 45, ...over.effective },
    overrides: over.overrides ?? [],
  }) as unknown as TaTimecardDayDetail;

describe('bảng chi tiết: giá trị hiệu lực cạnh giá trị bộ tính công', () => {
  it('không sửa tay: hai cột bằng nhau, chỉ hiện chỉ số chính và chỉ số khác 0', () => {
    const rows = buildTimecardDetailRows(detail());
    expect(rows.map((r) => r.field)).toEqual([
      'RecognizedCardCount',
      'WorkingCardCount',
      'WorkingMinutes',
      'CalculatedLateMinutes',
      'CalculatedEarlyMinutes',
      'TotalOtMinutes',
      'Ot1Minutes',
      'Ot3Minutes',
    ]);
    expect(rows.every((r) => !r.changed && r.override === null)).toBe(true);
    const byField = Object.fromEntries(rows.map((r) => [r.field, r]));
    expect(byField.WorkingCardCount).toMatchObject({ label: 'Công làm việc', effective: '0,5', engine: '0,5' });
    expect(byField.WorkingMinutes).toMatchObject({ effective: '4:00', engine: '4:00' });
    expect(byField.CalculatedEarlyMinutes).toMatchObject({ effective: '0:00', engine: '' });
  });

  it('tổng OT của bộ tính công là tổng 10 mức OT', () => {
    const total = buildTimecardDetailRows(detail()).find((r) => r.field === 'TotalOtMinutes')!;
    expect(total).toMatchObject({ effective: '0:45', engine: '0:45', changed: false });
  });

  it('có sửa tay: giá trị hiệu lực là giá trị sửa, vẫn thấy giá trị bộ tính công và ai sửa', () => {
    const override = { id: 'o1', fieldName: 'WorkingCardCount', overrideValue: 1, reason: 'HR xác nhận', createdByUserId: 'u1', createdByName: 'Trần HR', createdAtUtc: '2026-12-05T02:00:00Z' };
    const rows = buildTimecardDetailRows(detail({ effective: { workingCardCount: 1 }, overrides: [override] }));
    const working = rows.find((r) => r.field === 'WorkingCardCount')!;
    expect(working).toMatchObject({ effective: '1', engine: '0,5', changed: true });
    expect(working.override).toBe(override);
    expect(rows.find((r) => r.field === 'RecognizedCardCount')).toMatchObject({ changed: false, override: null });
  });

  it('sửa tay về 0 vẫn hiện dòng đó', () => {
    const lateOverride = { id: 'o2', fieldName: 'AbsentCardCount', overrideValue: 0, reason: 'x', createdByUserId: 'u1', createdByName: null, createdAtUtc: '2026-12-05T02:00:00Z' };
    const rows = buildTimecardDetailRows(detail({ day: { absentCardCount: 0.5 }, effective: { absentCardCount: 0 }, overrides: [lateOverride] }));
    expect(rows.find((r) => r.field === 'AbsentCardCount')).toMatchObject({ effective: '0', engine: '0,5', changed: true });
  });

  it('công lễ của bộ tính công hiện ở cả hai cột, không bị coi là sửa tay', () => {
    const rows = buildTimecardDetailRows(detail({ day: { holidayCardCount: 1 }, effective: { holidayCardCount: 1 } }));
    expect(rows.find((r) => r.field === 'HolidayCardCount')).toMatchObject({ label: 'Công lễ', effective: '1', engine: '1', changed: false, override: null });
  });
});

describe('cặp giờ vào / ra', () => {
  it('đọc JSON của bộ tính công, ghi rõ khi sang ngày khác, thiếu một đầu để trống', () => {
    const json = '[{"in":"2026-12-03T21:58:00","out":"2026-12-04T06:02:00"},{"in":"2026-12-03T08:00:00","out":null}]';
    expect(parseLogPairs(json, '2026-12-03')).toEqual([
      { in: '21:58', out: '06:02 (+1)' },
      { in: '08:00', out: '' },
    ]);
  });

  it.each([null, '', 'không phải json', '{"in":"x"}'])('%s → không có cặp nào', (json) => {
    expect(parseLogPairs(json, '2026-12-03')).toEqual([]);
  });
});

describe('ngày giờ của server (UTC)', () => {
  it('đổi sang giờ địa phương dạng dd/MM/yyyy HH:mm, có hay không có hậu tố Z', () => {
    const local = new Date(Date.UTC(2026, 11, 5, 2, 0));
    const pad = (n: number) => String(n).padStart(2, '0');
    const expected = `${pad(local.getDate())}/${pad(local.getMonth() + 1)}/${local.getFullYear()} ${pad(local.getHours())}:${pad(local.getMinutes())}`;
    expect(formatUtcDateTimeVi('2026-12-05T02:00:00Z')).toBe(expected);
    expect(formatUtcDateTimeVi('2026-12-05T02:00:00')).toBe(expected);
  });

  it.each([null, undefined, '', 'abc'])('%s → chuỗi rỗng', (value) => {
    expect(formatUtcDateTimeVi(value)).toBe('');
  });
});
