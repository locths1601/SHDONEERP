import { afterEach, describe, expect, it } from 'vitest';
import { type GridColumn, durationText, loadColumnIds, nextSort, saveColumnIds, sortRows } from '../columns';
import { COMPENSATION_COLUMNS, CONTRACT_COLUMNS } from '../hrmGridColumns';

type Row = { name: string; n: number | null };
const cols: GridColumn<Row>[] = [
  { id: 'name', label: 'Tên', defaultVisible: true, sortKey: 'name', sortValue: (r) => r.name, render: (r) => r.name },
  { id: 'n', label: 'Số', defaultVisible: false, sortKey: 'n', sortValue: (r) => r.n, render: (r) => r.n },
];

describe('columns', () => {
  afterEach(() => window.localStorage.clear());
  it('độ dài HĐ tính cả ngày cuối', () => {
    expect(durationText('2026-11-17', '2027-11-16')).toBe('1 năm');
    expect(durationText('2026-11-17', '2027-01-15')).toBe('1 tháng');
    expect(durationText('2026-11-17', '2029-01-15T00:00:00')).toBe('2 năm 1 tháng');
    expect(durationText('2026-11-16', '2026-11-16')).toBe('1 ngày');
  });
  it('sắp xếp: chữ theo tiếng Việt, số, giá trị trống luôn cuối; bấm lần 3 bỏ sắp xếp', () => {
    const rows: Row[] = [{ name: 'Đạt', n: 2 }, { name: 'An', n: null }, { name: 'Bình', n: 1 }];
    expect(sortRows(rows, cols, { key: 'name', dir: 'asc' }).map((r) => r.name)).toEqual(['An', 'Bình', 'Đạt']);
    expect(sortRows(rows, cols, { key: 'n', dir: 'desc' }).map((r) => r.n)).toEqual([2, 1, null]);
    expect(nextSort(nextSort(nextSort(null, 'n'), 'n'), 'n')).toBeNull();
  });
  it('lưu cột theo trình duyệt, bỏ id lạ', () => {
    expect(loadColumnIds('k', cols)).toEqual(['name']);
    saveColumnIds('k', ['n', 'la']);
    expect(loadColumnIds('k', cols)).toEqual(['n']);
  });
  it('mỗi lưới có id cột không trùng', () => {
    for (const set of [CONTRACT_COLUMNS, COMPENSATION_COLUMNS]) {
      expect(new Set(set.map((c) => c.id)).size).toBe(set.length);
    }
  });
});

describe('mỗi cột một trường', () => {
  it('không còn nhãn cột gộp bằng dấu "·"', async () => {
    const { EMPLOYEE_COLUMNS } = await import('../employeeListColumns');
    const { ASOF_COLUMNS, EVENT_COLUMNS } = await import('../hrmGridColumns');
    for (const set of [EMPLOYEE_COLUMNS, CONTRACT_COLUMNS, COMPENSATION_COLUMNS, ASOF_COLUMNS, EVENT_COLUMNS]) {
      expect(set.filter((c) => c.label.includes('·')).map((c) => c.label)).toEqual([]);
    }
  });
});
