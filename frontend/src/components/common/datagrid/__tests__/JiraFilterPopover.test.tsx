import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { JiraFilterPopover } from '../JiraFilterPopover';
import type { DataGridColumn } from '../types';

interface TestItem {
  id: number;
  code: string;
  name: string;
  category: string;
  priority: string;
  score: number;
  dueDate: string;
  secretCol?: string;
}

const mockColumns: DataGridColumn<TestItem>[] = [
  {
    id: 'code',
    header: 'Mã số',
    filterType: 'text',
  },
  {
    id: 'name',
    header: 'Tên đối tượng',
    filterType: 'text',
  },
  {
    id: 'category',
    header: 'Danh mục',
    filterType: 'enum',
    filterOptions: [
      { value: 'IT', label: 'Công nghệ thông tin' },
      { value: 'HR', label: 'Nhân sự' },
      { value: 'FIN', label: 'Tài chính' },
    ],
  },
  {
    id: 'priority',
    header: 'Mức ưu tiên',
    filterType: 'enum',
    filterOptions: [
      { value: 'High', label: 'Cao' },
      { value: 'Medium', label: 'Trung bình' },
      { value: 'Low', label: 'Thấp' },
    ],
  },
  {
    id: 'score',
    header: 'Điểm số',
    filterType: 'number',
  },
  {
    id: 'dueDate',
    header: 'Hạn chót',
    filterType: 'date',
  },
  {
    id: 'secretCol',
    header: 'Cột ẩn không lọc',
    filterable: false,
  },
];

const mockData: TestItem[] = [
  { id: 1, code: 'T-01', name: 'Item 1', category: 'IT', priority: 'High', score: 10, dueDate: '2026-12-01' },
  { id: 2, code: 'T-02', name: 'Item 2', category: 'HR', priority: 'Low', score: 5, dueDate: '2026-12-15' },
];

