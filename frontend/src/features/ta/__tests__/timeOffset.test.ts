import { describe, expect, it } from 'vitest';
import {
  formatDuration,
  formatOffset,
  formatOffsetRange,
  joinOffset,
  minutesToTime,
  parseTimeOfDay,
  splitOffset,
} from '../utils/timeOffset';
import { addDays, inclusiveDayCount, isoDayOfWeek, monthRange, shiftMonth } from '../utils/dates';

describe('timeOffset — phút kể từ 00:00 của ngày công ⇄ "HH:mm (+1)"', () => {
  it.each([
    [0, '00:00'],
    [510, '08:30'],
    [1439, '23:59'],
    [1440, '00:00 (+1)'],
    [1830, '06:30 (+1)'],
    [2880, '00:00 (+2)'],
  ])('formatOffset(%i) = %s', (minutes, expected) => {
    expect(formatOffset(minutes)).toBe(expected);
  });

  it('formatOffset trả chuỗi rỗng khi thiếu giá trị', () => {
    expect(formatOffset(null)).toBe('');
    expect(formatOffset(undefined)).toBe('');
    expect(formatOffset(Number.NaN)).toBe('');
  });

  it('formatOffsetRange ghép hai mốc, trống khi thiếu một đầu', () => {
    expect(formatOffsetRange(1320, 1800)).toBe('22:00 – 06:00 (+1)');
    expect(formatOffsetRange(480, null)).toBe('');
  });

  it('splitOffset / joinOffset là nghịch đảo của nhau trong 0 … 2879', () => {
    for (const m of [0, 1, 479, 480, 1439, 1440, 1441, 1800, 2879]) {
      const { time, nextDay } = splitOffset(m);
      expect(joinOffset(time, nextDay)).toBe(m);
    }
    expect(splitOffset(1830)).toEqual({ time: '06:30', nextDay: true });
  });

  it('parseTimeOfDay chỉ nhận HH:mm hợp lệ', () => {
    expect(parseTimeOfDay('8:05')).toBe(485);
    expect(parseTimeOfDay('23:59')).toBe(1439);
    expect(parseTimeOfDay('24:00')).toBeNull();
    expect(parseTimeOfDay('12:60')).toBeNull();
    expect(parseTimeOfDay('')).toBeNull();
    expect(joinOffset('abc', true)).toBeNull();
  });

  it('minutesToTime / formatDuration', () => {
    expect(minutesToTime(1320)).toBe('22:00');
    expect(minutesToTime(360)).toBe('06:00');
    expect(formatDuration(480)).toBe('8 giờ');
    expect(formatDuration(450)).toBe('7 giờ 30 phút');
    expect(formatDuration(45)).toBe('45 phút');
    expect(formatDuration(0)).toBe('0 phút');
  });
});

describe('dates — ngày làm việc dạng yyyy-MM-dd', () => {
  it('monthRange / shiftMonth / addDays / inclusiveDayCount / isoDayOfWeek', () => {
    expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(monthRange('2028-02')?.to).toBe('2028-02-29');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(inclusiveDayCount('2026-12-01', '2026-12-31')).toBe(31);
    expect(inclusiveDayCount('2026-12-02', '2026-12-01')).toBe(0);
    expect(isoDayOfWeek('2026-12-07')).toBe(1); // Thứ 2
    expect(isoDayOfWeek('2026-12-06')).toBe(7); // Chủ nhật
  });
});
