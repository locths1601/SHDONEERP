import { describe, expect, it } from 'vitest';
import type { TaRosterDay, TaRosterRow } from '../types';
import {
  SHIFT_COLOR_PALETTE,
  buildRosterColumns,
  collectRosterShifts,
  describeRosterCell,
  describeRosterOverride,
  formatRosterTotals,
  hashShiftCode,
  normalizeRosterAnchor,
  parseRosterView,
  rosterCellKind,
  rosterDates,
  rosterPeriodLabel,
  rosterPeriodPhrase,
  rosterRange,
  rosterRangeContains,
  describeRosterTotals,
  rosterRowTotals,
  rosterTotalCards,
  rosterTotalDays,
  shiftColor,
  shiftColorIndex,
  shiftRosterAnchor,
  shortShiftLabel,
  ROSTER_EMPLOYEE_LETTER,
  rosterCellValue,
  rosterDayCellTooltip,
  rosterDayLetter,
  rosterTotalLetter,
  startOfIsoWeek,
  toResolvedDay,
} from '../utils/roster';
import { excelCellTooltip, excelHeaderTooltip } from '../../shared';

const day = (workDate: string, over: Partial<TaRosterDay> = {}): TaRosterDay => ({
  workDate: `${workDate}T00:00:00`,
  isoDayOfWeek: 1,
  hasEmployment: true,
  source: 'OrgUnit',
  requiredOneShift: true,
  requiredMinutes: 0,
  weeklyPatternCode: 'W_T2T6',
  dailyPatternCode: 'D_HC',
  shiftCode: 'HC',
  shiftName: 'Hành chính',
  shiftCardCount: 1,
  startOffsetMinutes: 480,
  endOffsetMinutes: 1050,
  isCompensatoryWorkingDay: false,
  dayType: 'Workday',
  ...over,
});

const off = (workDate: string, over: Partial<TaRosterDay> = {}): TaRosterDay =>
  day(workDate, { shiftCode: null, shiftName: null, shiftCardCount: null, startOffsetMinutes: null, endOffsetMinutes: null, dailyPatternCode: 'OFF', dayType: 'Weekend', ...over });

const row = (days: TaRosterDay[], over: Partial<TaRosterRow> = {}): TaRosterRow => ({
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  orgUnitId: 'ou1',
  orgUnitName: 'Phòng Kế toán',
  branchId: 'b1',
  branchName: 'CN Hà Nội',
  jobTitle: 'Kế toán viên',
  days,
  ...over,
});

describe('kiểu xem & ngày mốc', () => {
  it('view trên URL: chỉ nhận week / 2weeks / month, còn lại về tuần', () => {
    expect(parseRosterView('month')).toBe('month');
    expect(parseRosterView('2weeks')).toBe('2weeks');
    expect(parseRosterView('week')).toBe('week');
    expect(parseRosterView('year')).toBe('week');
    expect(parseRosterView(null)).toBe('week');
  });

  it('ngày mốc sai định dạng hoặc không có thật thì dùng hôm nay', () => {
    expect(normalizeRosterAnchor('2026-12-05', '2026-01-01')).toBe('2026-12-05');
    expect(normalizeRosterAnchor('2026-12-05T00:00:00', '2026-01-01')).toBe('2026-12-05');
    expect(normalizeRosterAnchor(null, '2026-01-01')).toBe('2026-01-01');
    expect(normalizeRosterAnchor('abc', '2026-01-01')).toBe('2026-01-01');
    expect(normalizeRosterAnchor('2026-02-31', '2026-01-01')).toBe('2026-01-01');
  });
});

