import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultContractEnd } from '../components/BulkActionDrawer';

describe('defaultContractEnd (ngày hết hạn HĐ mặc định của biến động hàng loạt)', () => {
  afterEach(() => vi.useRealTimers());

  it('= ngày bắt đầu + 1 năm − 1 ngày', () => {
    expect(defaultContractEnd('2026-11-30')).toBe('2027-11-29');
    expect(defaultContractEnd('2026-01-01')).toBe('2026-12-31');
  });

  it('xử lý năm nhuận', () => {
    expect(defaultContractEnd('2027-03-01')).toBe('2028-02-29');
  });

  it('không lệch ngày theo UTC khi chạy lúc sáng sớm giờ Việt Nam (lỗi toISOString cũ)', () => {
    vi.useFakeTimers();
    // 01:30 ngày 01/12/2026 giờ máy — toISOString() theo UTC từng trả về 30/11 ở múi +07
    vi.setSystemTime(new Date(2026, 11, 1, 1, 30));
    expect(defaultContractEnd()).toBe('2027-11-30');
  });
});
