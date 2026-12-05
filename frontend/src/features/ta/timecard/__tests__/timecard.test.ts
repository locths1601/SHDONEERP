import { describe, expect, it } from 'vitest';
import { MAX_TIMECARD_RANGE_DAYS } from '../constants';
import type { TaCalcRun } from '../types';
import {
  buildRecalculateRequest,
  calculationStatusMeta,
  defaultTimecardRange,
  describeCalcRun,
  formatLogTime,
  formatMinutes,
  validateTimecardRange,
} from '../utils/timecard';

const run = (over: Partial<TaCalcRun> = {}): TaCalcRun => ({
  id: 'r1',
  trigger: 'Manual',
  legalEntityId: 'le1',
  fromDate: '2026-12-01T00:00:00',
  toDate: '2026-12-05T00:00:00',
  employeeCount: 1,
  dayRowCount: 5,
  status: 'Succeeded',
  startedAtUtc: '2026-12-05T02:00:00Z',
  finishedAtUtc: '2026-12-05T02:00:01Z',
  durationMs: 850,
  ...over,
});

describe('validateTimecardRange', () => {
  it('nhận khoảng hợp lệ: 1 ngày, đúng 62 ngày', () => {
    expect(validateTimecardRange('2026-12-05', '2026-12-05')).toBeNull();
    // 01/11 → 01/01 = 30 + 31 + 1 = 62 ngày (tính cả hai đầu)
    expect(validateTimecardRange('2026-11-01', '2027-01-01')).toBeNull();
    expect(MAX_TIMECARD_RANGE_DAYS).toBe(62);
  });

  it('từ chối 63 ngày', () => {
    expect(validateTimecardRange('2026-11-01', '2027-01-02')).toBe('Khoảng ngày tối đa 62 ngày.');
  });

  it('từ chối ngày kết thúc trước ngày bắt đầu', () => {
    expect(validateTimecardRange('2026-12-05', '2026-12-04')).toBe('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.');
  });

  it('từ chối ngày thiếu hoặc sai định dạng', () => {
    expect(validateTimecardRange('', '2026-12-04')).toBe('Chọn đủ ngày bắt đầu và ngày kết thúc.');
    expect(validateTimecardRange('2026-12-01', 'abc')).toBe('Chọn đủ ngày bắt đầu và ngày kết thúc.');
  });
});

describe('defaultTimecardRange', () => {
  it('từ mùng 1 của tháng hiện tại tới hôm nay', () => {
    expect(defaultTimecardRange(new Date(2026, 11, 5))).toEqual({ from: '2026-12-01', to: '2026-12-05' });
    expect(defaultTimecardRange(new Date(2027, 0, 1))).toEqual({ from: '2027-01-01', to: '2027-01-01' });
    expect(defaultTimecardRange(new Date(2026, 1, 28, 23, 59))).toEqual({ from: '2026-02-01', to: '2026-02-28' });
  });

  it('khoảng mặc định luôn hợp lệ', () => {
    const { from, to } = defaultTimecardRange(new Date(2026, 11, 31));
    expect(validateTimecardRange(from, to)).toBeNull();
  });
});

describe('formatMinutes', () => {
  it('đổi phút sang "giờ:phút", không quay vòng sau 24 giờ', () => {
    expect(formatMinutes(480)).toBe('8:00');
    expect(formatMinutes(485)).toBe('8:05');
    expect(formatMinutes(45)).toBe('0:45');
    expect(formatMinutes(0)).toBe('0:00');
    expect(formatMinutes(1500)).toBe('25:00');
  });

  it('số âm giữ dấu, giá trị trống trả chuỗi rỗng', () => {
    expect(formatMinutes(-5)).toBe('-0:05');
    expect(formatMinutes(null)).toBe('');
    expect(formatMinutes(undefined)).toBe('');
    expect(formatMinutes(Number.NaN)).toBe('');
  });
});

