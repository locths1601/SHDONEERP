import { describe, expect, it } from 'vitest';
import area from '../area';
import {
  availableEntitlementPeriods,
  balanceYearOptions,
  entitlementPeriodLabel,
  formatDays,
  parseDaysInput,
  readBalanceYear,
  remainingTone,
} from '../utils/balance';

describe('khu vực quỹ phép — đăng ký', () => {
  const screen = (path: string) => area.screens.find((s) => s.path === path);

  it('màn HR cần quyền xem quỹ phép; màn tự phục vụ chỉ cần đăng nhập', () => {
    expect(area.key).toBe('balance');
    expect(screen('ta/leave-balance')?.permission).toBe('ta.leave_balance.view');
    expect(screen('me/leave-balance')?.permission).toBeNull();
  });

  it('mục menu: "Quỹ phép" trong nhóm chấm công (thứ tự 60 của migration 0099), "Quỹ phép của tôi" trong nhóm Của tôi', () => {
    expect(screen('ta/leave-balance')?.nav).toMatchObject({ group: 'ta', order: 60, label: 'Quỹ phép' });
    expect(screen('me/leave-balance')?.nav).toMatchObject({ group: 'me', label: 'Quỹ phép của tôi' });
  });
});

describe('số ngày của quỹ phép', () => {
  it('hiển thị kiểu Việt Nam, giữ tới 3 chữ số lẻ của nghỉ theo giờ', () => {
    expect(formatDays(12)).toBe('12');
    expect(formatDays(0.5)).toBe('0,5');
    expect(formatDays(0.125)).toBe('0,125');
    expect(formatDays(-1.5)).toBe('-1,5');
    expect(formatDays(null)).toBe('');
  });

  it('ô nhập nhận dấu phẩy hoặc dấu chấm thập phân', () => {
    expect(parseDaysInput('12')).toEqual({ value: 12 });
    expect(parseDaysInput(' 1,5 ')).toEqual({ value: 1.5 });
    expect(parseDaysInput('1.25')).toEqual({ value: 1.25 });
    expect(parseDaysInput('0')).toEqual({ value: 0 });
    expect(parseDaysInput('366')).toEqual({ value: 366 });
  });

  it('ô nhập từ chối ô trống, số âm, chữ, quá 2 chữ số lẻ và quá 366 ngày', () => {
    expect(parseDaysInput('').error).toMatch(/không được để trống/);
    expect(parseDaysInput('-1').error).toMatch(/số không âm/);
    expect(parseDaysInput('mười').error).toMatch(/số không âm/);
    expect(parseDaysInput('1.000,5').error).toMatch(/số không âm/);
    expect(parseDaysInput('1,234').error).toMatch(/2 chữ số thập phân/);
    expect(parseDaysInput('366,5').error).toMatch(/từ 0 đến 366/);
  });

  it('tông của "Còn lại": âm quỹ, hết quỹ, còn quỹ', () => {
    expect(remainingTone(-0.5)).toBe('negative');
    expect(remainingTone(0)).toBe('empty');
    expect(remainingTone(0.125)).toBe('ok');
  });
});

describe('kỳ và năm của dòng khai báo', () => {
  it('nhãn kỳ: cả năm hoặc tháng có hai chữ số', () => {
    expect(entitlementPeriodLabel(null)).toBe('Cả năm');
    expect(entitlementPeriodLabel(3)).toBe('Tháng 03');
    expect(entitlementPeriodLabel(12)).toBe('Tháng 12');
  });

  it('chỉ thêm được dòng cho kỳ chưa có', () => {
    expect(availableEntitlementPeriods([])).toEqual([null, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(availableEntitlementPeriods([null, 3, 9])).toEqual([1, 2, 4, 5, 6, 7, 8, 10, 11, 12]);
    expect(availableEntitlementPeriods([null, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])).toEqual([]);
  });

  it('bộ lọc năm: hai năm trước đến năm sau, mới nhất đứng đầu, luôn có năm đang xem', () => {
    expect(balanceYearOptions(2026)).toEqual([2027, 2026, 2025, 2024]);
    expect(balanceYearOptions(2026, 2020)).toEqual([2027, 2026, 2025, 2024, 2020]);
    expect(balanceYearOptions(2100)).toEqual([2100, 2099, 2098]);
  });

  it('năm trên URL sai hoặc thiếu thì dùng năm hiện tại', () => {
    expect(readBalanceYear('2025', 2026)).toBe(2025);
    expect(readBalanceYear(null, 2026)).toBe(2026);
    expect(readBalanceYear('abc', 2026)).toBe(2026);
    expect(readBalanceYear('1999', 2026)).toBe(2026);
    expect(readBalanceYear('2025.5', 2026)).toBe(2026);
  });
});
