import { describe, expect, it } from 'vitest';
import type { TaPeriod } from '../types';
import { formatPeriodRange, nextPeriodStep, periodOptionLabel, periodRangeError, periodYearOptions, timecardLinkFor } from '../utils/periods';

const period = (over: Partial<TaPeriod> = {}): TaPeriod => ({
  id: 'p1',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  code: '2026-12',
  fromDate: '2026-11-26T00:00:00',
  toDate: '2026-12-25T00:00:00',
  dayCount: 30,
  status: 'Open',
  timecardDayCount: 0,
  employeeCount: 0,
  createdAtUtc: '2026-12-01T00:00:00Z',
  rowVersionBase64: 'rv',
  ...over,
});

describe('bước kế tiếp của vòng đời kỳ công', () => {
  it('Open → mở xác nhận → quản lý duyệt → khóa → mở lại (cần lý do)', () => {
    expect(nextPeriodStep('Open')).toMatchObject({ toStatus: 'EmployeeConfirming', label: 'Mở xác nhận', needsReason: false });
    expect(nextPeriodStep('EmployeeConfirming')).toMatchObject({ toStatus: 'ManagerApproving', label: 'Chuyển quản lý duyệt', needsReason: false });
    expect(nextPeriodStep('ManagerApproving')).toMatchObject({ toStatus: 'Locked', label: 'Khóa kỳ', needsReason: false, destructive: true });
    expect(nextPeriodStep('Locked')).toMatchObject({ toStatus: 'Open', label: 'Mở lại', needsReason: true });
  });
});

describe('khoảng ngày của kỳ', () => {
  it('bắt buộc cả hai ngày, ngày cuối không trước ngày đầu', () => {
    expect(periodRangeError('', '2026-12-31')).toBe('Phải chọn ngày bắt đầu và ngày kết thúc.');
    expect(periodRangeError('2026-12-02', '2026-12-01')).toBe('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.');
  });

  it('tối đa 62 ngày tính cả hai đầu', () => {
    expect(periodRangeError('2026-01-01', '2026-03-03')).toBeNull(); // 31 + 28 + 3 = 62
    expect(periodRangeError('2026-01-01', '2026-03-04')).toBe('Một kỳ công tối đa 62 ngày (đang chọn 63 ngày).');
  });

  it('hiển thị dd/MM/yyyy – dd/MM/yyyy', () => {
    expect(formatPeriodRange(period())).toBe('26/11/2026 – 25/12/2026');
  });

  it('nhãn kỳ trong ô chọn: mã + khoảng ngày, thêm pháp nhân khi cần', () => {
    expect(periodOptionLabel(period())).toBe('2026-12 · 26/11 – 25/12/2026');
    expect(periodOptionLabel(period(), true)).toBe('2026-12 · 26/11 – 25/12/2026 · SHD Việt Nam');
  });
});

describe('liên kết và bộ lọc', () => {
  it('xem bảng công của kỳ: lọc theo pháp nhân và kỳ', () => {
    expect(timecardLinkFor(period())).toBe('/ta/timecards?le=le1&period=p1');
  });

  it('năm để lọc: năm trước, năm nay, năm sau và năm đang chọn', () => {
    expect(periodYearOptions(2026)).toEqual([2027, 2026, 2025]);
    expect(periodYearOptions(2026, 2020)).toEqual([2027, 2026, 2025, 2020]);
  });
});
