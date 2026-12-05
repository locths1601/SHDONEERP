import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { defineApprovalInboxTab } from '../contract';

const state = vi.hoisted(() => ({ taItems: [] as unknown[] }));

// Trang có sẵn: không có việc nào ở các tab cũ.
vi.mock('@/hooks/usePermission', async (orig) => ({ ...(await orig<typeof import('@/hooks/usePermission')>()), useHasPermission: () => false }));
vi.mock('@/features/hrm-actions', () => ({
  BatchDetailDrawer: () => null,
  PendingHrActionsPanel: () => <div>hr-actions-panel</div>,
  usePendingHrActions: () => ({ data: [] }),
}));
vi.mock('@/features/hrm-offboarding/components', () => ({ OffboardingCaseDrawer: () => null }));
vi.mock('@/features/hrm-offboarding/api', async (orig) => ({
  ...(await orig<typeof import('@/features/hrm-offboarding/api')>()),
  useOffboardingInbox: () => ({ data: [], isLoading: false, isError: false, error: null, refetch: vi.fn() }),
}));
vi.mock('@/features/hrm-offboarding/hrBatchApprovals', async (orig) => ({
  ...(await orig<typeof import('@/features/hrm-offboarding/hrBatchApprovals')>()),
  usePendingHrBatches: () => ({ data: { rows: [], scopeUnknown: false }, isLoading: false, isError: false, error: null, refetch: vi.fn() }),
}));
// Tab TA thật, chỉ thay lời gọi API.
vi.mock('@/features/ta/requests/services/taRequestsService', () => ({
  taLeaveRequestService: {},
  myTaRequestService: { approvals: () => Promise.resolve(state.taItems) },
}));

import { ApprovalInboxPage } from '@/features/hrm-offboarding/pages/ApprovalInboxPage';
import { APPROVAL_INBOX_TABS, sortApprovalInboxTabs, visibleApprovalInboxTabs } from '../registry';

const Panel = () => null;
const tab = (id: string, order: number) => defineApprovalInboxTab({ id, label: id, order, useCount: () => 0, Panel });

const renderAt = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <ApprovalInboxPage />
      </MemoryRouter>
    </QueryClientProvider>
  );

const pendingLeave = {
  requestType: 'Leave',
  requestId: 'r1',
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  department: 'Phòng Kế toán',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  title: 'Phép năm',
  fromDate: '2026-12-07T00:00:00',
  toDate: '2026-12-08T00:00:00',
  totalDays: 2,
  totalMinutes: 960,
  reason: 'Về quê',
  submittedAtUtc: '2026-12-05T02:00:00Z',
  assignedToMe: true,
  rowVersionBase64: 'rv1',
};

describe('điểm mở rộng của hộp "Chờ tôi duyệt"', () => {
  it('xếp tab mở rộng theo `order`, bằng nhau thì theo id', () => {
    expect(sortApprovalInboxTabs([tab('b', 20), tab('z', 10), tab('a', 20)]).map((t) => t.id)).toEqual(['z', 'a', 'b']);
  });

  it('tab mở rộng chỉ hiện khi có việc đang chờ hoặc đang được mở qua URL', () => {
    const tabs = [{ id: 'ta', count: 0 }, { id: 'x', count: 3 }];
    expect(visibleApprovalInboxTabs(tabs, null).map((t) => t.id)).toEqual(['x']);
    expect(visibleApprovalInboxTabs(tabs, 'ta').map((t) => t.id)).toEqual(['ta', 'x']);
  });

  it('tự nạp tab của module chấm công (features/ta/requests/approvalInboxTab.tsx), id không trùng', () => {
    const ids = APPROVAL_INBOX_TABS.map((t) => t.id);
    expect(ids).toContain('ta');
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).not.toEqual(expect.arrayContaining(['offboarding', 'hr-actions', 'hr-batches']));
  });
});

describe('trang /approvals với tab TA', () => {
  it('không có đơn chấm công nào chờ: không hiện tab TA, trang như cũ', async () => {
    state.taItems = [];
    renderAt('/approvals');

    expect(await screen.findByText('Không có đơn nào chờ bạn duyệt')).toBeTruthy();
    expect(screen.queryByText('Đơn chấm công')).toBeNull();
    expect(screen.getByText('0 việc')).toBeTruthy();
  });

  it('có đơn chờ: hiện tab TA kèm số đếm và cộng vào tổng số việc; tab mặc định vẫn là đơn nghỉ việc', async () => {
    state.taItems = [pendingLeave];
    renderAt('/approvals');

    expect((await screen.findAllByText('Đơn chấm công')).length).toBeGreaterThan(0);
    expect(screen.getByText('1 việc')).toBeTruthy();
    expect(screen.getByText('Không có đơn nào chờ bạn duyệt')).toBeTruthy();
  });

  it('?tab=ta mở nội dung của tab TA', async () => {
    state.taItems = [pendingLeave];
    renderAt('/approvals?tab=ta');

    expect(await screen.findByText('Nguyễn Văn A')).toBeTruthy();
    expect(screen.getByText(/Phép năm · 07\/12\/2026 → 08\/12\/2026 · 2 ngày/)).toBeTruthy();
    expect(screen.queryByText('Không có đơn nào chờ bạn duyệt')).toBeNull();
  });

  it('?tab=ta khi không còn đơn nào: vẫn mở tab TA với trạng thái trống', async () => {
    state.taItems = [];
    renderAt('/approvals?tab=ta');

    expect(await screen.findByText('Không có đơn chấm công nào chờ bạn duyệt')).toBeTruthy();
  });
});
