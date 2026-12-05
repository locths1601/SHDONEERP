import { describe, expect, it } from 'vitest';
import type { TaRosterDay, TaRosterRequest } from '../types';
import {
  ROSTER_MODE_OPTIONS,
  formatHoursShort,
  groupRosterRequests,
  parseRosterMode,
  resolveRosterMode,
  rosterDayHours,
  rosterDayMarkers,
  rosterRequestKey,
} from '../utils/rosterOverlay';

const day = (over: Partial<TaRosterDay> = {}): TaRosterDay => ({
  workDate: '2026-12-01T00:00:00',
  isoDayOfWeek: 2,
  hasEmployment: true,
  source: 'OrgUnit',
  requiredOneShift: true,
  shiftCode: 'HC',
  isCompensatoryWorkingDay: false,
  dayType: 'Workday',
  requiredMinutes: 480,
  ...over,
});

const req = (over: Partial<TaRosterRequest> = {}): TaRosterRequest => ({
  requestType: 'Leave',
  requestId: 'r1',
  employeeId: 'e1',
  workDate: '2026-12-01T00:00:00',
  status: 'Approved',
  startAt: null,
  endAt: null,
  minutes: 0,
  rowVersionBase64: null,
  canDecide: false,
  decideRoute: null,
  detailScope: null,
  unit: null,
  halfDaySession: null,
  payType: null,
  leaveTypeName: null,
  mode: null,
  compensation: null,
  lateInMinutes: null,
  earlyOutMinutes: null,
  missionKind: null,
  ...over,
});

describe('rosterOverlay — chế độ xem', () => {
  it('5 chế độ, nhãn đầy đủ và nhãn ngắn', () => {
    expect(ROSTER_MODE_OPTIONS.map((o) => [o.value, o.label, o.shortLabel])).toEqual([
      ['overview', 'Lịch tổng hợp', 'Tổng hợp'],
      ['shifts', 'Bảng phân ca', 'Phân ca'],
      ['leave', 'Ca & Phép & Công tác', 'Ca & Phép'],
      ['ot', 'Lịch tăng ca', 'Tăng ca'],
      ['hours', 'Giờ làm việc', 'Giờ làm'],
    ]);
  });

  it('parseRosterMode chỉ nhận giá trị hợp lệ', () => {
    expect(parseRosterMode('ot')).toBe('ot');
    expect(parseRosterMode('foo')).toBeNull();
    expect(parseRosterMode(null)).toBeNull();
    expect(parseRosterMode(undefined)).toBeNull();
  });

  it('resolveRosterMode: URL → đã nhớ → overview; đọc bộ nhớ lỗi coi như chưa nhớ', () => {
    expect(resolveRosterMode('hours', () => 'ot')).toBe('hours');
    expect(resolveRosterMode(null, () => 'ot')).toBe('ot');
    expect(resolveRosterMode('foo', () => 'leave')).toBe('leave');
    expect(resolveRosterMode(null, () => 'rác')).toBe('overview');
    expect(resolveRosterMode(null, () => null)).toBe('overview');
    expect(
      resolveRosterMode(null, () => {
        throw new Error('blocked');
      })
    ).toBe('overview');
  });
});

describe('rosterOverlay — gom đơn theo ô', () => {
  it('khoá (nhân viên, ngày) bỏ phần giờ và không phân biệt hoa thường', () => {
    expect(rosterRequestKey('E1', '2026-12-01T00:00:00')).toBe(rosterRequestKey('e1', '2026-12-01'));
    const map = groupRosterRequests([req({ requestId: 'a' }), req({ requestId: 'b', requestType: 'Ot' }), req({ requestId: 'c', workDate: '2026-12-02T00:00:00' })]);
    expect(map.get(rosterRequestKey('e1', '2026-12-01'))?.map((r) => r.requestId)).toEqual(['a', 'b']);
    expect(map.get(rosterRequestKey('e1', '2026-12-02'))?.map((r) => r.requestId)).toEqual(['c']);
  });
});

