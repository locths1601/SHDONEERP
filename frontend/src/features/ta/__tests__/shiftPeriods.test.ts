import { describe, expect, it } from 'vitest';
import { computeTheoryMinutes, toPeriodPayload, validateShiftPeriods, type ShiftPeriodInput } from '../utils/shiftPeriods';
import { newPeriodRow, periodToRow, rowToPeriodInput } from '../components/setup/ShiftPeriodEditor';
import { validateThresholds } from '../components/setup/RuleSections';
import { validateOtLines } from '../components/setup/OtScaleLinesEditor';
import { countAffectedDays } from '../components/schedule/BulkOverrideDrawer';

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

const opts = { shiftCardCount: 1, otScaleSetSelected: false };
const codes = (periods: ShiftPeriodInput[], o: Partial<typeof opts> & { allowedOtIndexes?: number[] } = {}) =>
  validateShiftPeriods(periods, { ...opts, ...o }).map((i) => i.code);

describe('validateShiftPeriods — giống TaShift.Apply ở backend', () => {
  it('ca hành chính 08–12, nghỉ 12–13, 13–17 hợp lệ; giờ chuẩn 8 giờ', () => {
    const periods = [p(480, 720), p(720, 780, { isWorking: false, useForCardCount: false, isRequired: false }), p(780, 1020)];
    expect(codes(periods)).toEqual([]);
    expect(computeTheoryMinutes(periods)).toBe(480);
  });

  it('ca đêm 22:00 → 06:00 (+1) hợp lệ', () => {
    expect(codes([p(1320, 1800)])).toEqual([]);
  });

  it('bắt buộc có ít nhất một khoảng', () => {
    expect(codes([])).toEqual(['TA_SHIFT_PERIODS_REQUIRED']);
  });

  it('giờ kết thúc phải sau giờ bắt đầu và không vượt 2880', () => {
    expect(codes([p(1020, 480)])).toContain('TA_INVALID_PERIOD_RANGE');
    expect(codes([p(2000, 2900)])).toContain('TA_INVALID_PERIOD_RANGE');
    expect(codes([p(Number.NaN, 600)])).toContain('TA_INVALID_PERIOD_RANGE');
  });

  it('phát hiện chồng lấn bất kể thứ tự nhập, lỗi gắn vào khoảng bắt đầu sau', () => {
    const issues = validateShiftPeriods([p(700, 900), p(480, 720)], opts);
    const overlap = issues.find((i) => i.code === 'TA_PERIOD_OVERLAP');
    expect(overlap?.index).toBe(0);
    // Tiếp giáp (kết thúc = bắt đầu) không phải chồng lấn
    expect(codes([p(480, 720), p(720, 1020)])).toEqual([]);
  });

  it('khoảng nghỉ không được tính công / bắt buộc / OT', () => {
    expect(codes([p(480, 1020), p(1020, 1080, { isWorking: false, useForCardCount: true, isRequired: false })])).toContain('TA_BREAK_PERIOD_FLAGS');
    expect(codes([p(480, 1020), p(1020, 1080, { isWorking: false, useForCardCount: false, isRequired: false, otIndex: 1 })], { otScaleSetSelected: true })).toContain(
      'TA_BREAK_PERIOD_FLAGS'
    );
  });

  it('khoảng OT: không tính công chuẩn, phải có bộ hệ số OT, mức OT phải có trong bộ', () => {
    const ot = p(1080, 1200, { useForCardCount: false, isRequired: false, otIndex: 2 });
    expect(codes([p(480, 1020), ot])).toContain('TA_OT_SCALE_REQUIRED');
    expect(codes([p(480, 1020), ot], { otScaleSetSelected: true, allowedOtIndexes: [1] })).toContain('OT_INDEX_NOT_IN_SCALE');
    expect(codes([p(480, 1020), ot], { otScaleSetSelected: true, allowedOtIndexes: [1, 2] })).toEqual([]);
    expect(codes([p(480, 1020), { ...ot, useForCardCount: true }], { otScaleSetSelected: true })).toContain('TA_OT_PERIOD_FLAGS');
    expect(codes([p(480, 1020, { autoApproveOt: true })])).toContain('TA_AUTO_OT_WITHOUT_INDEX');
    // Giờ chuẩn không tính khoảng OT
    expect(computeTheoryMinutes([p(480, 1020), ot])).toBe(540);
  });

  it('ca có công cần ít nhất một khoảng làm việc thường; ca 0 công thì không', () => {
    const onlyOt = [p(1080, 1200, { useForCardCount: false, isRequired: false, otIndex: 1 })];
    expect(codes(onlyOt, { otScaleSetSelected: true })).toContain('TA_SHIFT_NO_WORKING_PERIOD');
    expect(codes(onlyOt, { otScaleSetSelected: true, shiftCardCount: 0 })).toEqual([]);
  });

  it('toPeriodPayload sắp theo giờ bắt đầu và đánh seq từ 1', () => {
    const payload = toPeriodPayload([p(780, 1020), p(480, 720)]);
    expect(payload.map((x) => [x.seq, x.startOffsetMinutes])).toEqual([
      [1, 480],
      [2, 780],
    ]);
  });
});

