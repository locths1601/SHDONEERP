import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { BaseDataGrid } from '../BaseDataGrid';
import type { CellChange, DataGridColumn } from '../types';

/**
 * Chọn một giá trị từ ô chọn (dropdown) của lưới Excel: ô chọn đóng lại rồi biến mất, nên tiêu điểm phải về lại lưới.
 * Trước đây tiêu điểm rơi về `body` nên Ctrl+Z ngay sau khi chọn không làm gì (QA "Sửa trên lưới", 07/12/2026).
 */

interface Row {
  id: number;
  code: string;
}

const columns: DataGridColumn<Row>[] = [
  {
    id: 'code',
    header: 'Mã',
    accessorKey: 'code',
    editable: true,
    editorType: 'select',
    editorOptions: [
      { value: 'A', label: 'A' },
      { value: 'B', label: 'B' },
    ],
    cell: ({ value }) => <span data-testid="code-cell">{String(value)}</span>,
  },
];

const Grid: React.FC<{ onCellsChange: (changes: CellChange<Row>[]) => void }> = ({ onCellsChange }) => {
  const [data, setData] = React.useState<Row[]>([{ id: 1, code: 'A' }]);
  return (
    <TooltipProvider>
      <BaseDataGrid<Row>
        data={data}
        columns={columns}
        keyExtractor={(r) => String(r.id)}
        enablePagination={false}
        enableExcelMode
        editable
        allowHistory
        onCellsChange={(changes) => {
          onCellsChange(changes);
          setData((prev) => prev.map((r) => ({ ...r, code: String(changes.find((c) => c.rowKey === String(r.id))?.newValue ?? r.code) })));
        }}
      />
    </TooltipProvider>
  );
};

beforeEach(() => {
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
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

describe('BaseDataGrid — tiêu điểm sau khi chọn giá trị trong ô chọn', () => {
  it('select_commit_returns_focus_to_grid_so_ctrl_z_undoes', async () => {
    const onCellsChange = vi.fn();
    render(<Grid onCellsChange={onCellsChange} />);

    fireEvent.doubleClick(screen.getByTestId('code-cell'));
    fireEvent.mouseDown(await screen.findByRole('option', { name: 'B' }));
    await waitFor(() => expect(screen.getByTestId('code-cell')).toHaveTextContent('B'));

    // Ô chọn đã đóng: tiêu điểm phải nằm trong lưới, không rơi về body.
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
    fireEvent.keyDown(document.activeElement!, { key: 'z', ctrlKey: true });

    await waitFor(() => expect(screen.getByTestId('code-cell')).toHaveTextContent('A'));
  });
});
