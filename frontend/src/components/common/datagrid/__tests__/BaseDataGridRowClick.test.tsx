import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { BaseDataGrid } from '../BaseDataGrid';
import type { DataGridColumn } from '../types';

/**
 * Hồi quy 13/12/2026: chế độ Excel (bật mặc định) gọi stopPropagation ở mọi lần bấm ô, nên onRowClick của dòng
 * không bao giờ chạy — bấm dòng ở Tài sản, Nhân viên, Lịch sử công tác… không mở chi tiết.
 * Bấm thường trên ô chỉ đọc phải tới onRowClick; thao tác Excel (Shift/Ctrl mở rộng chọn, ô sửa được) thì không.
 */
interface Row {
  id: number;
  name: string;
  note: string;
}

const readOnlyColumns: DataGridColumn<Row>[] = [
  { id: 'name', header: 'Tên', accessorKey: 'name' },
  { id: 'note', header: 'Ghi chú', accessorKey: 'note' },
];

// Có một cột sửa được thì cả lưới thành lưới sửa được: cột không khai readOnly cũng sửa được.
const editableColumns: DataGridColumn<Row>[] = [
  { id: 'name', header: 'Tên', accessorKey: 'name', readOnly: true },
  { id: 'note', header: 'Ghi chú', accessorKey: 'note', editable: true },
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

const renderGrid = (onRowClick: (r: Row) => void, enableExcelMode?: boolean, columns = readOnlyColumns) =>
  render(
    <TooltipProvider>
      <BaseDataGrid<Row>
        data={[{ id: 1, name: 'Bùi Diệu Anh', note: 'Ghi chú A' }]}
        columns={columns}
        keyExtractor={(r) => String(r.id)}
        gridStorageKey="row_click_test"
        enablePagination={false}
        enableExcelMode={enableExcelMode}
        onRowClick={onRowClick}
      />
    </TooltipProvider>,
  );

describe('BaseDataGrid — bấm dòng', () => {
  it.each([undefined, true, false])('bấm ô chỉ đọc gọi onRowClick (enableExcelMode=%s)', (excel) => {
    const onRowClick = vi.fn();
    renderGrid(onRowClick, excel);

    fireEvent.click(screen.getByText('Bùi Diệu Anh'));
    expect(onRowClick).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
  });

  it('chế độ Excel: Shift/Ctrl + bấm là mở rộng vùng chọn, không mở dòng', () => {
    const onRowClick = vi.fn();
    renderGrid(onRowClick);

    fireEvent.click(screen.getByText('Bùi Diệu Anh'), { shiftKey: true });
    fireEvent.click(screen.getByText('Bùi Diệu Anh'), { ctrlKey: true });
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('chế độ Excel, lưới sửa được: bấm ô sửa được không mở dòng, bấm ô chỉ đọc thì mở', () => {
    const onRowClick = vi.fn();
    renderGrid(onRowClick, true, editableColumns);

    fireEvent.click(screen.getByText('Ghi chú A'));
    expect(onRowClick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Bùi Diệu Anh'));
    expect(onRowClick).toHaveBeenCalledTimes(1);
  });
});
