import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  StudentSavedViewsBar,
  StudentSavedViewsRightControls,
} from '../components/StudentSavedViewsBar';
import type { UserWorkspaceView } from '../types/studentDirectory';

const customViews: UserWorkspaceView[] = [
  {
    id: 'v1',
    workspaceKey: 'student_directory',
    name: 'Học viên ưu tiên',
    isDefault: true,
    isPinned: true,
    configJson: '{}',
    displayOrder: 1,
    rowVersion: '1',
    createdAtUtc: '2026-11-29T00:00:00Z',
  },
];

describe('StudentSavedViewsBar dropdown & contextual Reset', () => {
  it('renders grouped dropdown with built-in views, custom views, save action and urgent Quá hạn chip', () => {
    const onSelectBuiltInView = vi.fn();
    const onOpenSaveViewModal = vi.fn();

    render(
      <StudentSavedViewsBar
        embedded
        hideRightControls
        currentViewType="all"
        userViews={customViews}
        totalCount={70}
        dossierSummary={{ overdueCount: 6, expiringSoonCount: 3 }}
        onSelectBuiltInView={onSelectBuiltInView}
        onSelectCustomView={vi.fn()}
        onOpenSaveViewModal={onOpenSaveViewModal}
        onEditCustomView={vi.fn()}
        onDeleteCustomView={vi.fn()}
        onSetDefaultCustomView={vi.fn()}
      />
    );

    const trigger = screen.getByRole('button', { name: 'Chọn chế độ xem danh sách học viên' });
    expect(trigger.textContent).toContain('Tất cả');
    expect(screen.getByText('Quá hạn')).toBeTruthy();

    fireEvent.click(trigger);

    expect(screen.getByText('Tiến độ & Cảnh báo hồ sơ')).toBeTruthy();
    expect(screen.getByText('Chất lượng dữ liệu & Tiếp nhận')).toBeTruthy();
    expect(screen.getByText('Học viên ưu tiên')).toBeTruthy();

    fireEvent.click(screen.getByText('Lưu chế độ xem hiện tại'));
    expect(onOpenSaveViewModal).toHaveBeenCalledTimes(1);
  });

  it('hides Đặt lại when hasActiveFilters is false and shows it when true', () => {
    const onResetFilters = vi.fn();
    const { rerender } = render(
      <StudentSavedViewsRightControls
        overviewOpen={false}
        onToggleOverview={vi.fn()}
        hasActiveFilters={false}
        onResetFilters={onResetFilters}
      />
    );

    expect(screen.queryByRole('button', { name: 'Đặt lại bộ lọc' })).toBeNull();

    rerender(
      <StudentSavedViewsRightControls
        overviewOpen={false}
        onToggleOverview={vi.fn()}
        hasActiveFilters={true}
        onResetFilters={onResetFilters}
      />
    );

    const resetBtn = screen.getByRole('button', { name: 'Đặt lại bộ lọc' });
    fireEvent.click(resetBtn);
    expect(onResetFilters).toHaveBeenCalledTimes(1);
  });
});
