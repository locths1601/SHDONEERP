import React from 'react';
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { BaseDataGrid } from '../BaseDataGrid';
import { FilterChip } from '../../InlineFilterChips';
import type { DataGridColumn } from '../types';

interface Row {
  id: number;
  name: string;
  dept: string;
  extra: string;
}

const rows: Row[] = [
  { id: 1, name: 'GARRYA', dept: 'DEPT-IT', extra: 'EXTRA-1' },
  { id: 2, name: 'KYMDAN', dept: 'DEPT-HR', extra: 'EXTRA-2' },
];

const baseColumns: DataGridColumn<Row>[] = [
  { id: 'name', header: 'Tên', accessorKey: 'name' },
  { id: 'dept', header: 'Phòng ban', accessorKey: 'dept' },
];

const extraColumn: DataGridColumn<Row> = { id: 'extra', header: 'Cột mới', accessorKey: 'extra' };

const KEY = 'test_grid';
const visKey = `ezhr_datagrid_visibility_${KEY}`;
const pinKey = `ezhr_datagrid_pinned_${KEY}`;

function Grid(props: { columns: DataGridColumn<Row>[] } & Record<string, any>) {
  return (
    <TooltipProvider>
      <BaseDataGrid<Row>
        data={rows}
        keyExtractor={(r) => String(r.id)}
        gridStorageKey={KEY}
        enablePagination={false}
        {...props}
      />
    </TooltipProvider>
  );
}

beforeEach(() => {
  localStorage.clear();
  // Desktop viewport: every max-width query is false (pinning is disabled on mobile).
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

afterEach(() => {
  vi.restoreAllMocks();
});

describe('BaseDataGrid — persisted column visibility (bug 1)', () => {
  it('legacy visible-id list: columns added later (after migration) are visible, also on next mount', () => {
    // Legacy shape: allow-list of visible ids.
    localStorage.setItem(visKey, JSON.stringify(['name', 'dept']));
    const { rerender, unmount } = render(<Grid columns={baseColumns} />);
    rerender(<Grid columns={[...baseColumns, extraColumn]} />);
    expect(screen.getByText('EXTRA-1')).toBeInTheDocument();
    expect(screen.getByText('GARRYA')).toBeInTheDocument();
    unmount();
    // Saved shape was migrated: a fresh mount with the new column keeps it visible.
    render(<Grid columns={[...baseColumns, extraColumn]} />);
    expect(screen.getByText('EXTRA-1')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(visKey) as string)).toMatchObject({ v: 2 });
  });

  it('keeps a legacy explicit hide (column known at save time) hidden', () => {
    localStorage.setItem(visKey, JSON.stringify(['name']));
    render(<Grid columns={baseColumns} />);
    expect(screen.queryByText('DEPT-IT')).not.toBeInTheDocument();
    expect(screen.getByText('GARRYA')).toBeInTheDocument();
  });

  it('shows columns added after mount (dynamic columns) with or without saved state', () => {
    const { rerender } = render(<Grid columns={baseColumns} />);
    expect(screen.queryByText('EXTRA-1')).not.toBeInTheDocument();
    rerender(<Grid columns={[...baseColumns, extraColumn]} />);
    expect(screen.getByText('EXTRA-1')).toBeInTheDocument();
  });

  it('persists only explicit user choices: a hidden column stays hidden, a new column still appears', () => {
    localStorage.setItem(visKey, JSON.stringify({ v: 2, hidden: ['dept'], shown: [] }));
    const { rerender } = render(<Grid columns={baseColumns} />);
    expect(screen.queryByText('DEPT-IT')).not.toBeInTheDocument();
    rerender(<Grid columns={[...baseColumns, extraColumn]} />);
    expect(screen.getByText('EXTRA-1')).toBeInTheDocument();
    expect(screen.queryByText('DEPT-IT')).not.toBeInTheDocument();
  });

  it('a column with hidden: true stays hidden by default, but an explicit "shown" choice wins', () => {
    const hiddenByDefault = { ...extraColumn, hidden: true };
    const { unmount } = render(<Grid columns={[...baseColumns, hiddenByDefault]} />);
    expect(screen.queryByText('EXTRA-1')).not.toBeInTheDocument();
    unmount();
    localStorage.setItem(visKey, JSON.stringify({ v: 2, hidden: [], shown: ['extra'] }));
    render(<Grid columns={[...baseColumns, hiddenByDefault]} />);
    expect(screen.getByText('EXTRA-1')).toBeInTheDocument();
  });

  it('ignores ids of columns that were removed from the definitions', () => {
    localStorage.setItem(visKey, JSON.stringify({ v: 2, hidden: ['gone'], shown: ['gone2'] }));
    localStorage.setItem(pinKey, JSON.stringify({ left: ['gone', 'name'], right: [] }));
    render(<Grid columns={baseColumns} />);
    expect(screen.getByText('GARRYA')).toBeInTheDocument();
    expect(screen.getByText('DEPT-IT')).toBeInTheDocument();
    expect(screen.getByText(/Đang cố định: 1 cột/)).toBeInTheDocument();
  });

  it('pins a newly added column declared pinned: "left" even when pinned state was saved earlier', () => {
    localStorage.setItem(pinKey, JSON.stringify({ v: 2, left: [], right: [], known: ['name', 'dept'] }));
    render(<Grid columns={[...baseColumns, { ...extraColumn, pinned: 'left' }]} />);
    expect(screen.getByText(/Đang cố định: 1 cột/)).toBeInTheDocument();
  });

  it('does not crash on corrupt or unexpected saved data', () => {
    localStorage.setItem(visKey, '{not json');
    localStorage.setItem(pinKey, JSON.stringify({ left: 'oops' }));
    render(<Grid columns={baseColumns} />);
    expect(screen.getByText('DEPT-IT')).toBeInTheDocument();

    localStorage.setItem(visKey, JSON.stringify({ v: 2, hidden: 'nope', shown: [1, null] }));
    render(<Grid columns={baseColumns} />);
    expect(screen.getAllByText('DEPT-IT').length).toBeGreaterThan(0);
  });

  it('does not crash when localStorage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceeded');
    });
    render(<Grid columns={[...baseColumns, extraColumn]} />);
    expect(screen.getByText('EXTRA-1')).toBeInTheDocument();
  });
});

