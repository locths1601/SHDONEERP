import { describe, expect, it } from 'vitest';
import {
  addRange,
  buildCalendarRequest,
  calendarErrorMessage,
  calendarToForm,
  copyDayTo,
  EMPTY_CALENDAR,
  formatDuration,
  formatInTimeZone,
  holidaysOfYear,
  holidayYears,
  localToUtcIso,
  normalizeCalendarCode,
  nowLocalInTimeZone,
  PRESET_MON_SAT_8_18,
  rangesOfDay,
  summarizeWeek,
  validateCalendar,
  validateHours,
  validateNewHoliday,
  validatePreviewMinutes,
  weekdayOfDate,
  weeklyMinutes,
} from '../helpers';
import type { BusinessCalendarDto, BusinessCalendarHolidayDto } from '../types';

const VN = 'SE Asia Standard Time';
const KR = 'Korea Standard Time';

describe('múi giờ', () => {
  it('giờ địa phương của lịch → UTC', () => {
    expect(localToUtcIso('2026-12-01T08:00', VN)).toBe('2026-12-01T01:00:00.000Z');
    expect(localToUtcIso('2026-12-01T08:00', KR)).toBe('2026-11-30T23:00:00.000Z');
    expect(localToUtcIso('', VN)).toBeNull();
  });

  it('UTC (có / không Z) → dd/MM/yyyy HH:mm theo lịch + thứ', () => {
    expect(formatInTimeZone('2026-12-01T01:00:00Z', VN)).toEqual({ text: '01/12/2026 08:00', weekday: 'Thứ ba' });
    expect(formatInTimeZone('2026-11-30T23:00:00', KR)).toEqual({ text: '01/12/2026 08:00', weekday: 'Thứ ba' });
    expect(formatInTimeZone(null, VN).text).toBe('—');
  });

  it('bây giờ theo múi giờ lịch', () => {
    expect(nowLocalInTimeZone(VN, new Date('2026-12-01T17:30:00Z'))).toBe('2026-12-02T00:30');
  });
});

describe('giờ làm việc', () => {
  it('mẫu 08:00–18:00 T2–T7 = 60 giờ, CN nghỉ', () => {
    expect(weeklyMinutes(PRESET_MON_SAT_8_18)).toBe(60 * 60);
    expect(rangesOfDay(PRESET_MON_SAT_8_18, 0)).toEqual([]);
    expect(summarizeWeek(PRESET_MON_SAT_8_18)).toBe('T2–T7 08:00–18:00');
  });

  it('tóm tắt gom ngày liền nhau cùng khung', () => {
    const h = [
      ...[1, 2, 3, 4, 5].flatMap((d) => [
        { dayOfWeek: d, start: '08:00', end: '12:00' },
        { dayOfWeek: d, start: '13:30', end: '17:30' },
      ]),
      { dayOfWeek: 6, start: '08:00', end: '12:00' },
    ];
    expect(summarizeWeek(h)).toBe('T2–T6 08:00–12:00, 13:30–17:30; T7 08:00–12:00');
    expect(summarizeWeek([])).toBe('Chưa có giờ làm việc');
  });

  it('thêm khoảng: ngày trống → 08:00–18:00; ngày có → nối sau khoảng cuối', () => {
    expect(rangesOfDay(addRange([], 0), 0)).toEqual([{ dayOfWeek: 0, start: '08:00', end: '18:00' }]);
    const h = addRange([{ dayOfWeek: 1, start: '08:00', end: '12:00' }], 1);
    expect(rangesOfDay(h, 1)[1]).toEqual({ dayOfWeek: 1, start: '13:00', end: '17:00' });
    const late = addRange([{ dayOfWeek: 1, start: '08:00', end: '23:00' }], 1);
    expect(rangesOfDay(late, 1)[1]).toEqual({ dayOfWeek: 1, start: '23:00', end: '23:59' });
  });

  it('chép giờ T2 sang ngày khác thay khoảng cũ', () => {
    const h = copyDayTo(
      [
        { dayOfWeek: 1, start: '07:00', end: '11:00' },
        { dayOfWeek: 2, start: '09:00', end: '10:00' },
      ],
      1,
      [2, 3]
    );
    expect(rangesOfDay(h, 2)).toEqual([{ dayOfWeek: 2, start: '07:00', end: '11:00' }]);
    expect(rangesOfDay(h, 3)).toEqual([{ dayOfWeek: 3, start: '07:00', end: '11:00' }]);
    expect(rangesOfDay(h, 1)).toHaveLength(1);
  });

  it('báo lỗi khoảng sai và chồng lấn theo ngày', () => {
    expect(validateHours(PRESET_MON_SAT_8_18)).toEqual({});
    expect(validateHours([])._).toBeTruthy();
    const e = validateHours([
      { dayOfWeek: 1, start: '08:00', end: '12:00' },
      { dayOfWeek: 1, start: '11:00', end: '14:00' },
      { dayOfWeek: 2, start: '18:00', end: '08:00' },
      { dayOfWeek: 3, start: '8h', end: '12:00' },
    ]);
    expect(e['1:1']).toMatch(/Chồng lấn/);
    expect(e['2:0']).toMatch(/sau giờ bắt đầu/);
    expect(e['3:0']).toMatch(/HH:mm/);
    expect(e['1:0']).toBeUndefined();
  });
});

