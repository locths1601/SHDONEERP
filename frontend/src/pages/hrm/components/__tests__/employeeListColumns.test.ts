import { afterEach, describe, expect, it } from 'vitest';
import {
  COLUMN_STORAGE_KEY, DEFAULT_VISIBLE_COLUMNS, ageAt, daysUntil, formatDay, loadVisibleColumns, saveVisibleColumns, seniority,
} from '../employeeListColumns';

describe('employeeListColumns helpers', () => {
  it('thâm niên theo tháng tròn', () => {
    expect(seniority('2026-11-17T00:00:00', '2026-11-18')).toBe('dưới 1 tháng');
    expect(seniority('2025-08-18', '2026-11-18')).toBe('1 năm 3 tháng');
    expect(seniority('2025-11-18', '2026-11-18')).toBe('1 năm');
    expect(seniority('2025-11-19', '2026-11-18')).toBe('11 tháng');
    expect(seniority('2026-12-01', '2026-11-18')).toBeNull();
    expect(seniority(null, '2026-11-18')).toBeNull();
  });
  it('tuổi tròn, ngày dd/MM/yyyy, số ngày còn lại', () => {
    expect(ageAt('1995-11-19', '2026-11-18')).toBe(30);
    expect(ageAt('1995-11-18', '2026-11-18')).toBe(31);
    expect(formatDay('2027-01-15T00:00:00')).toBe('15/01/2027');
    expect(daysUntil('2026-11-30', '2026-11-18')).toBe(12);
    expect(daysUntil('2026-11-10', '2026-11-18')).toBe(-8);
  });
});

describe('cột hiển thị lưu theo trình duyệt', () => {
  afterEach(() => window.localStorage.clear());
  it('chưa chọn → mặc định; bỏ id không còn tồn tại', () => {
    expect(loadVisibleColumns()).toEqual(DEFAULT_VISIBLE_COLUMNS);
    saveVisibleColumns(['contractType', 'khong-ton-tai', 'dob']);
    expect(loadVisibleColumns()).toEqual(['contractType', 'dob']);
    window.localStorage.setItem(COLUMN_STORAGE_KEY, '{hỏng');
    expect(loadVisibleColumns()).toEqual(DEFAULT_VISIBLE_COLUMNS);
  });
});
