import { describe, expect, it } from 'vitest';
import type { MyTaAttendance, MyTaAttendanceDay, MyTaAttendanceLog } from '../types';
import { buildMyAttendanceRows, checkInAvailability, logClock, myAttendanceQuery, readMyAttendanceMonth } from '../utils/myAttendance';

const day = (workDate: string, over: Partial<MyTaAttendanceDay> = {}): MyTaAttendanceDay => ({
  workDate: `${workDate}T00:00:00`,
  hasEmployment: true,
  dayType: 'Workday',
  shiftCode: 'HC',
  shiftName: 'Hành chính',
  startOffsetMinutes: 480,
  endOffsetMinutes: 1050,
  holidayName: null,
  isCompensatoryWorkingDay: false,
  isCalculated: false,
  calculationStatus: null,
  firstIn: null,
  lastOut: null,
  recognizedCardCount: null,
  lateMinutes: null,
  earlyMinutes: null,
  ...over,
});

const log = (logTime: string, over: Partial<MyTaAttendanceLog> = {}): MyTaAttendanceLog => ({
  id: logTime,
  logTime,
  source: 'Web',
  status: 'Active',
  isOutOfZone: false,
  deviceName: null,
  voidReason: null,
  ...over,
});

const data = (over: Partial<MyTaAttendance> = {}): MyTaAttendance => ({
  today: '2026-12-02',
  now: '2026-12-02T08:15:00',
  fromDate: '2026-12-01',
  toDate: '2026-12-03',
  employee: {
    employeeId: 'e1', employeeCode: 'NV001', employeeName: 'Nguyễn Văn An', legalEntityId: 'le1', legalEntityName: 'SHD',
    hasProfile: true, webCheckInAllowed: true, isAttendanceExempt: false,
  },
  days: [day('2026-12-01'), day('2026-12-02'), day('2026-12-03')],
  logs: [],
  ...over,
});

describe('tháng đang xem của "Công của tôi"', () => {
  it('chỉ nhận "yyyy-MM" hợp lệ; còn lại = tháng hiện tại (máy chủ tự chọn)', () => {
    expect(readMyAttendanceMonth('2026-11')).toBe('2026-11');
    expect(readMyAttendanceMonth('2026-13')).toBeNull();
    expect(readMyAttendanceMonth('11/2026')).toBeNull();
    expect(readMyAttendanceMonth(null)).toBeNull();
  });

  it('tháng → khoảng ngày gửi API; không có tháng → không gửi ngày nào', () => {
    expect(myAttendanceQuery('2026-02')).toEqual({ fromDate: '2026-02-01', toDate: '2026-02-28' });
    expect(myAttendanceQuery(null)).toEqual({});
  });
});

describe('dòng của lưới "Công của tôi"', () => {
  it('mỗi ngày một dòng, gắn đúng log của ngày đó (theo chuỗi giờ, không qua Date), đánh dấu hôm nay và ngày chưa tới', () => {
    const rows = buildMyAttendanceRows(
      data({ logs: [log('2026-12-01T23:59:00'), log('2026-12-02T00:00:00'), log('2026-12-02T08:03:00', { status: 'Voided', voidReason: 'Nhầm' })] })
    );

    expect(rows.map((r) => r.id)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
    expect(rows.map((r) => r.logs.map((l) => logClock(l.logTime)))).toEqual([['23:59'], ['00:00', '08:03'], []]);
    expect(rows.map((r) => r.isToday)).toEqual([false, true, false]);
    expect(rows.map((r) => r.isFuture)).toEqual([false, false, true]);
  });

  it('không có nhân viên → không dòng nào', () => {
    expect(buildMyAttendanceRows(data({ employee: null, days: [] }))).toEqual([]);
    expect(buildMyAttendanceRows(undefined)).toEqual([]);
  });
});

describe('nút chấm công', () => {
  it('bật khi hồ sơ cho phép chấm web', () => {
    expect(checkInAvailability(data())).toEqual({ allowed: true, reason: null });
  });

  it('tắt kèm lý do rõ ràng khi chưa gắn hồ sơ nhân sự, chưa có hồ sơ chấm công hoặc chưa được bật chấm web', () => {
    expect(checkInAvailability(data({ employee: null }))).toEqual({
      allowed: false,
      reason: 'Tài khoản của bạn chưa được gắn với hồ sơ nhân sự. Hãy liên hệ Phòng Nhân sự.',
    });
    const off = { allowed: false, reason: 'Bạn chưa được phép chấm công trên web. Hãy liên hệ Phòng Nhân sự để được bật chấm công web.' };
    expect(checkInAvailability(data({ employee: { ...data().employee!, hasProfile: false, webCheckInAllowed: false } }))).toEqual(off);
    expect(checkInAvailability(data({ employee: { ...data().employee!, webCheckInAllowed: false } }))).toEqual(off);
  });

  it('chưa tải xong → tắt, không lý do', () => {
    expect(checkInAvailability(undefined)).toEqual({ allowed: false, reason: null });
  });
});

describe('giờ log', () => {
  it('"yyyy-MM-ddTHH:mm:ss" → "HH:mm"; sai → ""', () => {
    expect(logClock('2026-12-02T07:05:00')).toBe('07:05');
    expect(logClock(null)).toBe('');
  });
});
