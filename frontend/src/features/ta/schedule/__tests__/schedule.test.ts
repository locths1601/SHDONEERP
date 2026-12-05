import { describe, expect, it } from 'vitest';
import type { TaDailyPattern, TaWeeklyPattern } from '../../setup';
import type { TaResolvedScheduleDay } from '../types';
import { isTaConcurrencyConflict, isTaForbidden, formatNumberVi, buildMonthOptions, formatMonthVi } from '../../shared';
import {
  describeAssignmentStatus,
  describeResolvedDay,
  describeResolvedSource,
  getAssignmentStatus,
  resolvedDayKind,
  resolvedSourceScopeName,
  holidayShiftCards,
  summarizeResolvedDays,
} from '../utils/schedule';
import { weeklyPatternDays, weeklyPatternSummary } from '../../setup';
import { countAffectedDays } from '../components/BulkOverrideDrawer';

const day = (over: Partial<TaResolvedScheduleDay> = {}): TaResolvedScheduleDay => ({
  workDate: '2026-12-24T00:00:00',
  isoDayOfWeek: 4,
  legalEntityName: 'SHD Việt Nam',
  branchName: 'CN Hà Nội',
  orgUnitName: 'Phòng Kế toán',
  hasEmployment: true,
  source: 'OrgUnit',
  requiredOneShift: true,
  weeklyPatternCode: 'W_T2T6',
  dailyPatternCode: 'D_HC',
  shiftCode: 'HC',
  shiftName: 'Hành chính',
  shiftCardCount: 1,
  startOffsetMinutes: 480,
  endOffsetMinutes: 1020,
  isCompensatoryWorkingDay: false,
  dayType: 'Workday',
  ...over,
});

describe('trạng thái hiệu lực của gán lịch', () => {
  const today = '2026-12-05';

  it('đang hiệu lực khi hôm nay nằm trong khoảng (tính cả hai đầu) hoặc không có ngày kết thúc', () => {
    expect(getAssignmentStatus('2026-12-01T00:00:00', null, today)).toBe('Active');
    expect(getAssignmentStatus('2026-12-05', '2026-12-05', today)).toBe('Active');
    expect(getAssignmentStatus('2026-01-01', '2026-12-31T00:00:00', today)).toBe('Active');
  });

  it('sắp hiệu lực khi ngày bắt đầu ở tương lai; đã kết thúc khi ngày kết thúc đã qua', () => {
    expect(getAssignmentStatus('2026-12-06', null, today)).toBe('Upcoming');
    expect(getAssignmentStatus('2027-01-01', '2027-06-30', today)).toBe('Upcoming');
    expect(getAssignmentStatus('2026-01-01', '2026-12-04', today)).toBe('Ended');
  });

  it('diễn giải cho tooltip', () => {
    expect(describeAssignmentStatus('2026-12-10', null, today)).toBe('Bắt đầu sau 5 ngày (từ 10/12/2026)');
    expect(describeAssignmentStatus('2026-01-01', '2026-11-30', today)).toBe('Đã kết thúc từ 30/11/2026');
    expect(describeAssignmentStatus('2026-01-01', null, today)).toBe('Đang hiệu lực, không thời hạn');
    expect(describeAssignmentStatus('2026-01-01', '2026-12-15', today)).toBe('Còn 10 ngày (đến 15/12/2026)');
    expect(describeAssignmentStatus('2026-01-01', '2026-12-05', today)).toBe('Hết hiệu lực sau hôm nay (05/12/2026)');
  });
});

describe('tháng tiếng Việt', () => {
  it('formatMonthVi không dùng tên tháng tiếng Anh', () => {
    expect(formatMonthVi('2026-12')).toBe('Tháng 12/2026');
    expect(formatMonthVi('2027-01')).toBe('Tháng 1/2027');
    expect(formatMonthVi('sai')).toBe('sai');
  });

  it('buildMonthOptions trải quanh tháng đang chọn và vắt qua năm', () => {
    const options = buildMonthOptions('2026-12', 2, 2);
    expect(options.map((o) => o.value)).toEqual(['2026-10', '2026-11', '2026-12', '2027-01', '2027-02']);
    expect(options[3].label).toBe('Tháng 1/2027');
    expect(buildMonthOptions('2026-12')).toHaveLength(25);
    expect(buildMonthOptions('x')).toEqual([]);
  });
});

