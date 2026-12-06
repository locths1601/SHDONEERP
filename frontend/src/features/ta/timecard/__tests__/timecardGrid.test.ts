import { describe, expect, it } from 'vitest';
import type { TaTimecardGridDay, TaTimecardGridRow } from '../types';
import {
  TIMECARD_EMPLOYEE_LETTER,
  TIMECARD_TOTAL_COLUMNS,
  buildTimecardColumns,
  indexTimecardDays,
  normalizeTimecardMonth,
  timecardCellCode,
  timecardCellKind,
  timecardCellValue,
  timecardDayCellTooltip,
  timecardDayLetter,
  timecardTotalLetter,
} from '../utils/timecardGrid';

const day = (workDate: string, over: Partial<TaTimecardGridDay> = {}): TaTimecardGridDay => ({
  id: `d-${workDate}`,
  workDate,
  dayType: 'Workday',
  shiftName: 'HC',
  hasOverride: false,
  hasOverlapConflict: false,
  hasOutOfZoneLog: false,
  workingMinutes: 480,
  lateMinutes: 0,
  earlyMinutes: 0,
  otMinutes: 0,
  workingCardCount: 1,
  leavePaidCardCount: 0,
  leaveUnpaidCardCount: 0,
  leaveSocialInsuranceCardCount: 0,
  missionCardCount: 0,
  absentCardCount: 0,
  holidayCardCount: 0,
  recognizedCardCount: 1,
  ...over,
});

const NO_WORK = { workingMinutes: 0, workingCardCount: 0, recognizedCardCount: 0 };

const row = (days: TaTimecardGridDay[], over: Partial<TaTimecardGridRow> = {}): TaTimecardGridRow => ({
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  legalEntityId: 'le1',
  legalEntityName: 'SHD',
  orgUnitId: null,
  orgUnitName: 'Kế toán',
  jobTitle: null,
  dayCount: days.length,
  totalWorkingCardCount: 0,
  totalLeavePaidCardCount: 0,
  totalLeaveUnpaidCardCount: 0,
  totalLeaveSocialInsuranceCardCount: 0,
  totalMissionCardCount: 0,
  totalAbsentCardCount: 0,
  totalHolidayCardCount: 0,
  totalRecognizedCardCount: 0,
  totalLateMinutes: 0,
  totalEarlyMinutes: 0,
  totalOtMinutes: 0,
  totalOtCompOffMinutes: 0,
  totalNightMinutes: 0,
  issueDayCount: 0,
  days,
  ...over,
});

describe('tháng đang xem', () => {
  const today = new Date(2026, 11, 5);

  it('giữ tháng hợp lệ trên URL', () => {
    expect(normalizeTimecardMonth('2026-02', today)).toBe('2026-02');
  });

  it.each([null, '', '2026-13', '2026-1', 'abc', '2026-12-01'])('"%s" → tháng hiện tại', (raw) => {
    expect(normalizeTimecardMonth(raw, today)).toBe('2026-12');
  });
});

describe('cột ngày', () => {
  it('mỗi ngày của khoảng là một cột, kể cả ngày chưa có nhân viên nào được tính', () => {
    const columns = buildTimecardColumns({ from: '2026-12-01', to: '2026-12-31' }, [], '2026-12-05');
    expect(columns).toHaveLength(31);
    expect(columns[0]).toMatchObject({ date: '2026-12-01', dayNumber: 1, weekdayShort: 'T3', isWeekend: false, isToday: false, isHoliday: false });
    expect(columns[4]).toMatchObject({ date: '2026-12-05', weekdayShort: 'T7', isWeekend: true, isToday: true });
    expect(columns[4].title).toBe('Thứ 7, 05/12/2026 (hôm nay)');
  });

  it('ngày có nhân viên nghỉ lễ được đánh dấu lễ kèm tên ngày lễ', () => {
    const rows = [
      row([day('2026-12-24T00:00:00', { dayType: 'Holiday', holidayName: 'Nghỉ lễ công ty' })]),
      row([day('2026-12-24'), day('2026-12-25', { dayType: 'Holiday', holidayName: 'Giáng sinh' })], { employeeId: 'e2' }),
    ];
    const columns = buildTimecardColumns({ from: '2026-12-24', to: '2026-12-25' }, rows, '2026-12-05');
    expect(columns.map((c) => c.isHoliday)).toEqual([true, true]);
    expect(columns[0].title).toBe('Thứ 5, 24/12/2026 · Ngày lễ: Nghỉ lễ công ty');
    expect(columns[1].holidayNames).toEqual(['Giáng sinh']);
  });

  it('tra ngày của một dòng theo "yyyy-MM-dd" dù server trả kèm giờ', () => {
    const map = indexTimecardDays([day('2026-12-01T00:00:00'), day('2026-12-03')]);
    expect(map.get('2026-12-01')?.id).toBe('d-2026-12-01T00:00:00');
    expect(map.get('2026-12-02')).toBeUndefined();
    expect(map.get('2026-12-03')?.id).toBe('d-2026-12-03');
  });
});

