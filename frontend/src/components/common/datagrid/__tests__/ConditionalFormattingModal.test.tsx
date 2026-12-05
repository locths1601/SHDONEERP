import React, { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ConditionalFormattingModal } from '../ConditionalFormattingModal';
import type { ConditionalColorRule, DataGridColumn } from '../types';

interface Row {
  id: number;
  name: string;
  status: string;
}

const data: Row[] = [
  { id: 1, name: 'A', status: 'InProgress' },
  { id: 2, name: 'B', status: 'InProgress' },
  { id: 3, name: 'C', status: 'Done' },
];

const columns: DataGridColumn<Row>[] = [
  { id: 'name', header: 'Tên', accessorKey: 'name' },
  {
    id: 'status',
    header: 'Trạng thái',
    accessorKey: 'status',
    editorType: 'select',
    editorOptions: [
      { label: 'Đang làm', value: 'InProgress' },
      { label: 'Hoàn thành', value: 'Done' },
    ],
  },
];

let latest: ConditionalColorRule[] = [];

function Host({ initial = [] as ConditionalColorRule[] }) {
  const [rules, setRules] = useState<ConditionalColorRule[]>(initial);
  latest = rules;
  return (
    <ConditionalFormattingModal<Row>
      open
      onOpenChange={() => {}}
      rules={rules}
      onRulesChange={setRules}
      columns={columns}
      data={data}
    />
  );
}

describe('ConditionalFormattingModal', () => {
  it('lets the user pick a column to give each value its own color', () => {
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: /Mỗi trạng thái một màu/ }));

    expect(latest).toHaveLength(1);
    expect(latest[0].kind).toBe('value_map');
    expect(Object.keys(latest[0].valueColors ?? {})).toEqual(['InProgress', 'Done']);
    // Category values are listed with their labels, the new rule opens for editing
    expect(screen.getByRole('button', { name: /Đổi màu cho "Đang làm"/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Đổi màu cho "Hoàn thành"/ })).toBeInTheDocument();
    expect(screen.getByText('3 dòng')).toBeInTheDocument();
  });

  it('suggests one-click highlights from the data (done status)', () => {
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: /Làm mờ việc đã xong/ }));

    expect(latest).toHaveLength(1);
    expect(latest[0].conditions?.[0]).toMatchObject({ field: 'status', operator: 'in', value: ['Done'] });
    expect(screen.getByText('1 dòng')).toBeInTheDocument();
  });

  it('custom condition on a select column shows values as clickable chips', () => {
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: /Tự đặt điều kiện/ }));

    expect(latest[0].conditions?.[0]).toMatchObject({ field: 'status', operator: 'in', value: [] });
    expect(screen.getByRole('combobox', { name: 'Điều kiện' })).toHaveValue('in');
    expect(screen.getByText('Chưa khớp dòng nào')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Đang làm' }));
    expect(latest[0].conditions?.[0].value).toEqual(['InProgress']);
    expect(screen.getByText('2 dòng')).toBeInTheDocument();
  });

  it('adds a second condition and switches to "any"', () => {
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: /Tự đặt điều kiện/ }));
    fireEvent.click(screen.getByText('Thêm điều kiện'));
    expect(latest[0].conditions).toHaveLength(2);

    fireEvent.click(screen.getByRole('radio', { name: 'đúng một trong' }));
    expect(latest[0].match).toBe('any');
  });

  it('shows legacy rules as a readable sentence and counts their matches', () => {
    render(
      <Host
        initial={[{ id: 'legacy', color: '#FEF3C7', scope: 'row', field: 'status', operator: 'equals', value: 'Done', enabled: true }]}
      />
    );
    expect(screen.getByText('1 dòng')).toBeInTheDocument();
    expect(screen.getByText('Hoàn thành')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Chỉnh sửa quy tắc' }));
    expect(screen.getByRole('combobox', { name: 'Điều kiện' })).toHaveValue('equals');
  });

  it('turns a rule off with the switch', () => {
    render(
      <Host
        initial={[{ id: 'r', color: '#FEF3C7', scope: 'row', field: 'status', operator: 'equals', value: 'Done', enabled: true }]}
      />
    );
    fireEvent.click(screen.getByRole('switch', { name: 'Bật/tắt quy tắc' }));
    expect(latest[0].enabled).toBe(false);
    expect(screen.getByText('Đang tắt')).toBeInTheDocument();
  });
});
