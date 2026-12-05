import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const state = vi.hoisted(() => ({ canApprove: true, rows: [] as unknown[] }));

vi.mock('@/hooks/usePermission', async (orig) => ({
  ...(await orig<typeof import('@/hooks/usePermission')>()),
  useHasPermission: () => state.canApprove,
}));
vi.mock('@/features/hrm-actions', () => ({
  BatchDetailDrawer: () => null,
  PendingHrActionsPanel: () => <div>hr-actions-panel</div>,
  usePendingHrActions: () => ({ data: [] }),
}));
// Tab mở rộng của module khác (vd. chấm công) không thuộc phạm vi test này — và không được gọi API thật.
vi.mock('@/features/approval-inbox', () => ({ useApprovalInboxTabs: () => [], visibleApprovalInboxTabs: () => [] }));
vi.mock('../components', () => ({ OffboardingCaseDrawer: () => null }));
vi.mock('../api', async (orig) => ({
  ...(await orig<typeof import('../api')>()),
  useOffboardingInbox: () => ({ data: [], isLoading: false, isError: false, error: null, refetch: vi.fn() }),
}));
vi.mock('../hrBatchApprovals', async (orig) => ({
  ...(await orig<typeof import('../hrBatchApprovals')>()),
  usePendingHrBatches: () => ({ data: { rows: state.rows, scopeUnknown: false }, isLoading: false, isError: false, error: null, refetch: vi.fn() }),
}));

import { ApprovalInboxPage } from '../pages/ApprovalInboxPage';

const renderAt = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}><ApprovalInboxPage /></MemoryRouter>
    </QueryClientProvider>,
  );

describe('ApprovalInboxPage — ?tab=hr-batches', () => {
  it('có quyền duyệt: hiện tab "Đợt biến động" và trạng thái trống', () => {
    state.canApprove = true;
    renderAt('/approvals?tab=hr-batches');
    expect(screen.getAllByText('Đợt biến động').length).toBeGreaterThan(0);
    expect(screen.getByText('Không có đợt nào chờ bạn duyệt')).toBeTruthy();
  });

  it('không có quyền duyệt: ẩn tab, quay về tab đơn nghỉ việc', () => {
    state.canApprove = false;
    renderAt('/approvals?tab=hr-batches');
    expect(screen.queryByText('Đợt biến động')).toBeNull();
    expect(screen.getByText('Không có đơn nào chờ bạn duyệt')).toBeTruthy();
  });
});