describe('loại ô và ký hiệu trong ô', () => {
  it.each<[string, TaTimecardGridDay | undefined, string, string]>([
    ['chưa tính', undefined, 'NotCalculated', ''],
    ['đủ công', day('2026-12-01'), 'Work', '1'],
    ['nửa công', day('2026-12-01', { workingCardCount: 0.5, recognizedCardCount: 0.5 }), 'Work', '0,5'],
    ['nửa làm nửa phép: hiện công được hưởng', day('2026-12-01', { workingCardCount: 0.5, leavePaidCardCount: 0.5, recognizedCardCount: 1 }), 'Work', '1'],
    ['thiếu giờ ra', day('2026-12-01', { calculationStatus: 'MissingOut' }), 'Issue', 'TR'],
    ['thiếu giờ vào', day('2026-12-01', { calculationStatus: 'MissingIn' }), 'Issue', 'TV'],
    ['cần giải trình', day('2026-12-01', { calculationStatus: 'NeedsExplanation' }), 'Issue', 'GT'],
    ['chưa có lịch', day('2026-12-01', { ...NO_WORK, calculationStatus: 'NoSchedule' }), 'Issue', '?'],
    ['mã trạng thái mới của server', day('2026-12-01', { calculationStatus: 'SomethingNew' }), 'Issue', '!'],
    ['miễn chấm công', day('2026-12-01', { calculationStatus: 'Exempt' }), 'Exempt', '1'],
    ['miễn chấm công, ngày lễ có công lễ', day('2026-12-24', { ...NO_WORK, calculationStatus: 'Exempt', dayType: 'Holiday', holidayCardCount: 1, recognizedCardCount: 1 }), 'Holiday', 'L'],
    ['miễn chấm công, ngày không bắt buộc (không có công)', day('2026-12-06', { ...NO_WORK, calculationStatus: 'Exempt', dayType: 'Weekend' }), 'Off', '–'],
    ['công lễ', day('2026-12-24', { ...NO_WORK, dayType: 'Holiday', holidayCardCount: 1, recognizedCardCount: 1 }), 'Holiday', 'L'],
    ['lễ rơi vào ngày nghỉ (không có công lễ)', day('2026-12-26', { ...NO_WORK, dayType: 'Holiday' }), 'Holiday', 'L'],
    ['công tác cả ngày', day('2026-12-01', { ...NO_WORK, missionCardCount: 1, recognizedCardCount: 1 }), 'Mission', 'CT'],
    ['phép có lương', day('2026-12-01', { ...NO_WORK, leavePaidCardCount: 1, recognizedCardCount: 1 }), 'Leave', 'P'],
    ['nghỉ không lương', day('2026-12-01', { ...NO_WORK, leaveUnpaidCardCount: 1 }), 'Leave', 'KL'],
    ['nghỉ BHXH', day('2026-12-01', { ...NO_WORK, leaveSocialInsuranceCardCount: 1 }), 'Leave', 'BH'],
    ['vắng', day('2026-12-01', { ...NO_WORK, absentCardCount: 1 }), 'Absent', 'V'],
    ['ngày nghỉ tuần', day('2026-12-06', { ...NO_WORK, dayType: 'Weekend', shiftName: null }), 'Off', '–'],
  ])('%s', (_name, input, kind, code) => {
    expect(timecardCellKind(input)).toBe(kind);
    expect(timecardCellCode(input)).toBe(code);
  });
});