describe('khoảng ngày theo kiểu xem', () => {
  it('tuần luôn bắt đầu Thứ 2 và kết thúc Chủ nhật', () => {
    expect(startOfIsoWeek('2026-12-05')).toBe('2026-11-30'); // Thứ 7
    expect(startOfIsoWeek('2026-11-30')).toBe('2026-11-30'); // Thứ 2
    expect(startOfIsoWeek('2026-12-06')).toBe('2026-11-30'); // Chủ nhật vẫn thuộc tuần trước đó
    expect(startOfIsoWeek('2026-12-07')).toBe('2026-12-07');
    expect(rosterRange('week', '2026-12-05')).toEqual({ from: '2026-11-30', to: '2026-12-06' });
    expect(rosterDates('2026-11-30', '2026-12-06')).toHaveLength(7);
  });

  it('2 tuần = 14 ngày từ Thứ 2 của tuần chứa ngày mốc', () => {
    const range = rosterRange('2weeks', '2026-12-05');
    expect(range).toEqual({ from: '2026-11-30', to: '2026-12-13' });
    expect(rosterDates(range.from, range.to)).toHaveLength(14);
  });

  it('tháng = trọn tháng dương lịch, đúng ở ranh giới tháng / năm nhuận / vắt năm', () => {
    expect(rosterRange('month', '2026-12-05')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(rosterRange('month', '2026-11-30')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(rosterRange('month', '2026-02-10')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(rosterRange('month', '2028-02-29')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    // Không bao giờ vượt giới hạn 31 ngày của API.
    expect(rosterDates('2026-12-01', '2026-12-31')).toHaveLength(31);
  });

  it('tuần vắt qua năm', () => {
    expect(rosterRange('week', '2027-01-01')).toEqual({ from: '2026-12-28', to: '2027-01-03' });
  });

  it('kiểm tra một ngày có nằm trong kỳ', () => {
    const range = rosterRange('week', '2026-12-05');
    expect(rosterRangeContains(range, '2026-11-30')).toBe(true);
    expect(rosterRangeContains(range, '2026-12-06')).toBe(true);
    expect(rosterRangeContains(range, '2026-12-07')).toBe(false);
    expect(rosterRangeContains(range, '2026-11-29')).toBe(false);
  });
});

describe('điều hướng kỳ trước / sau', () => {
  it('tuần: lùi / tiến đúng 7 ngày, trả về Thứ 2 của tuần mới', () => {
    expect(shiftRosterAnchor('week', '2026-12-05', 1)).toBe('2026-12-07');
    expect(shiftRosterAnchor('week', '2026-12-05', -1)).toBe('2026-11-23');
    expect(shiftRosterAnchor('week', '2026-12-30', 1)).toBe('2027-01-04');
  });

  it('2 tuần: lùi / tiến 14 ngày, các kỳ nối tiếp không chồng nhau', () => {
    expect(shiftRosterAnchor('2weeks', '2026-12-05', 1)).toBe('2026-12-14');
    expect(shiftRosterAnchor('2weeks', '2026-12-05', -1)).toBe('2026-11-16');
    const next = rosterRange('2weeks', shiftRosterAnchor('2weeks', '2026-12-05', 1));
    expect(next).toEqual({ from: '2026-12-14', to: '2026-12-27' });
  });

  it('tháng: về ngày 1 của tháng kề, không trượt tháng khi ngày mốc là 31', () => {
    expect(shiftRosterAnchor('month', '2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftRosterAnchor('month', '2026-03-31', -1)).toBe('2026-02-01');
    expect(shiftRosterAnchor('month', '2026-01-15', -1)).toBe('2025-12-01');
    expect(rosterRange('month', shiftRosterAnchor('month', '2026-01-31', 1))).toEqual({ from: '2026-02-01', to: '2026-02-28' });
  });
});

describe('nhãn kỳ tiếng Việt', () => {
  it('tuần / 2 tuần: "dd/MM – dd/MM/yyyy", vắt năm thì ghi đủ năm ở cả hai đầu', () => {
    expect(rosterPeriodLabel('week', { from: '2026-12-01', to: '2026-12-07' })).toBe('01/12 – 07/12/2026');
    expect(rosterPeriodLabel('2weeks', { from: '2026-11-30', to: '2026-12-13' })).toBe('30/11 – 13/12/2026');
    expect(rosterPeriodLabel('week', { from: '2026-12-28', to: '2027-01-03' })).toBe('28/12/2026 – 03/01/2027');
  });

  it('tháng: "Tháng M/yyyy"', () => {
    expect(rosterPeriodLabel('month', rosterRange('month', '2026-12-05'))).toBe('Tháng 12/2026');
    expect(rosterPeriodLabel('month', rosterRange('month', '2027-01-05'))).toBe('Tháng 1/2027');
  });

  it('tên kỳ dùng trong câu', () => {
    expect(rosterPeriodPhrase('week', { from: '2026-11-30', to: '2026-12-06' })).toBe('tuần 30/11 – 06/12/2026');
    expect(rosterPeriodPhrase('2weeks', { from: '2026-11-30', to: '2026-12-13' })).toBe('2 tuần 30/11 – 13/12/2026');
    expect(rosterPeriodPhrase('month', { from: '2026-12-01', to: '2026-12-31' })).toBe('tháng 12/2026');
  });
});

describe('màu ca ổn định theo mã', () => {
  it('cùng mã luôn cùng màu, không phân biệt hoa thường / khoảng trắng', () => {
    expect(shiftColorIndex('HC')).toBe(shiftColorIndex('HC'));
    expect(shiftColorIndex(' hc ')).toBe(shiftColorIndex('HC'));
    expect(shiftColor('CD')).toBe(shiftColor('cd'));
  });

  it('tất định: giá trị băm và vị trí màu cố định giữa các phiên', () => {
    expect(hashShiftCode('')).toBe(0x811c9dc5);
    expect(hashShiftCode('HC')).toBe(hashShiftCode('HC'));
    // Ghim vài mã thông dụng — đổi bảng màu / hàm băm làm đổi màu ca trên mọi màn hình thì test này báo.
    expect(SHIFT_COLOR_PALETTE).toHaveLength(12);
    expect(shiftColor('HC').name).toBe('sky');
    expect(shiftColor('CD').name).toBe('indigo');
    expect(new Set(['HC', 'CD', 'CA1', 'CA2', 'CA3'].map((c) => shiftColorIndex(c))).size).toBe(5);
  });

  it('luôn nằm trong bảng màu; mỗi màu đủ cặp sáng / tối; không dùng màu đã mang nghĩa riêng', () => {
    for (const code of ['HC', 'CD', 'CA1', 'S3', 'ĐÊM', 'x'.repeat(40), '', null, undefined]) {
      const index = shiftColorIndex(code);
      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(SHIFT_COLOR_PALETTE.length);
    }
    for (const color of SHIFT_COLOR_PALETTE) {
      expect(color.chip).toMatch(/\bbg-\w+-100\b/);
      expect(color.chip).toMatch(/\bdark:bg-\w+-950\/70\b/);
      expect(color.chip).toMatch(/\bdark:text-\w+-200\b/);
      expect(color.chip).not.toMatch(/rose|amber|slate|red|yellow/);
    }
    expect(new Set(SHIFT_COLOR_PALETTE.map((c) => c.name)).size).toBe(SHIFT_COLOR_PALETTE.length);
  });
});

describe('phân loại ô', () => {
  it('thứ tự ưu tiên: không công tác → chưa gán → lễ → có ca → nghỉ', () => {
    expect(rosterCellKind(day('2026-12-01'))).toBe('Work');
    expect(rosterCellKind(off('2026-12-05'))).toBe('Off');
    expect(rosterCellKind(day('2026-12-24', { dayType: 'Holiday', holidayName: 'Lễ công ty' }))).toBe('Holiday');
    expect(rosterCellKind(off('2026-12-24', { dayType: 'Holiday' }))).toBe('Holiday');
    expect(rosterCellKind(day('2026-12-01', { source: 'None', shiftCode: null, dayType: null }))).toBe('Unassigned');
    // Chưa gán thắng ngày lễ; không công tác thắng tất cả.
    expect(rosterCellKind(day('2026-12-24', { source: 'None', dayType: 'Holiday' }))).toBe('Unassigned');
    expect(rosterCellKind(day('2026-12-24', { hasEmployment: false, source: 'None', dayType: 'Holiday' }))).toBe('NotEmployed');
    expect(rosterCellKind(day('2026-12-01', { hasEmployment: false }))).toBe('NotEmployed');
    // Ngày làm bù vẫn là ô có ca; đổi ca theo ngày không đổi loại ô.
    expect(rosterCellKind(day('2026-12-05', { isCompensatoryWorkingDay: true, dayType: 'Workday' }))).toBe('Work');
    expect(rosterCellKind(day('2026-12-02', { source: 'DailyOverride' }))).toBe('Work');
  });
});

describe('tổng theo dòng', () => {
  it('đếm ngày có ca và cộng công chuẩn; ngày lễ có ca tính công lễ; bỏ ngày nghỉ, chưa gán, không công tác', () => {
    const days = [
      day('2026-11-30'),
      day('2026-12-01', { shiftCardCount: 0.5 }),
      day('2026-12-02', { source: 'DailyOverride', shiftCode: 'CD', shiftCardCount: 1.25 }),
      day('2026-12-03', { dayType: 'Holiday', holidayName: 'Lễ' }), // ngày lễ có ca → công lễ
      day('2026-12-04', { source: 'None', shiftCode: null, shiftCardCount: null }),
      off('2026-12-05'),
      day('2026-12-06', { hasEmployment: false }),
    ];
    const totals = rosterRowTotals(days);
    expect(totals).toEqual({ workDays: 3, cards: 2.75, holidayDays: 1, holidayCards: 1 });
    expect(rosterTotalDays(totals)).toBe(4);
    expect(rosterTotalCards(totals)).toBe(3.75);
    expect(formatRosterTotals(totals)).toBe('4 ngày · 3,75 công · lễ 1');
    expect(describeRosterTotals(totals)).toBe('Trong đó công lễ: 1 công (1 ngày lễ có ca)');
  });

  it('ngày lễ rơi vào ngày nghỉ theo lịch thì không có công lễ', () => {
    const totals = rosterRowTotals([day('2026-12-01'), day('2026-12-03', { dayType: 'Holiday', holidayName: 'Lễ', shiftCode: null, shiftCardCount: null })]);
    expect(totals).toEqual({ workDays: 1, cards: 1, holidayDays: 0, holidayCards: 0 });
    expect(formatRosterTotals(totals)).toBe('1 ngày · 1 công');
    expect(describeRosterTotals(totals)).toBe('Ngày lễ có ca vẫn được tính công (công lễ)');
  });

  it('định dạng số theo vi-VN và không lệch số thực', () => {
    expect(formatRosterTotals(rosterRowTotals(Array.from({ length: 22 }, (_, i) => day(`2026-12-${String(i + 1).padStart(2, '0')}`))))).toBe('22 ngày · 22 công');
    expect(rosterRowTotals([day('2026-12-01', { shiftCardCount: 0.1 }), day('2026-12-02', { shiftCardCount: 0.2 })]).cards).toBe(0.3);
    expect(formatRosterTotals({ workDays: 5, cards: 4.5, holidayDays: 0, holidayCards: 0 })).toBe('5 ngày · 4,5 công');
    expect(formatRosterTotals(rosterRowTotals([]))).toBe('0 ngày · 0 công');
  });
});

describe('cột ngày', () => {
  const range = { from: '2026-11-30', to: '2026-12-06' };

  it('chưa có dữ liệu: dựng theo khoảng đang chọn, đánh dấu cuối tuần và hôm nay', () => {
    const columns = buildRosterColumns(range, [], '2026-12-05');
    expect(columns.map((c) => c.date)).toEqual(rosterDates(range.from, range.to));
    expect(columns.map((c) => c.weekdayShort)).toEqual(['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']);
    expect(columns[0]).toMatchObject({ dayMonth: '30/11', dayNumber: 30, isWeekend: false, isToday: false, isHoliday: false });
    expect(columns[5]).toMatchObject({ date: '2026-12-05', isWeekend: true, isToday: true });
    expect(columns[5].title).toBe('Thứ 7, 05/12/2026 (hôm nay)');
    expect(columns[6]).toMatchObject({ isWeekend: true, isToday: false });
  });

  it('ngày lễ lấy từ dữ liệu trang; ghi rõ khi chỉ áp dụng cho một số nhân viên', () => {
    const dates = rosterDates(range.from, range.to);
    const a = row(dates.map((d, i) => (i === 3 ? day(d, { dayType: 'Holiday', holidayName: 'Nghỉ lễ công ty' }) : day(d))));
    const b = row(dates.map((d) => day(d)), { employeeId: 'e2', employeeCode: 'NV002' });
    const all = buildRosterColumns(range, [a], '2026-01-01');
    expect(all[3]).toMatchObject({ isHoliday: true, holidayPartial: false, holidayNames: ['Nghỉ lễ công ty'] });
    expect(all[3].title).toBe('Thứ 5, 03/12/2026 · Ngày lễ: Nghỉ lễ công ty');
    const partial = buildRosterColumns(range, [a, b], '2026-01-01');
    expect(partial[3]).toMatchObject({ isHoliday: true, holidayPartial: true });
    expect(partial[3].title).toContain('(một số nhân viên)');
    expect(partial[2].isHoliday).toBe(false);
  });

  it('đang giữ dữ liệu kỳ cũ thì cột theo ngày của dữ liệu, không theo kỳ mới', () => {
    const old = row([day('2026-11-23'), day('2026-11-24')]);
    expect(buildRosterColumns(range, [old], '2026-12-05').map((c) => c.date)).toEqual(['2026-11-23', '2026-11-24']);
  });
});

describe('chú giải & nhãn ô', () => {
  it('gom các ca có trên trang, mỗi mã một dòng, xếp theo mã', () => {
    const shifts = collectRosterShifts([
      row([
        day('2026-12-01'),
        day('2026-12-02', { shiftCode: 'CD', shiftName: 'Ca đêm', startOffsetMinutes: 1320, endOffsetMinutes: 1800 }),
        off('2026-12-05'),
        day('2026-12-06', { shiftCode: 'ZZ', hasEmployment: false }),
      ]),
      row([day('2026-12-01'), day('2026-12-02', { shiftCode: 'X1', shiftName: null, startOffsetMinutes: null, endOffsetMinutes: null })], { employeeId: 'e2' }),
    ]);
    expect(shifts.map((s) => s.code)).toEqual(['CD', 'HC', 'X1']);
    expect(shifts[0].text).toBe('CD — Ca đêm — 22:00 – 06:00 (+1)');
    expect(shifts[1].text).toBe('HC — Hành chính — 08:00 – 17:30');
    expect(shifts[2].text).toBe('X1');
  });

  it('ghép thông tin tổ chức của dòng vào ngày', () => {
    const r = row([day('2026-12-01')]);
    expect(toResolvedDay(r, r.days[0])).toMatchObject({
      employeeId: 'e1',
      legalEntityName: 'SHD Việt Nam',
      branchName: 'CN Hà Nội',
      orgUnitName: 'Phòng Kế toán',
      shiftCode: 'HC',
    });
  });

  it('nhãn đọc được của ô: nhân viên, ngày, ca, giờ, nguồn, ngày lễ', () => {
    const r = row([
      day('2026-12-02', { isoDayOfWeek: 3, source: 'DailyOverride', overrideSource: 'Import', overrideReason: 'Hỗ trợ kho', shiftCode: 'CD', shiftName: 'Ca đêm', startOffsetMinutes: 1320, endOffsetMinutes: 1800 }),
      day('2026-12-24', { isoDayOfWeek: 4, dayType: 'Holiday', holidayName: 'Nghỉ lễ công ty' }),
      day('2026-12-25', { isoDayOfWeek: 5, hasEmployment: false, source: 'None', shiftCode: null }),
    ]);
    const label = describeRosterCell(r, r.days[0], '2026-12-02');
    expect(label).toContain('Nguyễn Văn A (NV001)');
    expect(label).toContain('Thứ 4, 02/12/2026 (hôm nay)');
    expect(label).toContain('Ca CD (Ca đêm) 22:00 – 06:00 (+1), 1 công');
    expect(label).toContain('Nguồn: Đổi ca theo ngày');
    expect(label).toContain('lý do: Hỗ trợ kho');
    expect(describeRosterCell(r, r.days[1])).toContain('Ngày lễ: Nghỉ lễ công ty');
    expect(describeRosterCell(r, r.days[1])).toContain('Nguồn: Gán theo đơn vị (Phòng Kế toán)');
    expect(describeRosterCell(r, r.days[2])).toContain('Không có quá trình công tác hiệu lực');
  });

  it('tooltip dấu đổi ca: nguồn + lý do', () => {
    expect(describeRosterOverride({ overrideSource: 'Import', overrideReason: 'Hỗ trợ kho' })).toBe('Đổi ca theo ngày · Nhập Excel · lý do: Hỗ trợ kho');
    expect(describeRosterOverride({ overrideSource: 'MissionWeekend', overrideReason: null })).toBe('Đổi ca theo ngày · Công tác cuối tuần · không ghi lý do');
    expect(describeRosterOverride({ overrideSource: null, overrideReason: null })).toBe('Đổi ca theo ngày · không ghi lý do');
  });
});

describe('shortShiftLabel', () => {
  it('giữ nguyên mã ngắn', () => {
    expect(shortShiftLabel('HC')).toBe('HC');
    expect(shortShiftLabel('CA1')).toBe('CA1');
    expect(shortShiftLabel(' DEM ')).toBe('DEM');
    expect(shortShiftLabel(null)).toBe('');
  });

  it('rút gọn mã nhiều đoạn mà vẫn phân biệt được các mã chung tiền tố', () => {
    expect(shortShiftLabel('GV_CA_NGAY')).toBe('GVCN');
    expect(shortShiftLabel('GV_TOI')).toBe('GVT');
    expect(shortShiftLabel('GV_CUOI_TUAN')).toBe('GVCT');
    expect(shortShiftLabel('HC_SANG')).toBe('HCS');
    expect(shortShiftLabel('HC_CHIEU')).toBe('HCC');
    expect(shortShiftLabel('VP_EDU')).toBe('VPE');
    expect(shortShiftLabel('BAO_VE_24')).toBe('BAV24');
    expect(shortShiftLabel('LINH-HOAT')).toBe('LIH');
  });

  it('mã một đoạn quá dài thì cắt theo độ dài tối đa', () => {
    expect(shortShiftLabel('HANHCHINH')).toBe('HANHC');
    expect(shortShiftLabel('GV_CA_NGAY', 3)).toBe('GVC');
  });
});

describe('Tooltip kiểu Excel (đồng bộ DataGrid)', () => {
  const NL = String.fromCharCode(10);

  it('đánh chữ cột: A = nhân viên, B… = ngày, cột cuối = tổng (qua Z thì sang AA)', () => {
    expect(ROSTER_EMPLOYEE_LETTER).toBe('A');
    expect(rosterDayLetter(0)).toBe('B');
    expect(rosterDayLetter(24)).toBe('Z');
    expect(rosterDayLetter(25)).toBe('AA');
    expect(rosterTotalLetter(7)).toBe('I');
    expect(rosterTotalLetter(31)).toBe('AG');
  });

  it('tiêu đề cột: "chữ: tên" / dòng phụ / "Chỉ xem" / gợi ý — cùng định dạng DataGrid', () => {
    expect(excelHeaderTooltip('D', 'Thứ 4, 09/12/2026', ['Ngày lễ: Tết']).split(NL)).toEqual(['D: Thứ 4, 09/12/2026', 'Ngày lễ: Tết', 'Chỉ xem']);
    expect(excelHeaderTooltip('A', 'Nhân viên', [], 'Bấm để sắp xếp').split(NL)).toEqual(['A: Nhân viên', 'Chỉ xem', 'Bấm để sắp xếp']);
  });

  it('ô: "địa chỉ: tên cột" / "Giá trị: …" / dòng phụ; bỏ dòng trống', () => {
    expect(excelCellTooltip('A3', 'Nhân viên', 'Nguyễn Văn A (NV001)', ['Phòng Kế toán', null, false]).split(NL)).toEqual([
      'A3: Nhân viên',
      'Giá trị: Nguyễn Văn A (NV001)',
      'Phòng Kế toán',
    ]);
    expect(excelCellTooltip('I3', 'Tổng', '')).toBe('I3: Tổng');
  });

  it('giá trị ô ngày theo loại ô', () => {
    expect(
      rosterCellValue(day('2026-12-01', { shiftCode: 'HC', shiftName: 'Hành chính', startOffsetMinutes: 480, endOffsetMinutes: 1050, shiftCardCount: 1 }))
    ).toBe('HC — Hành chính · 08:00 – 17:30 · 1 công');
    expect(rosterCellValue(day('2026-12-06', { shiftCode: null, dayType: 'Weekend', dailyPatternCode: 'D_OFF' }))).toBe('Nghỉ (D_OFF)');
    expect(rosterCellValue(day('2026-12-01', { source: 'None', shiftCode: null, dayType: null }))).toBe('Chưa gán lịch');
    expect(rosterCellValue(day('2026-12-01', { hasEmployment: false }))).toBe('Chưa có hợp đồng trong ngày này');
  });

  it('tooltip ô ngày: địa chỉ, giá trị, nguồn lịch hoặc đổi ca, ngày lễ, gợi ý bấm', () => {
    const normal = rosterDayCellTooltip(
      'D3',
      'Thứ 4, 09/12/2026',
      day('2026-12-09', { source: 'OrgUnit', shiftCode: 'HC', shiftName: 'Hành chính', startOffsetMinutes: 480, endOffsetMinutes: 1050, shiftCardCount: 1 })
    );
    expect(normal.split(NL)).toEqual([
      'D3: Thứ 4, 09/12/2026',
      'Giá trị: HC — Hành chính · 08:00 – 17:30 · 1 công',
      'Nguồn lịch: Gán theo đơn vị',
      'Bấm để xem chi tiết',
    ]);

    const overridden = rosterDayCellTooltip(
      'E3',
      'Thứ 5, 10/12/2026',
      day('2026-12-10', {
        source: 'DailyOverride',
        overrideSource: 'Manual',
        overrideReason: 'Trực đêm thay ca',
        shiftCode: 'CA3',
        shiftName: 'Ca 3',
        startOffsetMinutes: 1320,
        endOffsetMinutes: 1800,
      })
    );
    expect(overridden).toContain('E3: Thứ 5, 10/12/2026');
    expect(overridden).toContain('Đổi ca theo ngày');
    expect(overridden).toContain('lý do: Trực đêm thay ca');
    expect(overridden).not.toContain('Nguồn lịch:');

    const holiday = rosterDayCellTooltip('F3', 'Thứ 6, 20/11/2026', day('2026-11-20', { dayType: 'Holiday', holidayName: 'Ngày Nhà giáo', shiftCode: 'HC' }));
    expect(holiday).toContain('Ngày lễ: Ngày Nhà giáo');

    const none = rosterDayCellTooltip('B1', 'Thứ 2, 07/12/2026', day('2026-12-07', { hasEmployment: false }));
    expect(none.split(NL)).toEqual(['B1: Thứ 2, 07/12/2026', 'Giá trị: Chưa có hợp đồng trong ngày này', 'Bấm để xem chi tiết']);
  });
});