describe('lịch đã resolve', () => {
  it('resolvedDayKind: chưa gán > lễ > làm bù > nghỉ tuần > ngày thường', () => {
    expect(resolvedDayKind(day())).toBe('Workday');
    expect(resolvedDayKind(day({ dayType: 'Weekend' }))).toBe('Weekend');
    expect(resolvedDayKind(day({ dayType: 'Holiday', isCompensatoryWorkingDay: true }))).toBe('Holiday');
    expect(resolvedDayKind(day({ dayType: 'Weekend', isCompensatoryWorkingDay: true }))).toBe('Compensatory');
    expect(resolvedDayKind(day({ source: 'None', dayType: 'Holiday' }))).toBe('None');
  });

  it('tên đối tượng của tầng gán lịch', () => {
    expect(resolvedSourceScopeName(day({ source: 'OrgUnit' }))).toBe('Phòng Kế toán');
    expect(resolvedSourceScopeName(day({ source: 'Branch' }))).toBe('CN Hà Nội');
    expect(resolvedSourceScopeName(day({ source: 'LegalEntity' }))).toBe('SHD Việt Nam');
    expect(resolvedSourceScopeName(day({ source: 'Employee' }))).toBeNull();
    expect(describeResolvedSource(day({ source: 'OrgUnit' }))).toBe('Gán theo đơn vị (Phòng Kế toán) · mẫu tuần W_T2T6');
    expect(describeResolvedSource(day({ source: 'DailyOverride', overrideSource: 'Import', overrideReason: 'Hỗ trợ kho' }))).toBe(
      'Đổi ca theo ngày · nhập excel · lý do: Hỗ trợ kho'
    );
  });

  it('nhãn đọc được của ô ngày gồm ngày, lễ, ca, nguồn và đánh dấu hôm nay', () => {
    const label = describeResolvedDay(day({ dayType: 'Holiday', holidayName: 'Nghỉ lễ công ty' }), '2026-12-24');
    expect(label).toContain('Thứ 5, 24/12/2026 (hôm nay)');
    expect(label).toContain('Ngày lễ: Nghỉ lễ công ty');
    expect(label).toContain('Ca HC (Hành chính) 08:00 – 17:00, 1 công');
    expect(label).toContain('Nguồn: Gán theo đơn vị (Phòng Kế toán)');
    expect(describeResolvedDay(day({ source: 'None', shiftCode: null, dayType: null }))).toBe('Thứ 5, 24/12/2026 · Chưa gán lịch');
    expect(describeResolvedDay(day({ shiftCode: null, dailyPatternCode: 'OFF', dayType: 'Weekend', hasEmployment: false }))).toContain(
      'Không có quá trình công tác hiệu lực'
    );
  });

  it('tóm tắt: đi làm / nghỉ / lễ / đổi ca / chưa gán; ngày lễ có ca vẫn tính công (công lễ)', () => {
    const base = [
      day(),
      day({ source: 'DailyOverride', shiftCardCount: 0.5 }),
      day({ shiftCode: null, dayType: 'Weekend' }),
      day({ source: 'None', shiftCode: null, dayType: null }),
    ];
    // Ngày lễ có ca (ca có công) → công lễ, cộng vào tổng công chuẩn
    expect(summarizeResolvedDays([...base, day({ dayType: 'Holiday' })])).toEqual({
      work: 2, off: 1, holiday: 1, unassigned: 1, override: 1, holidayWork: 1, holidayCards: 1, cards: 2.5,
    });
    // Ngày lễ rơi vào ngày nghỉ theo lịch (không có ca) → không có công lễ
    expect(summarizeResolvedDays([...base, day({ dayType: 'Holiday', shiftCode: null, shiftCardCount: null })])).toEqual({
      work: 2, off: 1, holiday: 1, unassigned: 1, override: 1, holidayWork: 0, holidayCards: 0, cards: 1.5,
    });
  });

  it('công lễ: chỉ tính khi ca của ngày lễ có định nghĩa giờ công hoặc ngày công', () => {
    expect(holidayShiftCards({ dayType: 'Holiday', shiftCode: 'HC', shiftCardCount: 1, startOffsetMinutes: 480, endOffsetMinutes: 1050 })).toBe(1);
    expect(holidayShiftCards({ dayType: 'Holiday', shiftCode: 'HC_SANG', shiftCardCount: 0.5, startOffsetMinutes: null, endOffsetMinutes: null })).toBe(0.5);
    // Ca có giờ nhưng công = 0 vẫn là ngày lễ có ca (0 công)
    expect(holidayShiftCards({ dayType: 'Holiday', shiftCode: 'X', shiftCardCount: 0, startOffsetMinutes: 480, endOffsetMinutes: 720 })).toBe(0);
    // Ca không định nghĩa cả giờ lẫn công → không tính
    expect(holidayShiftCards({ dayType: 'Holiday', shiftCode: 'X', shiftCardCount: 0, startOffsetMinutes: null, endOffsetMinutes: null })).toBeNull();
    expect(holidayShiftCards({ dayType: 'Holiday', shiftCode: null, shiftCardCount: null, startOffsetMinutes: null, endOffsetMinutes: null })).toBeNull();
    expect(holidayShiftCards({ dayType: 'Workday', shiftCode: 'HC', shiftCardCount: 1, startOffsetMinutes: 480, endOffsetMinutes: 1050 })).toBeNull();
  });
});