describe('dòng form khoảng ca ⇄ offset', () => {
  it('"hôm sau" cộng 1440 phút; khoảng nghỉ không giữ cờ tính công', () => {
    const input = rowToPeriodInput(newPeriodRow({ startTime: '22:00', endTime: '06:00', endNextDay: true }));
    expect([input.startOffsetMinutes, input.endOffsetMinutes]).toEqual([1320, 1800]);
    const brk = rowToPeriodInput(newPeriodRow({ isWorking: false, useForCardCount: true, isRequired: true }));
    expect(brk.useForCardCount).toBe(false);
    expect(brk.isRequired).toBe(false);
  });

  it('periodToRow tách offset > 1440 thành giờ + hôm sau', () => {
    const row = periodToRow({ seq: 1, startOffsetMinutes: 1320, endOffsetMinutes: 1830, isWorking: true, useForCardCount: true, isRequired: true, otIndex: 0, autoApproveOt: false });
    expect(row).toMatchObject({ startTime: '22:00', startNextDay: false, endTime: '06:30', endNextDay: true, otIndex: '0' });
  });
});

describe('kiểm tra bậc quy công / mức OT / số ngày đổi ca', () => {
  it('bậc quy công phải tăng dần', () => {
    expect(validateThresholds([])).toMatch(/ít nhất một bậc/);
    expect(validateThresholds([{ minMinutes: 240, cardCount: 0.5 }, { minMinutes: 480, cardCount: 1 }])).toBeNull();
    expect(validateThresholds([{ minMinutes: 480, cardCount: 1 }, { minMinutes: 240, cardCount: 0.5 }])).toMatch(/tăng dần/);
    expect(validateThresholds([{ minMinutes: 0, cardCount: 1 }])).toMatch(/1 – 1440/);
  });

  it('mức OT: không trùng mức, không trùng loại ngày × ngày/đêm', () => {
    const line = (otIndex: string, dayType: string, isNight: boolean) => ({ otIndex, name: `OT${otIndex}`, dayType, isNight, ratePercent: 150 });
    expect(validateOtLines([line('1', 'Workday', false), line('2', 'Workday', true)])).toBeNull();
    expect(validateOtLines([line('1', 'Workday', false), line('1', 'Weekend', false)])).toMatch(/hơn một lần/);
    expect(validateOtLines([line('1', 'Workday', false), line('2', 'Workday', false)])).toMatch(/tổ hợp/);
    expect(validateOtLines([{ ...line('1', 'Workday', false), ratePercent: 0 }])).toMatch(/hệ số/);
  });

  it('countAffectedDays chỉ đếm các thứ được chọn', () => {
    // 01/12/2026 là Thứ 3; 01–14/12 có 2 Thứ 2 (07, 14) và 2 Chủ nhật (06, 13)
    expect(countAffectedDays('2026-12-01', '2026-12-14', [])).toBe(14);
    expect(countAffectedDays('2026-12-01', '2026-12-14', [1, 7])).toBe(4);
  });
});
