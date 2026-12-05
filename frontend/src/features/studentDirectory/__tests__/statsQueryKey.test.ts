import { describe, it, expect } from 'vitest';
import { statsFilterOf } from '../hooks/useStudentDirectory';

describe('statsFilterOf — KPI không gọi lại khi chuyển trang/sắp xếp', () => {
  it('bỏ phân trang và sắp xếp, giữ nguyên bộ lọc', () => {
    expect(
      statsFilterOf({ pageNumber: 3, pageSize: 50, sortBy: 'FullName', sortOrder: 'DESC', status: 'Active', searchTerm: 'an' })
    ).toEqual({ status: 'Active', searchTerm: 'an' });
  });

  it('hai trang khác nhau cùng bộ lọc cho cùng khoá thống kê', () => {
    const a = statsFilterOf({ pageNumber: 1, pageSize: 20, legalEntityId: 'x' });
    const b = statsFilterOf({ pageNumber: 2, pageSize: 50, sortBy: 'Code', legalEntityId: 'x' });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});
