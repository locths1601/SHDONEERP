import { describe, expect, it } from 'vitest';
import { logExportFileName, logExportPath, toLogExportQuery } from '../utils/logExport';
import type { TaAttendanceLogQuery } from '../types';

const listQuery = (over: Partial<TaAttendanceLogQuery> = {}): TaAttendanceLogQuery => ({
  legalEntityId: 'le1',
  employeeId: 'e1',
  fromDate: '2026-12-01',
  toDate: '2026-12-31',
  source: 'Manual',
  status: 'Active',
  isOutOfZone: true,
  sortBy: 'LogTime',
  sortOrder: 'DESC',
  pageNumber: 3,
  pageSize: 50,
  ...over,
});

describe('xuất log chấm công — tham số từ bộ lọc hiện tại', () => {
  it('giữ mọi bộ lọc của danh sách, bỏ phân trang và sắp xếp', () => {
    expect(toLogExportQuery(listQuery())).toEqual({
      legalEntityId: 'le1',
      employeeId: 'e1',
      fromDate: '2026-12-01',
      toDate: '2026-12-31',
      source: 'Manual',
      status: 'Active',
      isOutOfZone: true,
    });
  });

  it('thiếu một trong hai ngày → không xuất được (null)', () => {
    expect(toLogExportQuery(listQuery({ fromDate: undefined }))).toBeNull();
    expect(toLogExportQuery(listQuery({ toDate: undefined }))).toBeNull();
  });

  it('đường dẫn chỉ mang bộ lọc có giá trị', () => {
    const path = logExportPath({ fromDate: '2026-12-01', toDate: '2026-12-31', legalEntityId: undefined, source: 'Device' });
    expect(path).toBe('/ta/logs/export?fromDate=2026-12-01&toDate=2026-12-31&source=Device');
    expect(logExportPath(toLogExportQuery(listQuery())!)).toBe(
      '/ta/logs/export?legalEntityId=le1&employeeId=e1&fromDate=2026-12-01&toDate=2026-12-31&source=Manual&status=Active&isOutOfZone=true'
    );
  });

  it('tên tệp dự phòng mang khoảng ngày, giống tên máy chủ đặt', () => {
    expect(logExportFileName('2026-12-01', '2026-12-31')).toBe('Log_cham_cong_20261201_20261231.xlsx');
  });
});
