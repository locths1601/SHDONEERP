import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MultiProjectPicker } from '../MultiProjectPicker';

const mockProjects = [
  { id: 101, name: 'KART System', code: 'PRJ-775', department: 'Operations' },
  { id: 102, name: 'GARRYA Resort', code: 'PRJ-935', department: 'Hospitality' },
  { id: 103, name: 'KymDan Nệm', code: 'PRJ-273', department: 'Sales' },
  { id: 104, name: 'KymDan CR', code: 'KYMDAN', department: 'Customer Service' },
  { id: 105, name: 'Origin Project', code: 'ORIGIN', department: 'Core' },
];

describe('MultiProjectPicker Component', () => {
  it('renders compact trigger when no project is selected', () => {
    const onChange = vi.fn();
    render(
      <MultiProjectPicker
        projects={mockProjects}
        selectedProjectIds={[]}
        onChange={onChange}
        originProjectId={105}
      />
    );

    expect(screen.getByText('Phạm vi dự án (Multi-project)')).toBeInTheDocument();
    expect(screen.getByText('Tìm & chọn dự án bị ảnh hưởng...')).toBeInTheDocument();
    // Excluded origin project should not affect count
  });

  it('displays tags/chips for selected projects and allows quick removal', () => {
    const onChange = vi.fn();
    render(
      <MultiProjectPicker
        projects={mockProjects}
        selectedProjectIds={[101, 102]}
        onChange={onChange}
        originProjectId={105}
      />
    );

    // Badges / chips for selected projects
    expect(screen.getByText('PRJ-775')).toBeInTheDocument();
    expect(screen.getByText('KART System')).toBeInTheDocument();
    expect(screen.getByText('PRJ-935')).toBeInTheDocument();
    expect(screen.getByText('GARRYA Resort')).toBeInTheDocument();

    // Summary badge in header
    expect(screen.getByText('2 dự án ảnh hưởng')).toBeInTheDocument();

    // Quick remove button for a chip
    const removeKartBtn = screen.getByTitle('Gỡ bỏ KART System');
    expect(removeKartBtn).toBeInTheDocument();
    fireEvent.click(removeKartBtn);

    expect(onChange).toHaveBeenCalledWith([102]);
  });

  it('opens search popover, filters projects, and toggles selection', async () => {
    const onChange = vi.fn();
    render(
      <MultiProjectPicker
        projects={mockProjects}
        selectedProjectIds={[101]}
        onChange={onChange}
        originProjectId={105}
      />
    );

    // Click trigger to open dropdown
    const trigger = screen.getByText('Thêm dự án bị ảnh hưởng...');
    fireEvent.click(trigger);

    // Search input should appear
    const searchInput = await screen.findByPlaceholderText('Gõ mã hoặc tên dự án...');
    expect(searchInput).toBeInTheDocument();

    // Filter by Vietnamese unaccented search
    fireEvent.change(searchInput, { target: { value: 'kymdan' } });

    // Both KymDan projects should appear, others should be filtered out
    expect(screen.getByText('KymDan Nệm')).toBeInTheDocument();
    expect(screen.getByText('KymDan CR')).toBeInTheDocument();
    expect(screen.queryByText('GARRYA Resort')).not.toBeInTheDocument();

    // Select KymDan CR (id 104)
    const kymdanItem = screen.getByText('KymDan CR');
    fireEvent.click(kymdanItem);

    // Should call onChange with 101 and 104
    expect(onChange).toHaveBeenCalledWith([101, 104]);
  });
});