describe('Common JiraFilterPopover Component', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders trigger button and opens popover', () => {
    render(
      <JiraFilterPopover
        columns={mockColumns}
        data={mockData}
        state={{}}
        onChange={vi.fn()}
        onReset={vi.fn()}
        matchCount={2}
      />
    );

    const triggerBtn = screen.getByRole('button', { name: /Bộ lọc/i });
    expect(triggerBtn).toBeInTheDocument();

    fireEvent.click(triggerBtn);

    // Popover content should be visible
    expect(screen.getByText(/Cơ bản/i)).toBeInTheDocument();
    expect(screen.getByText(/Bộ lọc đã lưu/i)).toBeInTheDocument();
    expect(screen.getByText(/công việc phù hợp/i)).toBeInTheDocument();
  });

  it('automatically derives filter fields from DataGrid columns and excludes unfilterable columns', () => {
    render(
      <JiraFilterPopover
        columns={mockColumns}
        data={mockData}
        state={{}}
        onChange={vi.fn()}
        onReset={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Bộ lọc/i }));

    // Eligible columns should appear in the pinned list or available to add
    expect(screen.getAllByText('Mã số').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('button', { name: 'Danh mục' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mức ưu tiên' })).toBeInTheDocument();

    // Column with filterable: false should NOT appear
    expect(screen.queryByText('Cột ẩn không lọc')).not.toBeInTheDocument();
  });

  it('allows adding an unpinned DataGrid column via "+ Thêm trường lọc"', () => {
    render(
      <JiraFilterPopover
        columns={mockColumns}
        data={mockData}
        state={{}}
        onChange={vi.fn()}
        onReset={vi.fn()}
        defaultPinnedFieldIds={['code', 'name']}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Bộ lọc/i }));

    // Initially "Danh mục" is not in the default pinned list
    expect(screen.queryByRole('button', { name: 'Danh mục' })).not.toBeInTheDocument();

    // Click "+ Thêm trường lọc"
    const addFieldBtn = screen.getByText(/Thêm trường lọc/i);
    fireEvent.click(addFieldBtn);

    // Available fields should now be listed in the dropdown
    const categoryToAddBtn = screen.getByRole('button', { name: /Danh mục/i });
    expect(categoryToAddBtn).toBeInTheDocument();

    // Click to add
    fireEvent.click(categoryToAddBtn);

    // Now "Danh mục" should be pinned and active
    expect(screen.getByRole('button', { name: 'Danh mục' })).toBeInTheDocument();
  });

  it('selects option in right pane and triggers onChange with field key and value', () => {
    const onChange = vi.fn();
    render(
      <JiraFilterPopover
        columns={mockColumns}
        data={mockData}
        state={{}}
        onChange={onChange}
        onReset={vi.fn()}
        defaultPinnedFieldIds={['category']}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Bộ lọc/i }));

    // Right pane should show category options
    const itOption = screen.getByRole('button', { name: /Công nghệ thông tin/i });
    expect(itOption).toBeInTheDocument();

    fireEvent.click(itOption);
    expect(onChange).toHaveBeenCalledWith({ category: 'IT' });
  });

  it('supports custom presets and saving custom filter to localStorage', () => {
    const onChange = vi.fn();
    const presets = [
      { id: 'p-it', name: 'Nhóm Công nghệ', patch: { category: 'IT' } },
    ];

    render(
      <JiraFilterPopover
        columns={mockColumns}
        data={mockData}
        state={{ category: 'HR' }}
        activeCount={1}
        onChange={onChange}
        onReset={vi.fn()}
        presets={presets}
        storageKey="test_grid_filters"
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Bộ lọc/i }));

    // Switch to Saved tab
    const savedTab = screen.getByText(/Bộ lọc đã lưu/i);
    fireEvent.click(savedTab);

    // Preset should be visible and clickable
    const presetBtn = screen.getByText('Nhóm Công nghệ');
    expect(presetBtn).toBeInTheDocument();
    fireEvent.click(presetBtn);
    expect(onChange).toHaveBeenCalledWith({ category: 'IT' });
  });

  it('allows saving current active filter as a new custom filter and deleting it', () => {
    const onChange = vi.fn();

    render(
      <JiraFilterPopover
        columns={mockColumns}
        data={mockData}
        state={{ category: 'IT', priority: 'High' }}
        activeCount={2}
        onChange={onChange}
        onReset={vi.fn()}
        storageKey="test_grid_filters_custom"
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Bộ lọc/i }));

    // Click "Lưu" button in header
    const saveTriggerBtn = screen.getByTitle(/Lưu bộ lọc hiện tại để dùng lại sau/i);
    expect(saveTriggerBtn).toBeInTheDocument();
    fireEvent.click(saveTriggerBtn);

    // Type filter name and save
    const nameInput = screen.getByPlaceholderText(/VD: Task quan trọng tuần này.../i);
    fireEvent.change(nameInput, { target: { value: 'Bộ lọc QA Test' } });

    const confirmSaveBtn = screen.getByRole('button', { name: 'Lưu' });
    fireEvent.click(confirmSaveBtn);

    // Verify filter saved in localStorage
    const savedInStorage = JSON.parse(localStorage.getItem('test_grid_filters_custom') || '[]');
    expect(savedInStorage.length).toBe(1);
    expect(savedInStorage[0].name).toBe('Bộ lọc QA Test');
    expect(savedInStorage[0].patch).toEqual({ category: 'IT', priority: 'High' });

    // Custom filter button should be rendered in Saved tab
    expect(screen.getByText('Bộ lọc QA Test')).toBeInTheDocument();

    // Click delete custom filter button
    const deleteBtn = screen.getByTitle('Xóa bộ lọc đã lưu này');
    fireEvent.click(deleteBtn);

    // Should be removed from localStorage
    const updatedStorage = JSON.parse(localStorage.getItem('test_grid_filters_custom') || '[]');
    expect(updatedStorage.length).toBe(0);
  });

  it('handles number and date filter inputs in right pane', () => {
    const onChange = vi.fn();

    render(
      <JiraFilterPopover
        columns={mockColumns}
        data={mockData}
        state={{}}
        onChange={onChange}
        onReset={vi.fn()}
        defaultPinnedFieldIds={['score', 'dueDate']}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Bộ lọc/i }));

    // Select "Điểm số" (number filter)
    const scoreFieldBtn = screen.getByRole('button', { name: 'Điểm số' });
    fireEvent.click(scoreFieldBtn);

    // Right pane shows number input
    const numberInput = screen.getByPlaceholderText(/Nhập số.../i);
    fireEvent.change(numberInput, { target: { value: '25' } });
    expect(onChange).toHaveBeenCalledWith({ score: 25 });

    // Select "Hạn chót" (date filter)
    const dueDateFieldBtn = screen.getByRole('button', { name: 'Hạn chót' });
    fireEvent.click(dueDateFieldBtn);

    // Click "Hôm nay" quick date preset
    const todayBtn = screen.getByRole('button', { name: 'Hôm nay' });
    fireEvent.click(todayBtn);
    const todayStr = new Date().toISOString().split('T')[0];
    expect(onChange).toHaveBeenCalledWith({ dueDate: todayStr });
  });

  it('supports Shift + F keyboard shortcut to toggle popover open and closed', () => {
    render(
      <JiraFilterPopover
        columns={mockColumns}
        data={mockData}
        state={{}}
        onChange={vi.fn()}
        onReset={vi.fn()}
      />
    );

    // Press Shift + F
    fireEvent.keyDown(window, { key: 'F', shiftKey: true });
    expect(screen.getByText(/Cơ bản/i)).toBeInTheDocument();

    // Press Shift + F again
    fireEvent.keyDown(window, { key: 'F', shiftKey: true });
    expect(screen.queryByText(/Cơ bản/i)).not.toBeInTheDocument();
  });
});