describe('formatLogTime', () => {
  it('giờ trong ngày công chỉ hiện HH:mm', () => {
    expect(formatLogTime('2026-12-02T07:58:00', '2026-12-02T00:00:00')).toBe('07:58');
    expect(formatLogTime('2026-12-02 17:31:20', '2026-12-02')).toBe('17:31');
  });

  it('khác ngày công thì kèm dấu lệch ngày', () => {
    expect(formatLogTime('2026-12-03T06:02:00', '2026-12-02T00:00:00')).toBe('06:02 (+1)');
    expect(formatLogTime('2026-12-01T23:50:00', '2026-12-02T00:00:00')).toBe('23:50 (-1)');
    expect(formatLogTime('2027-01-01T00:10:00', '2026-12-31T00:00:00')).toBe('00:10 (+1)');
  });

  it('trống hoặc sai định dạng trả chuỗi rỗng', () => {
    expect(formatLogTime(null, '2026-12-02T00:00:00')).toBe('');
    expect(formatLogTime('không phải giờ', '2026-12-02T00:00:00')).toBe('');
  });
});

describe('calculationStatusMeta', () => {
  it('mỗi mã trạng thái có nhãn tiếng Việt và tông màu', () => {
    expect(calculationStatusMeta('MissingOut')).toEqual({ code: 'MissingOut', label: 'Thiếu giờ ra', tone: 'danger' });
    expect(calculationStatusMeta('MissingIn')).toEqual({ code: 'MissingIn', label: 'Thiếu giờ vào', tone: 'danger' });
    expect(calculationStatusMeta('NoSchedule')).toEqual({ code: 'NoSchedule', label: 'Chưa có lịch', tone: 'warning' });
    expect(calculationStatusMeta('NeedsExplanation')).toEqual({ code: 'NeedsExplanation', label: 'Cần giải trình', tone: 'warning' });
    expect(calculationStatusMeta('InvalidPeriodBalance')).toEqual({ code: 'InvalidPeriodBalance', label: 'Lệch cân đối công', tone: 'danger' });
    expect(calculationStatusMeta('Exempt')).toEqual({ code: 'Exempt', label: 'Miễn chấm công', tone: 'info' });
  });

  it('không có mã = bình thường; mã lạ giữ nguyên mã với tông trung tính', () => {
    expect(calculationStatusMeta(null)).toEqual({ code: 'Normal', label: 'Bình thường', tone: 'success' });
    expect(calculationStatusMeta('')).toEqual({ code: 'Normal', label: 'Bình thường', tone: 'success' });
    expect(calculationStatusMeta('SomethingNew')).toEqual({ code: 'SomethingNew', label: 'SomethingNew', tone: 'neutral' });
  });
});

describe('buildRecalculateRequest', () => {
  it('một nhân viên, pháp nhân để server tự suy', () => {
    expect(buildRecalculateRequest('e1', '2026-12-01', '2026-12-05')).toEqual({
      legalEntityId: null,
      employeeIds: ['e1'],
      fromDate: '2026-12-01',
      toDate: '2026-12-05',
    });
  });
});

describe('describeCalcRun', () => {
  it('tính xong: báo số ngày công đã tính', () => {
    expect(describeCalcRun(run())).toEqual({ kind: 'success', message: 'Đã tính lại 5 ngày công.' });
    expect(describeCalcRun(run({ dayRowCount: 0 }))).toEqual({ kind: 'success', message: 'Đã tính lại 0 ngày công.' });
  });

  it('lượt tính chưa xong hoặc bị bỏ qua thì không báo thành công', () => {
    expect(describeCalcRun(run({ status: 'Queued' })).kind).toBe('info');
    expect(describeCalcRun(run({ status: 'Running' })).kind).toBe('info');
    expect(describeCalcRun(run({ status: 'Skipped' })).kind).toBe('warning');
    expect(describeCalcRun(run({ status: 'Failed' })).kind).toBe('error');
  });
});
