import { describe, expect, it } from 'vitest';
import { CONTRACT_STATUS_LABELS, PACKAGE_STATUS_LABELS, hrmEventLabel, hrmEventTitle, isPackageInForce, packageDisplayStatus, statusLabel } from '../hrmLabels';

describe('hrmLabels', () => {
  it('dịch mã sự kiện, giữ nguyên mã chưa biết và tiêu đề đã là chữ', () => {
    expect(hrmEventLabel('EMPLOYMENT_TERMINATED')).toBe('Nghỉ việc');
    expect(hrmEventLabel('CONFIRM_PROBATION')).toBe('Công nhận hết thử việc');
    expect(hrmEventLabel('MA_LA')).toBe('MA_LA');
    expect(hrmEventTitle('EMPLOYMENT_TERMINATED')).toBe('Nghỉ việc');
    expect(hrmEventTitle('Ký phụ lục')).toBe('Ký phụ lục');
  });
  it('trạng thái HĐ tiếng Việt, mã lạ hiện nguyên', () => {
    expect(statusLabel(CONTRACT_STATUS_LABELS, 'Cancelled')).toEqual({ label: 'Đã hủy', tone: 'danger' });
    expect(statusLabel(CONTRACT_STATUS_LABELS, 'X').label).toBe('X');
  });
  it('gói lương còn hiệu lực hôm nay: bỏ gói hủy, đã kết thúc, chưa đến ngày', () => {
    const today = '2026-11-17';
    expect(isPackageInForce({ status: 'Approved', effectiveFrom: '2026-11-01T00:00:00', effectiveTo: null }, today)).toBe(true);
    expect(isPackageInForce({ status: 'Cancelled', effectiveFrom: '2026-11-01', effectiveTo: null }, today)).toBe(false);
    expect(isPackageInForce({ status: 'Inactive', effectiveFrom: '2026-11-01', effectiveTo: '2026-11-16' }, today)).toBe(false);
    expect(isPackageInForce({ status: 'Approved', effectiveFrom: '2027-01-16', effectiveTo: null }, today)).toBe(false);
  });
  it('nhãn gói lương theo ngày: gói Inactive còn hạn là đang áp dụng, gói tương lai là sắp hiệu lực', () => {
    const today = '2026-11-19';
    // Gói thử việc bị đóng sẵn đến 17/01/2027 khi ghi QĐ chuyển chính thức hiệu lực 18/01/2027
    expect(packageDisplayStatus({ status: 'Inactive', effectiveFrom: '2026-11-19', effectiveTo: '2027-01-17' }, today)).toBe('Approved');
    expect(packageDisplayStatus({ status: 'Approved', effectiveFrom: '2027-01-18', effectiveTo: null }, today)).toBe('Upcoming');
    expect(packageDisplayStatus({ status: 'Inactive', effectiveFrom: '2026-01-01', effectiveTo: '2026-11-18' }, today)).toBe('Inactive');
    expect(packageDisplayStatus({ status: 'Cancelled', effectiveFrom: '2026-11-01', effectiveTo: null }, today)).toBe('Cancelled');
    expect(statusLabel(PACKAGE_STATUS_LABELS, 'Upcoming').label).toBe('Sắp hiệu lực');
  });
});
