import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { BaseDataGrid } from '../BaseDataGrid';
import type { DataGridColumn } from '../types';

/**
 * UI-AUDIT 05/12/2026 #1: dòng được tô bằng màu bán trong suốt (`bg-rose-50/55`) hoặc `opacity-60`
 * làm cột ghim trong suốt theo — chữ của các cột đang cuộn hiện xuyên qua cột thao tác.
 * Ô ghim phải có lớp nền đặc nằm dưới màu tô, và không tự mang màu tô bán trong suốt.
 */
interface Row {
  id: number;
  name: string;
}

const columns: DataGridColumn<Row>[] = [
  { id: 'name', header: 'Tên', accessorKey: 'name' },
  { id: 'actions', header: 'Thao tác', pinned: 'right', cell: () => <button type="button">Sửa</button> },
];

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

const renderGrid = (className: string) =>
  render(
    <TooltipProvider>
      <BaseDataGrid<Row>
        data={[{ id: 1, name: 'Bùi Diệu Anh' }]}
        columns={columns}
        keyExtractor={(r) => String(r.id)}
        gridStorageKey="pinned_bg_test"
        enablePagination={false}
        selectable
        showStt
        rowHighlight={() => ({ className })}
      />
    </TooltipProvider>,
  );

describe('BaseDataGrid — nền ô ghim', () => {
  it.each(['bg-rose-50/55 dark:bg-rose-950/25', 'opacity-60'])(
    'ô ghim phải có nền đặc bên dưới màu tô "%s"',
    (tint) => {
      renderGrid(tint);

      const cell = screen.getByRole('button', { name: 'Sửa' }).closest('[class*="group/cell"]') as HTMLElement;
      expect(cell).toBeTruthy();
      expect(cell.className).not.toContain(tint.split(' ')[0]);

      const layers = [...cell.querySelectorAll(':scope > span[aria-hidden]')];
      expect(layers).toHaveLength(2);
      expect(layers[0].className).toContain('bg-white');
      expect(layers[0].className).toContain('-z-20');
      expect(layers[1].className).toContain(tint.split(' ')[0]);
      expect(layers[1].className).toContain('-z-10');
    },
  );

  it('ô STT / chọn dòng ghim trái cũng có nền đặc thay cho bg-inherit', () => {
    renderGrid('bg-rose-50/55 dark:bg-rose-950/25');

    const stt = document.querySelector('[title="Bấm để chọn toàn bộ hàng này"]') as HTMLElement;
    expect(stt.className).not.toContain('bg-inherit');
    const base = stt.querySelector(':scope > span[aria-hidden]');
    expect(base?.className).toContain('bg-white');
  });
});
