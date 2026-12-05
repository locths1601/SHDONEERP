import { describe, expect, it } from 'vitest';
import { detectHeaderMapping, parseTsv } from '../excelUtils';
import type { DataGridColumn } from '../types';

describe('parseTsv — pasting a column copied from Excel', () => {
  it('keeps empty cells in the middle so values below stay on their rows', () => {
    expect(parseTsv('a\n\nc\r\n')).toEqual([['a'], [''], ['c']]);
  });

  it('drops only the trailing line break Excel appends', () => {
    expect(parseTsv('a\r\nb\r\n')).toEqual([['a'], ['b']]);
  });

  it('does not split a single column on commas inside the text', () => {
    expect(parseTsv('Theo luật hiện hành, căn cứ HĐ\nĐúng\nThưởng KPI; tháng 13')).toEqual([
      ['Theo luật hiện hành, căn cứ HĐ'],
      ['Đúng'],
      ['Thưởng KPI; tháng 13'],
    ]);
  });

  it('still reads tab-separated and consistent CSV input', () => {
    expect(parseTsv('a\tb\nc\td')).toEqual([['a', 'b'], ['c', 'd']]);
    expect(parseTsv('a,b\nc,d')).toEqual([['a', 'b'], ['c', 'd']]);
    expect(parseTsv('"x, y",b\nc,d')).toEqual([['x, y', 'b'], ['c', 'd']]);
  });
});

describe('detectHeaderMapping — single column', () => {
  const columns = [
    { id: 'code', header: 'Mã câu', accessorKey: 'code' },
    { id: 'fitGapCategory', header: 'Fit / Gap', accessorKey: 'fitGapCategory' },
  ] as unknown as DataGridColumn<Record<string, unknown>>[];

  it('treats a data value that only partly matches a header as data', () => {
    expect(detectHeaderMapping(['Fit'], columns)).toBeNull();
  });

  it('treats an exact column title as a header', () => {
    expect(detectHeaderMapping(['Fit / Gap'], columns)).not.toBeNull();
  });
});