describe('ngày nghỉ', () => {
  const list: BusinessCalendarHolidayDto[] = [
    { id: 'a', date: '2026-09-02T00:00:00', name: 'Quốc khánh', isWorkingDay: false },
    { id: 'b', date: '2026-01-01', name: 'Tết Dương lịch', isWorkingDay: false },
    { id: 'c', date: '2025-04-30', name: 'Giải phóng', isWorkingDay: false },
  ];

  it('lọc theo năm, sắp theo ngày; danh sách năm gồm năm nay + năm sau', () => {
    expect(holidaysOfYear(list, 2026).map((h) => h.id)).toEqual(['b', 'a']);
    expect(holidayYears(list, 2026)).toEqual([2025, 2026, 2027]);
  });

  it('kiểm ngày mới: thiếu ngày / tên / trùng ngày', () => {
    expect(validateNewHoliday(list, { date: '', name: 'x' })).toMatch(/Chọn ngày/);
    expect(validateNewHoliday(list, { date: '2026-04-30', name: ' ' })).toMatch(/tên/);
    expect(validateNewHoliday(list, { date: '2026-09-02', name: 'Trùng' })).toMatch(/02\/09\/2026/);
    expect(validateNewHoliday(list, { date: '2026-04-30', name: 'Giải phóng' })).toBeNull();
  });

  it('thứ của một ngày', () => {
    expect(weekdayOfDate('2026-12-06')).toBe('CN');
    expect(weekdayOfDate('2026-12-07')).toBe('T2');
  });
});

describe('form lịch', () => {
  const dto: BusinessCalendarDto = {
    id: 'cal1',
    code: 'VN_STD',
    name: 'Việt Nam',
    timeZoneId: VN,
    legalEntityId: null,
    isDefault: true,
    isActive: true,
    holidayCount: 1,
    assignmentCount: 1,
    weeklySummary: 'T2–T7 08:00–18:00',
    rowVersion: 'rv',
    hours: [
      { dayOfWeek: 0, start: '09:00:00', end: '12:00:00' },
      { dayOfWeek: 1, start: '08:00', end: '18:00' },
    ],
    holidays: [{ id: 'h1', date: '2026-01-01T00:00:00', name: ' Tết ', isWorkingDay: false }],
    assignments: [{ id: 'a1', scopeType: 'Branch', scopeId: 'b1', scopeName: 'Hà Nội' }],
  };

  it('DTO → form: cắt giây, ngày chỉ phần date, T2 trước CN', () => {
    const f = calendarToForm(dto);
    expect(f.hours[0]).toEqual({ dayOfWeek: 1, start: '08:00', end: '18:00' });
    expect(f.hours[1]).toEqual({ dayOfWeek: 0, start: '09:00', end: '12:00' });
    expect(f.holidays[0].date).toBe('2026-01-01');
    expect(f.legalEntityId).toBe('');
  });

  it('payload: pháp nhân trống → null, tên ngày nghỉ trim, rowVersion chỉ khi sửa', () => {
    const f = calendarToForm(dto);
    const upd = buildCalendarRequest(f, 'rv');
    expect(upd.legalEntityId).toBeNull();
    expect(upd.holidays[0]).toEqual({ id: 'h1', date: '2026-01-01', name: 'Tết', isWorkingDay: false });
    expect(upd.rowVersion).toBe('rv');
    expect(buildCalendarRequest(f)).not.toHaveProperty('rowVersion');
  });

  it('kiểm form: mã, tên, giờ', () => {
    expect(validateCalendar({ ...EMPTY_CALENDAR, code: 'VN_STD', name: 'VN' })).toEqual({});
    const e = validateCalendar({ ...EMPTY_CALENDAR, code: '1AB', name: '', hours: [{ dayOfWeek: 1, start: '10:00', end: '09:00' }] });
    expect(Object.keys(e).sort()).toEqual(['code', 'hours', 'name']);
  });

  it('chuẩn hoá mã', () => {
    expect(normalizeCalendarCode('lịch hàn-quốc')).toBe('LICH_HAN_QUOC');
  });
});

describe('thử tính hạn & lỗi', () => {
  it('thời lượng & số phút', () => {
    expect(formatDuration(150)).toBe('2 giờ 30 phút');
    expect(formatDuration(60)).toBe('1 giờ');
    expect(formatDuration(0)).toBe('0 phút');
    expect(validatePreviewMinutes('240')).toBeNull();
    expect(validatePreviewMinutes('')).toBeTruthy();
    expect(validatePreviewMinutes('1.5')).toBeTruthy();
    expect(validatePreviewMinutes('90000')).toBeTruthy();
  });

  it('thông điệp lỗi', () => {
    expect(calendarErrorMessage({ code: 'DUPLICATE_CODE', message: 'Mã lịch VN đã tồn tại.' })).toBe('Mã lịch VN đã tồn tại.');
    expect(calendarErrorMessage({ code: 'VALIDATION_ERROR', message: 'Giờ chồng lấn' })).toBe('Giờ chồng lấn');
    expect(calendarErrorMessage({ status: 403 })).toMatch(/system.calendar.manage/);
    expect(calendarErrorMessage({ code: 'CONCURRENCY_CONFLICT' })).toMatch(/người khác/);
  });
});