describe('mẫu tuần', () => {
  const daily = (id: string, code: string, shiftId: string | null): TaDailyPattern => ({
    id,
    legalEntityId: null,
    code,
    name: code,
    isActive: true,
    createdAtUtc: '2026-12-01T00:00:00Z',
    rowVersionBase64: null,
    shiftId,
    requiredOneShift: Boolean(shiftId),
    startOffsetMinutes: shiftId ? 480 : null,
    endOffsetMinutes: shiftId ? 1020 : null,
  });
  const weekly: TaWeeklyPattern = {
    id: 'w1',
    legalEntityId: null,
    code: 'W_T2T6',
    name: 'Thứ 2 – Thứ 6',
    isActive: true,
    createdAtUtc: '2026-12-01T00:00:00Z',
    rowVersionBase64: null,
    monPatternId: 'd1', monPatternCode: 'D_HC',
    tuePatternId: 'd1', tuePatternCode: 'D_HC',
    wedPatternId: 'd1', wedPatternCode: 'D_HC',
    thuPatternId: 'd1', thuPatternCode: 'D_HC',
    friPatternId: 'd1', friPatternCode: 'D_HC',
    satPatternId: 'd2', satPatternCode: 'D_OFF',
    sunPatternId: 'dx', sunPatternCode: 'D_CU',
    workingDayCount: 5,
  };
  const dailyById = new Map([
    ['d1', daily('d1', 'D_HC', 's1')],
    ['d2', daily('d2', 'D_OFF', null)],
  ]);

  it('đánh dấu ngày nghỉ / ngày làm khi tra được mẫu ngày, không xác định khi mẫu ngày không còn dùng', () => {
    const days = weeklyPatternDays(weekly, dailyById);
    expect(days.map((d) => d.isOff)).toEqual([false, false, false, false, false, true, null]);
    expect(days[0].title).toBe('Thứ 2: D_HC — 08:00 – 17:00');
    expect(days[5].title).toBe('Thứ 7: D_OFF — nghỉ');
    expect(days[6].title).toBe('Chủ nhật: D_CU');
  });

  it('tóm tắt 7 ngày cho tooltip', () => {
    expect(weeklyPatternSummary(weekly, dailyById)).toBe(
      'T2 D_HC (08:00 – 17:00) · T3 D_HC (08:00 – 17:00) · T4 D_HC (08:00 – 17:00) · T5 D_HC (08:00 – 17:00) · T6 D_HC (08:00 – 17:00) · T7 D_OFF (nghỉ) · CN D_CU'
    );
    expect(weeklyPatternSummary(weekly)).toBe('T2 D_HC · T3 D_HC · T4 D_HC · T5 D_HC · T6 D_HC · T7 D_OFF · CN D_CU');
  });
});

describe('phân loại lỗi & định dạng số', () => {
  it('chỉ CONCURRENCY_CONFLICT (hoặc 409 không mã) mới là xung đột phiên bản — 409 nghiệp vụ thì không', () => {
    expect(isTaConcurrencyConflict({ status: 409, code: 'CONCURRENCY_CONFLICT' })).toBe(true);
    expect(isTaConcurrencyConflict({ status: 409 })).toBe(true);
    expect(isTaConcurrencyConflict({ status: 409, code: 'HAS_DEPENDENT_RECORDS' })).toBe(false);
    expect(isTaConcurrencyConflict({ status: 409, code: 'DUPLICATE_CODE' })).toBe(false);
    expect(isTaConcurrencyConflict(new Error('x'))).toBe(false);
    expect(isTaForbidden({ status: 403 })).toBe(true);
    expect(isTaForbidden(null)).toBe(false);
  });

  it('formatNumberVi dùng dấu phẩy thập phân', () => {
    expect(formatNumberVi(0.5)).toBe('0,5');
    expect(formatNumberVi(1)).toBe('1');
    expect(formatNumberVi(1250.256)).toBe('1.250,26');
    expect(formatNumberVi(null)).toBe('');
  });
});

describe('đổi ca hàng loạt', () => {
  it('countAffectedDays chỉ đếm các thứ được chọn', () => {
    // 01/12/2026 là Thứ 3; 01–14/12 có 2 Thứ 2 (07, 14) và 2 Chủ nhật (06, 13)
    expect(countAffectedDays('2026-12-01', '2026-12-14', [])).toBe(14);
    expect(countAffectedDays('2026-12-01', '2026-12-14', [1, 7])).toBe(4);
  });
});