describe('tooltip kiểu Excel', () => {
  it('chữ cột: A = nhân viên, B… = từng ngày, sau đó là các cột tổng', () => {
    expect(TIMECARD_EMPLOYEE_LETTER).toBe('A');
    expect(timecardDayLetter(0)).toBe('B');
    expect(timecardDayLetter(30)).toBe('AF');
    expect(timecardTotalLetter(31, 0)).toBe('AG');
    expect(timecardTotalLetter(31, 1)).toBe('AH');
  });

  it('ô đã tính: địa chỉ + tiêu đề cột, "Giá trị: …", trạng thái, gợi ý bấm', () => {
    const d = day('2026-12-02', {
      firstIn: '2026-12-02T08:12:00',
      lastOut: '2026-12-02T17:05:00',
      workingCardCount: 0.5,
      leavePaidCardCount: 0.5,
      recognizedCardCount: 1,
      lateMinutes: 12,
      otMinutes: 90,
      hasOverride: true,
      hasOutOfZoneLog: true,
    });
    expect(timecardCellValue(d)).toBe('Công hưởng 1 · làm 0,5 · phép 0,5 · trễ 0:12 · OT 1:30');
    expect(timecardDayCellTooltip('C3', 'Thứ 4, 02/12/2026', d)).toBe(
      [
        'C3: Thứ 4, 02/12/2026',
        'Giá trị: Công hưởng 1 · làm 0,5 · phép 0,5 · trễ 0:12 · OT 1:30',
        'Ca HC · vào 08:12 · ra 17:05',
        'Trạng thái: Bình thường',
        'Có log ngoài vị trí chấm công',
        'Có giá trị sửa tay',
        'Bấm để xem chi tiết',
      ].join('\n')
    );
  });

  it('ô chưa tính và ô có vấn đề', () => {
    expect(timecardDayCellTooltip('B1', 'Thứ 3, 01/12/2026', undefined)).toBe(
      'B1: Thứ 3, 01/12/2026\nGiá trị: Chưa tính công\nBấm để xem chi tiết'
    );
    const missing = day('2026-12-01', { ...NO_WORK, absentCardCount: 1, calculationStatus: 'MissingOut', firstIn: '2026-12-01T08:00:00' });
    expect(timecardDayCellTooltip('B1', 'Thứ 3, 01/12/2026', missing)).toContain('Trạng thái: Thiếu giờ ra');
    expect(timecardCellValue(missing)).toBe('Công hưởng 0 · vắng 1');
  });

  it('miễn chấm công: tooltip ghi rõ trạng thái bằng tiếng Việt', () => {
    const exempt = day('2026-12-01', { calculationStatus: 'Exempt', firstIn: null, lastOut: null });
    expect(timecardDayCellTooltip('B1', 'Thứ 3, 01/12/2026', exempt)).toBe(
      ['B1: Thứ 3, 01/12/2026', 'Giá trị: Công hưởng 1 · làm 1', 'Ca HC', 'Trạng thái: Miễn chấm công', 'Bấm để xem chi tiết'].join('\n')
    );
  });

  it('ngày lễ ghi tên ngày lễ và công lễ', () => {
    const holiday = day('2026-12-24', { ...NO_WORK, dayType: 'Holiday', holidayName: 'Nghỉ lễ công ty', holidayCardCount: 1, recognizedCardCount: 1 });
    expect(timecardCellValue(holiday)).toBe('Công hưởng 1 · công lễ 1');
    expect(timecardDayCellTooltip('Y2', 'Thứ 5, 24/12/2026', holiday)).toContain('Ngày lễ: Nghỉ lễ công ty');
  });
});

describe('các cột tổng', () => {
  const totals = row([], {
    totalWorkingCardCount: 20.5,
    totalHolidayCardCount: 1,
    totalLeavePaidCardCount: 0.5,
    totalLeaveUnpaidCardCount: 2,
    totalLeaveSocialInsuranceCardCount: 0,
    totalMissionCardCount: 1,
    totalAbsentCardCount: 0.25,
    totalLateMinutes: 15,
    totalEarlyMinutes: 30,
    totalOtMinutes: 125,
    totalRecognizedCardCount: 23,
  });
  const text = (key: string) => TIMECARD_TOTAL_COLUMNS.find((c) => c.key === key)!.format(totals);

  it('công lễ có cột riêng và cột cuối là công được hưởng', () => {
    expect(TIMECARD_TOTAL_COLUMNS.map((c) => c.key)).toEqual(['working', 'holiday', 'paidLeave', 'unpaidLeave', 'siLeave', 'mission', 'absent', 'lateEarly', 'ot', 'recognized']);
    expect(TIMECARD_TOTAL_COLUMNS.find((c) => c.key === 'holiday')!.header).toBe('Lễ');
  });

  it('số công theo kiểu Việt Nam, phút theo giờ:phút, 0 để trống', () => {
    expect(text('working')).toBe('20,5');
    expect(text('holiday')).toBe('1');
    expect(text('siLeave')).toBe('');
    expect(text('absent')).toBe('0,25');
    expect(text('lateEarly')).toBe('0:45');
    expect(text('ot')).toBe('2:05');
    expect(text('recognized')).toBe('23');
  });

  it('công được hưởng luôn hiện số, kể cả 0', () => {
    expect(TIMECARD_TOTAL_COLUMNS.find((c) => c.key === 'recognized')!.format(row([]))).toBe('0');
  });
});
