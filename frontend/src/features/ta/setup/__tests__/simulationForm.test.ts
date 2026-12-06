import { describe, expect, it } from 'vitest';
import type { TaShift, TaShiftSimulationRequest } from '../types';
import {
  defaultSimulationValues,
  formatSimMinutes,
  fromMinutes,
  serverFieldPath,
  simulationSchema,
  toMinutes,
  toSimulationRequest,
} from '../utils/simulationForm';

const shift = (over: Partial<TaShift> = {}): TaShift => ({
  id: 's1',
  legalEntityId: null,
  code: 'CA_DEM',
  name: 'Ca đêm',
  isActive: true,
  createdAtUtc: '2026-12-01T00:00:00Z',
  rowVersionBase64: 'rv-1',
  shiftCardCount: 1,
  theoryNonOtMinutes: 480,
  isAttendanceExempt: false,
  startOffsetMinutes: 1320,
  endOffsetMinutes: 1800,
  periods: [
    { seq: 1, startOffsetMinutes: 1320, endOffsetMinutes: 1800, isWorking: true, useForCardCount: true, isRequired: true, otIndex: 0, autoApproveOt: false },
  ],
  ...over,
});

const valid = (over: Partial<TaShiftSimulationRequest> = {}): TaShiftSimulationRequest => ({
  ...defaultSimulationValues(shift(), 'le1'),
  ...over,
});

const issuePaths = (input: unknown) => {
  const r = simulationSchema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => i.path.join('.'));
};

describe('simulationForm — giờ ↔ phút', () => {
  it('toMinutes cộng 1440 khi "hôm sau"', () => {
    expect(toMinutes('06:10', true)).toBe(1810);
    expect(toMinutes('08:12', false)).toBe(492);
    expect(Number.isNaN(toMinutes('8h', false))).toBe(true);
  });

  it('fromMinutes tách lại giờ + cờ hôm sau', () => {
    expect(fromMinutes(1810)).toEqual({ hhmm: '06:10', nextDay: true });
    expect(fromMinutes(492)).toEqual({ hhmm: '08:12', nextDay: false });
    expect(fromMinutes(1440)).toEqual({ hhmm: '00:00', nextDay: true });
  });

  it('formatSimMinutes: 2h, 2h15, 12\', 0', () => {
    expect(formatSimMinutes(120)).toBe('2h');
    expect(formatSimMinutes(135)).toBe('2h15');
    expect(formatSimMinutes(228)).toBe('3h48');
    expect(formatSimMinutes(12)).toBe("12'");
    expect(formatSimMinutes(0)).toBe('0');
  });
});

describe('simulationForm — giá trị mặc định', () => {
  it('ca 22:00–06:00 → một cặp vào / ra đúng giờ ca, ngày làm bắt buộc', () => {
    const v = defaultSimulationValues(shift(), 'le1');
    expect(v.punches.map((p) => p.minute)).toEqual([1320, 1800]);
    expect(v.dayKind).toBe('Required');
    expect(v.legalEntityId).toBe('le1');
    expect(v.leaves).toEqual([]);
    expect(v.missions).toEqual([]);
    expect(v.ots).toEqual([]);
  });

  it('ca thiếu giờ ca → lấy mốc sớm nhất / muộn nhất của các khoảng', () => {
    const v = defaultSimulationValues(
      shift({
        startOffsetMinutes: null,
        endOffsetMinutes: null,
        periods: [
          { seq: 2, startOffsetMinutes: 780, endOffsetMinutes: 1020, isWorking: true, useForCardCount: true, isRequired: true, otIndex: 0, autoApproveOt: false },
          { seq: 1, startOffsetMinutes: 480, endOffsetMinutes: 720, isWorking: true, useForCardCount: true, isRequired: true, otIndex: 0, autoApproveOt: false },
        ],
      }),
      'le1'
    );
    expect(v.punches.map((p) => p.minute)).toEqual([480, 1020]);
  });
});