describe('rosterOverlay — giờ làm việc', () => {
  it('formatHoursShort', () => {
    expect(formatHoursShort(480)).toBe('8h');
    expect(formatHoursShort(450)).toBe('7h30');
    expect(formatHoursShort(0)).toBe('0h');
    expect(formatHoursShort(125)).toBe('2h05');
  });

  it('giờ kế hoạch = chuẩn − phép đã duyệt; có thể mất = MIN(kế hoạch, phép chờ duyệt)', () => {
    const requests = [
      req({ unit: 'HalfDay', halfDaySession: 'AM', minutes: 240 }),
      req({ requestId: 'r2', status: 'Submitted', unit: 'Hour', minutes: 120 }),
      // Công tác, OT, trễ / sớm không trừ, không cộng.
      req({ requestId: 'r3', requestType: 'Mission', minutes: 480 }),
      req({ requestId: 'r4', requestType: 'Ot', minutes: 120 }),
    ];
    expect(rosterDayHours(day(), requests)).toEqual({ plannedMinutes: 240, atRiskMinutes: 120, isHoliday: false });
  });

  it('phép đã duyệt vượt giờ chuẩn → 0; chờ duyệt vượt kế hoạch → chỉ mất phần còn lại', () => {
    expect(rosterDayHours(day(), [req({ unit: 'Day', minutes: 600 })])).toEqual({ plannedMinutes: 0, atRiskMinutes: 0, isHoliday: false });
    expect(rosterDayHours(day(), [req({ unit: 'HalfDay', minutes: 240 }), req({ requestId: 'p', status: 'Submitted', unit: 'Day', minutes: 480 })])).toEqual({
      plannedMinutes: 240,
      atRiskMinutes: 240,
      isHoliday: false,
    });
  });

  it('ngày lễ → 0 giờ kế hoạch dù có giờ chuẩn; ngày không bắt buộc → 0', () => {
    expect(rosterDayHours(day({ dayType: 'Holiday' }), [req({ status: 'Submitted', minutes: 240 })])).toEqual({ plannedMinutes: 0, atRiskMinutes: 0, isHoliday: true });
    expect(rosterDayHours(day({ requiredMinutes: 0, dayType: 'Weekend' }), [req({ status: 'Submitted', minutes: 0 })])).toEqual({
      plannedMinutes: 0,
      atRiskMinutes: 0,
      isHoliday: false,
    });
  });
});

describe('rosterOverlay — dấu hiệu trong ô', () => {
  const mixed = [
    req({ requestId: 'le', requestType: 'LateEarly', status: 'Approved', lateInMinutes: 15 }),
    req({ requestId: 'ot', requestType: 'Ot', status: 'Submitted', minutes: 120, compensation: 'CompOff' }),
    req({ requestId: 'm', requestType: 'Mission', status: 'Approved', minutes: 480 }),
    req({ requestId: 'l', requestType: 'Leave', status: 'Approved', unit: 'HalfDay', halfDaySession: 'PM', minutes: 240, leaveTypeName: 'Phép năm' }),
  ];

  it('tổng hợp: Phép → Công tác → OT → Trễ/sớm, tối đa 3, còn lại +N', () => {
    const { markers, overflow } = rosterDayMarkers(mixed, 'overview');
    expect(markers.map((m) => m.kind)).toEqual(['Leave', 'Mission', 'Ot']);
    expect(markers.map((m) => m.label)).toEqual(['Phép PM', 'CT', 'OT 2h']);
    expect(overflow).toBe(1);
    expect(markers[0].pending).toBe(false);
    expect(markers[2].pending).toBe(true);
    // Tên loại phép chỉ nằm trong tooltip, không trên nhãn.
    expect(markers[0].label).not.toContain('Phép năm');
    expect(markers[0].title).toContain('Phép năm');
    expect(markers[0].title).toContain('Đã duyệt');
    expect(markers[2].title).toContain('Chờ duyệt');
  });

  it('không được xem loại phép → tooltip ghi "Nghỉ phép"', () => {
    const { markers } = rosterDayMarkers([req({ unit: 'Day', minutes: 480 })], 'overview');
    expect(markers[0].title).toContain('Nghỉ phép');
  });

  it('chế độ Ca & Phép bỏ OT, trễ / sớm; Lịch tăng ca chỉ giữ OT; Bảng phân ca không có dấu hiệu', () => {
    expect(rosterDayMarkers(mixed, 'leave').markers.map((m) => m.kind)).toEqual(['Leave', 'Mission']);
    expect(rosterDayMarkers(mixed, 'leave').overflow).toBe(0);
    expect(rosterDayMarkers(mixed, 'ot').markers.map((m) => m.kind)).toEqual(['Ot']);
    expect(rosterDayMarkers(mixed, 'shifts')).toEqual({ markers: [], overflow: 0 });
  });
});
