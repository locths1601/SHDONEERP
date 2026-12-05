import { describe, expect, it } from 'vitest';
import { readServerSort, serverSortPatch } from '../utils/serverSort';

const MAP = { workDate: 'WorkDate', employee: 'EmployeeName' } as const;

describe('readServerSort', () => {
  it('trả thứ tự mặc định khi URL không có sort', () => {
    expect(readServerSort(new URLSearchParams(''), MAP)).toEqual({ direction: 'asc' });
  });

  it('ánh xạ khóa cột sang cột phía server, mặc định tăng dần', () => {
    expect(readServerSort(new URLSearchParams('sort=employee'), MAP)).toEqual({
      columnKey: 'employee', direction: 'asc', sortBy: 'EmployeeName', sortOrder: 'ASC',
    });
  });

  it('đọc chiều giảm dần', () => {
    const sort = readServerSort(new URLSearchParams('sort=workDate&dir=desc'), MAP);
    expect(sort.sortBy).toBe('WorkDate');
    expect(sort.sortOrder).toBe('DESC');
    expect(sort.direction).toBe('desc');
  });

  it('bỏ qua cột ngoài bảng ánh xạ (kể cả thuộc tính có sẵn của object)', () => {
    expect(readServerSort(new URLSearchParams('sort=reason&dir=desc'), MAP)).toEqual({ direction: 'asc' });
    expect(readServerSort(new URLSearchParams('sort=toString'), MAP)).toEqual({ direction: 'asc' });
    expect(readServerSort(new URLSearchParams('sort=constructor'), MAP)).toEqual({ direction: 'asc' });
  });
});

describe('serverSortPatch', () => {
  it('ghi cột + chiều và quay về trang 1', () => {
    expect(serverSortPatch({ field: 'employee', direction: 'desc' }, MAP)).toEqual({ sort: 'employee', dir: 'desc', page: null });
    expect(serverSortPatch({ field: 'employee', direction: 'asc' }, MAP)).toEqual({ sort: 'employee', dir: null, page: null });
  });

  it('xóa sort khi người dùng bỏ sắp xếp hoặc chọn cột không hỗ trợ', () => {
    expect(serverSortPatch({ field: '', direction: 'asc' }, MAP)).toEqual({ sort: null, dir: null, page: null });
    expect(serverSortPatch({ field: 'reason', direction: 'desc' }, MAP)).toEqual({ sort: null, dir: null, page: null });
  });
});