describe('simulationSchema — cùng quy tắc với backend (Task 3)', () => {
  it('nhận giá trị mặc định', () => {
    expect(simulationSchema.safeParse(valid()).success).toBe(true);
  });

  it('từ chối phút 2881 và loại ngày lạ', () => {
    expect(issuePaths(valid({ punches: [{ minute: 2881, outOfZone: false }] }))).toContain('punches.0.minute');
    expect(issuePaths(valid({ dayKind: 'Weekend' as never }))).toContain('dayKind');
  });

  it('nghỉ nửa ngày bắt buộc buổi; buổi khác AM/PM bị từ chối ở mọi đơn vị', () => {
    const halfDay = { leaveTypeId: 'lt1', unit: 'HalfDay' as const, halfDaySession: null, startMinute: null, endMinute: null };
    expect(issuePaths(valid({ leaves: [halfDay] }))).toContain('leaves.0.halfDaySession');
    expect(simulationSchema.safeParse(valid({ leaves: [{ ...halfDay, halfDaySession: 'PM' }] })).success).toBe(true);
    expect(issuePaths(valid({ leaves: [{ ...halfDay, unit: 'Day', halfDaySession: 'X' as never }] }))).toContain('leaves.0.halfDaySession');
  });

  it('nghỉ theo giờ cần bắt đầu < kết thúc (lỗi ở giờ kết thúc)', () => {
    const hour = { leaveTypeId: 'lt1', unit: 'Hour' as const, halfDaySession: null, startMinute: 600, endMinute: 600 };
    expect(issuePaths(valid({ leaves: [hour] }))).toContain('leaves.0.endMinute');
  });

  it('OT khoảng giờ cần bắt đầu < kết thúc; theo số giờ cần ít nhất một số > 0 và mỗi số ≤ 24', () => {
    const range = { mode: 'TimeRange' as const, startMinute: 1200, endMinute: 1080, beforeHours: null, centerHours: null, afterHours: null, compensation: 'Pay' as const };
    expect(issuePaths(valid({ ots: [range] }))).toContain('ots.0.endMinute');
    const byHour = { ...range, mode: 'ByHour' as const, startMinute: null, endMinute: null };
    expect(issuePaths(valid({ ots: [byHour] }))).toContain('ots.0');
    expect(issuePaths(valid({ ots: [{ ...byHour, afterHours: 25 }] }))).toContain('ots.0.afterHours');
    expect(simulationSchema.safeParse(valid({ ots: [{ ...byHour, afterHours: 2 }] })).success).toBe(true);
  });

  it('phút trễ / sớm tối đa 1440 (cùng thông báo với máy chủ)', () => {
    expect(simulationSchema.safeParse(valid({ lateEarly: { lateInMinutes: 1440, earlyOutMinutes: 1440 } })).success).toBe(true);
    const late = simulationSchema.safeParse(valid({ lateEarly: { lateInMinutes: 1441, earlyOutMinutes: 0 } }));
    expect(late.success).toBe(false);
    expect(late.error?.issues.find((i) => i.path.join('.') === 'lateEarly.lateInMinutes')?.message).toBe('Tối đa 1440 phút.');
    expect(issuePaths(valid({ lateEarly: { lateInMinutes: 0, earlyOutMinutes: 2_147_483_647 } }))).toContain('lateEarly.earlyOutMinutes');
  });

  it('công tác theo giờ / nửa ngày cần khoảng giờ', () => {
    const mission = { unit: 'Hour' as const, halfDaySession: null, startMinute: null, endMinute: null };
    expect(issuePaths(valid({ missions: [mission] }))).toEqual(expect.arrayContaining(['missions.0.startMinute']));
    expect(simulationSchema.safeParse(valid({ missions: [{ ...mission, unit: 'Day' }] })).success).toBe(true);
  });

  it('giới hạn số dòng: 10 lần chấm, 3 nghỉ, 2 công tác, 3 OT', () => {
    const punches = Array.from({ length: 11 }, (_, i) => ({ minute: 480 + i, outOfZone: false }));
    expect(issuePaths(valid({ punches }))).toContain('punches');
    const missions = Array.from({ length: 3 }, () => ({ unit: 'Day' as const, halfDaySession: null, startMinute: null, endMinute: null }));
    expect(issuePaths(valid({ missions }))).toContain('missions');
  });
});

describe('simulationForm — thân yêu cầu & lỗi máy chủ', () => {
  it('bỏ đơn trễ / sớm khi cả hai bằng 0', () => {
    expect(toSimulationRequest(valid()).lateEarly).toBeNull();
    expect(toSimulationRequest(valid({ lateEarly: { lateInMinutes: 15, earlyOutMinutes: 0 } })).lateEarly).toEqual({ lateInMinutes: 15, earlyOutMinutes: 0 });
  });

  it('đường dẫn trường của máy chủ → tên trường của form', () => {
    expect(serverFieldPath('punches[1].minute')).toBe('punches.1.minute');
    expect(serverFieldPath('leaves[0].halfDaySession')).toBe('leaves.0.halfDaySession');
    expect(serverFieldPath('ots[2]')).toBe('ots.2');
    expect(serverFieldPath('lateEarly.lateInMinutes')).toBe('lateEarly.lateInMinutes');
  });
});