describe('BaseDataGrid — customFilterChips (bug 2)', () => {
  it('renders customFilterChips inline in the toolbar row (no extra chip row)', () => {
    const onClear = vi.fn();
    render(
      <Grid
        columns={baseColumns}
        customFilterChips={<FilterChip label="Phòng: IT" onRemove={() => {}} />}
        onClearCustomFilterChips={onClear}
      />
    );
    const chip = screen.getByText('Phòng: IT');
    const toolbarRow = chip.closest('[data-datagrid-toolbar-row]');
    expect(toolbarRow).not.toBeNull();
    const chips = chip.closest('[data-inline-filter-chips]') as HTMLElement;
    expect(chips).not.toBeNull();
    // Chips live in the flex-1 min-w-0 left (scroll) area of the toolbar row.
    const left = chip.closest('[data-datagrid-toolbar-left]') as HTMLElement;
    expect(left).not.toBeNull();
    expect(left.className).toContain('min-w-0');
    expect(left.className).toContain('flex-1');
    expect(screen.queryByText('Đang lọc:', { selector: '.border-t *' })).toBeNull();

    fireEvent.click(within(chips).getByRole('button', { name: 'Xoá tất cả bộ lọc' }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('renders nothing extra when customFilterChips is empty', () => {
    const { container } = render(<Grid columns={baseColumns} customFilterChips={null} />);
    expect(container.querySelector('[data-inline-filter-chips]')).toBeNull();
  });
});

describe('BaseDataGrid — footer stays on one row (bug 3)', () => {
  it('footer is flex-nowrap with truncating texts and non-shrinking pagination', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, name: `N${i}`, dept: 'D', extra: 'E' }));
    render(
      <Grid
        columns={baseColumns}
        data={many}
        enablePagination={true}
        selectedIds={['1', '2', '3']}
        onSelectionChange={() => {}}
      />
    );
    const footer = screen.getByTestId('datagrid-footer');
    expect(footer.className).toContain('flex-nowrap');
    const selected = within(footer).getByText(/Đã chọn/);
    expect(selected.closest('[data-footer-summary]')?.className).toMatch(/min-w-0/);
    expect(selected.className).toMatch(/truncate/);
    const pager = within(footer).getByText(/Trang 1 \/ 2/).closest('[data-footer-pagination]') as HTMLElement;
    expect(pager).not.toBeNull();
    expect(pager.className).toContain('shrink-0');
    // Secondary label "Số hàng:" hidden on narrow widths, select keeps aria-label.
    expect(within(footer).getByText('Số hàng:').className).toMatch(/hidden/);
    expect(within(footer).getByLabelText('Số hàng mỗi trang')).toBeInTheDocument();
  });
});
