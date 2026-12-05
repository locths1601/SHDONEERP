import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { BaseDataGrid } from '../BaseDataGrid';
import type { DataGridColumn, DataGridGroupOption } from '../types';

interface Row {
  id: number;
  name: string;
  status: string;
}

const rows: Row[] = [
  { id: 1, name: 'GARRYA', status: 'InProgress' },
  { id: 2, name: 'KYMDAN', status: 'InProgress' },
  { id: 3, name: 'ACME', status: 'Completed' },
];

const columns: DataGridColumn<Row>[] = [
  { id: 'name', header: 'Tên', accessorKey: 'name' },
  { id: 'status', header: 'Trạng thái', accessorKey: 'status' },
];

const groupOptions: DataGridGroupOption[] = [
  {
    key: 'status',
    label: 'Trạng thái',
    getGroupKey: (row: any) => row.status,
    getGroupLabel: (row: any) =>
      row.status === 'InProgress' ? 'Đang triển khai' : 'Hoàn thành',
  },
];

function renderGrid(extraProps: Record<string, any> = {}) {
  return render(
    <TooltipProvider>
      <BaseDataGrid<Row>
        data={rows}
        columns={columns}
        keyExtractor={(r) => String(r.id)}
        groupBy="status"
        groupOptions={groupOptions}
        enablePagination={false}
        {...extraProps}
      />
    </TooltipProvider>
  );
}

describe('BaseDataGrid — group collapse/expand', () => {
  it('collapses and expands a group when the header row is clicked (default header)', () => {
    renderGrid();

    const header = screen.getByTestId('datagrid-group-header-InProgress');
    expect(header).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('GARRYA')).toBeInTheDocument();

    fireEvent.click(header);
    expect(header).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('GARRYA')).not.toBeInTheDocument();

    fireEvent.click(header);
    expect(header).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('GARRYA')).toBeInTheDocument();
  });

  // Regression: screens that supply renderGroupHeader (ProjectsPage, FeaturesPage) used to
  // lose collapsing entirely because the header row's onClick was skipped for them.
  it('still collapses when the screen supplies its own renderGroupHeader', () => {
    renderGrid({
      renderGroupHeader: ({ group, isCollapsed }: any) => (
        <div>
          <span>{isCollapsed ? '▶' : '▼'}</span>
          <span>{group.groupLabel}</span>
        </div>
      ),
    });

    const header = screen.getByTestId('datagrid-group-header-InProgress');
    expect(screen.getByText('Đang triển khai')).toBeInTheDocument();
    expect(screen.getByText('GARRYA')).toBeInTheDocument();

    fireEvent.click(header);
    expect(screen.queryByText('GARRYA')).not.toBeInTheDocument();
    expect(header).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(header);
    expect(screen.getByText('GARRYA')).toBeInTheDocument();
  });

  it('does not collapse when an action inside a custom header stops propagation', () => {
    const onAction = vi.fn();

    renderGrid({
      renderGroupHeader: ({ group }: any) => (
        <div>
          <span>{group.groupLabel}</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAction();
            }}
          >
            Thêm dòng
          </button>
        </div>
      ),
    });

    const header = screen.getByTestId('datagrid-group-header-InProgress');
    fireEvent.click(screen.getAllByRole('button', { name: 'Thêm dòng' })[0]);

    expect(onAction).toHaveBeenCalledTimes(1);
    expect(header).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('GARRYA')).toBeInTheDocument();
  });

  it('toggles with the keyboard (Enter / Space)', () => {
    renderGrid();
    const header = screen.getByTestId('datagrid-group-header-Completed');

    fireEvent.keyDown(header, { key: 'Enter' });
    expect(header).toHaveAttribute('aria-expanded', 'false');

    fireEvent.keyDown(header, { key: ' ' });
    expect(header).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('BaseDataGrid — sub-groups (getSubGroupKey)', () => {
  interface SubRow { id: number; name: string; module: string; group: string }
  const subRows: SubRow[] = [
    { id: 1, name: 'Nghỉ phép', module: 'Chấm công', group: 'Đơn từ' },
    { id: 2, name: 'Ca làm', module: 'Chấm công', group: 'Ca kíp' },
    { id: 3, name: 'Đi muộn', module: 'Chấm công', group: 'Đơn từ' },
    { id: 4, name: 'Bảng lương', module: 'Tiền lương', group: 'Chưa phân nhóm' },
  ];
  const subOptions: DataGridGroupOption[] = [
    {
      key: 'moduleGroup',
      label: 'Phân hệ › Nhóm',
      getGroupKey: (r: any) => r.module,
      getSubGroupKey: (r: any) => r.group,
    },
  ];
  const renderSub = () =>
    render(
      <TooltipProvider>
        <BaseDataGrid<SubRow>
          data={subRows}
          columns={[{ id: 'name', header: 'Tên', accessorKey: 'name' }]}
          keyExtractor={(r) => String(r.id)}
          groupBy="moduleGroup"
          groupOptions={subOptions}
          enablePagination={false}
        />
      </TooltipProvider>
    );

  it('renders sub-group headers under each group, sorted by label', () => {
    renderSub();
    const caKip = screen.getByTestId('datagrid-subgroup-header-Chấm công-Ca kíp');
    const donTu = screen.getByTestId('datagrid-subgroup-header-Chấm công-Đơn từ');
    expect(caKip.compareDocumentPosition(donTu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId('datagrid-subgroup-header-Tiền lương-Chưa phân nhóm')).toBeInTheDocument();
  });

  it('collapses one sub-group without hiding its siblings', () => {
    renderSub();
    const donTu = screen.getByTestId('datagrid-subgroup-header-Chấm công-Đơn từ');
    fireEvent.click(donTu);
    expect(donTu).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Nghỉ phép')).not.toBeInTheDocument();
    expect(screen.queryByText('Đi muộn')).not.toBeInTheDocument();
    expect(screen.getByText('Ca làm')).toBeInTheDocument();
  });

  it('collapsing the parent group hides its sub-groups', () => {
    renderSub();
    fireEvent.click(screen.getByTestId('datagrid-group-header-Chấm công'));
    expect(screen.queryByTestId('datagrid-subgroup-header-Chấm công-Ca kíp')).not.toBeInTheDocument();
    expect(screen.getByText('Bảng lương')).toBeInTheDocument();
  });
});
