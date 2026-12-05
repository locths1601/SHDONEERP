import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AdvancedFilterPopover } from '../AdvancedFilterPopover';
import type { DataGridColumn } from '../../types';
import type { DataGridFilterCondition } from '../filterTypes';

interface Item {
  id: string;
  name: string;
  status: string;
  amount: number;
}

const columns: DataGridColumn<Item>[] = [
  { id: 'name', header: 'Tên', accessorKey: 'name', filterType: 'text' },
  {
    id: 'status',
    header: 'Trạng Thái',
    accessorKey: 'status',
    filterType: 'enum',
    filterOptions: [
      { label: 'Hoạt động', value: 'Active' },
      { label: 'Tạm dừng', value: 'Paused' },
    ],
  },
  { id: 'amount', header: 'Số tiền', accessorKey: 'amount', filterType: 'number' },
];

function FilterHost({
  initialFilters = [],
  onApplySpy,
}: {
  initialFilters?: DataGridFilterCondition[];
  onApplySpy: (f: DataGridFilterCondition[]) => void;
}) {
  const [filters, setFilters] = useState<DataGridFilterCondition[]>(initialFilters);

  const handleApply = (newFilters: DataGridFilterCondition[]) => {
    setFilters(newFilters);
    onApplySpy(newFilters);
  };

  return (
    <div>
      <div data-testid="applied-count">{filters.length}</div>
      <AdvancedFilterPopover<Item>
        columns={columns}
        appliedFilters={filters}
        onApplyFilters={handleApply}
        activeFilterCount={filters.length}
      />
    </div>
  );
}

describe('AdvancedFilterPopover UI & State Management Tests', () => {
  it('renders trigger button with badge showing active applied filters count', () => {
    const onApply = vi.fn();
    const initial: DataGridFilterCondition[] = [
      { id: '1', field: 'name', operator: 'contains', value: 'Alpha' },
    ];
    render(<FilterHost initialFilters={initial} onApplySpy={onApply} />);

    expect(screen.getByTitle('1 điều kiện đang hoạt động')).toBeInTheDocument();
  });

  it('opens popup, adds a new condition, but DOES NOT apply before clicking Áp dụng', async () => {
    const onApply = vi.fn();
    render(<FilterHost initialFilters={[]} onApplySpy={onApply} />);

    // Click filter trigger button
    const triggerBtn = screen.getByRole('button', { name: /bộ lọc/i });
    fireEvent.click(triggerBtn);

    // Popup opens
    expect(screen.getByText('Bộ lọc dữ liệu nâng cao')).toBeInTheDocument();
    expect(screen.getByText('Chưa có điều kiện lọc nào.')).toBeInTheDocument();

    // Click "Thêm điều kiện"
    const addBtn = screen.getByText('Thêm điều kiện');
    fireEvent.click(addBtn);

    // Draft condition row is added
    expect(screen.getByPlaceholderText('Nhập từ khóa...')).toBeInTheDocument();

    // Verify onApply has NOT been called yet! (Isolation of draft vs applied)
    expect(onApply).not.toHaveBeenCalled();
    expect(screen.getByTestId('applied-count')).toHaveTextContent('0');
  });

  it('clicking Hủy discards draft changes', async () => {
    const onApply = vi.fn();
    render(<FilterHost initialFilters={[]} onApplySpy={onApply} />);

    // Open popup
    fireEvent.click(screen.getByRole('button', { name: /bộ lọc/i }));

    // Add condition
    fireEvent.click(screen.getByText('Thêm điều kiện'));
    const input = screen.getByPlaceholderText('Nhập từ khóa...');
    fireEvent.change(input, { target: { value: 'Test query' } });

    // Click Hủy
    const cancelBtn = screen.getByRole('button', { name: 'Hủy' });
    fireEvent.click(cancelBtn);

    // onApply should not have been called
    expect(onApply).not.toHaveBeenCalled();
    expect(screen.getByTestId('applied-count')).toHaveTextContent('0');

    // Reopen popup - draft should have been discarded and reopened clean
    fireEvent.click(screen.getByRole('button', { name: /bộ lọc/i }));
    expect(screen.getByText('Chưa có điều kiện lọc nào.')).toBeInTheDocument();
  });

  it('clicking Áp dụng validates conditions and prevents applying invalid empty condition', async () => {
    const onApply = vi.fn();
    render(<FilterHost initialFilters={[]} onApplySpy={onApply} />);

    // Open popup
    fireEvent.click(screen.getByRole('button', { name: /bộ lọc/i }));

    // Add condition but leave text input empty
    fireEvent.click(screen.getByText('Thêm điều kiện'));

    // Click Áp dụng
    const applyBtn = screen.getByRole('button', { name: 'Áp dụng' });
    fireEvent.click(applyBtn);

    // Should show validation error inline
    expect(screen.getByText('Vui lòng nhập từ khóa tìm kiếm.')).toBeInTheDocument();

    // Should NOT have committed to onApply
    expect(onApply).not.toHaveBeenCalled();

    // Now type a valid text
    const input = screen.getByPlaceholderText('Nhập từ khóa...');
    fireEvent.change(input, { target: { value: 'Valid Keyword' } });

    // Click Áp dụng again
    fireEvent.click(applyBtn);

    // Now it should apply successfully!
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith([
      expect.objectContaining({
        field: 'name',
        operator: 'contains',
        value: 'Valid Keyword',
      }),
    ]);
  });

  it('clicking Xóa tất cả in popup only affects draft until Áp dụng is clicked', async () => {
    const onApply = vi.fn();
    const initial: DataGridFilterCondition[] = [
      { id: '1', field: 'name', operator: 'contains', value: 'Existing' },
    ];
    render(<FilterHost initialFilters={initial} onApplySpy={onApply} />);

    // Open popup
    fireEvent.click(screen.getByRole('button', { name: /bộ lọc/i }));

    // Click Xóa tất cả in popup header
    const clearAllBtn = screen.getByRole('button', { name: /xóa tất cả/i });
    fireEvent.click(clearAllBtn);

    // Draft is now empty
    expect(screen.getByText('Chưa có điều kiện lọc nào.')).toBeInTheDocument();

    // But onApply not called yet! (Applied count still 1)
    expect(onApply).not.toHaveBeenCalled();
    expect(screen.getByTestId('applied-count')).toHaveTextContent('1');

    // Click Áp dụng to commit the clear
    const applyBtn = screen.getByRole('button', { name: 'Áp dụng' });
    fireEvent.click(applyBtn);

    // Now onApply is called with []
    expect(onApply).toHaveBeenCalledWith([]);
    expect(screen.getByTestId('applied-count')).toHaveTextContent('0');
  });
});
