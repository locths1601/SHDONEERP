import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const state = vi.hoisted(() => ({
  taItems: [] as unknown[],
  todayItems: [] as { code: string; count: number; urgentCount: number }[],
}));

vi.mock('@/stores/authStore', () => ({
  useAuthStore: (sel: (s: unknown) => unknown) => sel({ user: { isAdmin: false }, hasPermission: () => false }),
}));
vi.mock('@/features/approval-inbox', () => ({ useApprovalInboxTabs: () => [] }));
vi.mock('@/features/ta/requests/services/taRequestsService', () => ({
  taLeaveRequestService: {},
  myTaRequestService: { approvals: () => Promise.resolve(state.taItems) },
}));
vi.mock('@/lib/apiClient', () => ({
  apiClient: { get: () => Promise.resolve({ today: '2026-12-06', items: state.todayItems }) },
}));
vi.mock('@/features/hrm-shared/EmployeeNameTag', () => ({
  EmployeeNameTag: ({ name, code }: { name: string; code?: string }) => <span>{`${name} · ${code}`}</span>,
}));

import { PendingApprovalsPanel } from '../MyWorkPanels';

const renderPanel = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <PendingApprovalsPanel />
      </MemoryRouter>
    </QueryClientProvider>
  );

const leave = (id: string, name: string, submittedAtUtc: string) => ({
  requestType: 'Leave',
  requestId: id,
  employeeId: `e-${id}`,
  employeeCode: `NV${id}`,
  employeeName: name,
  department: null,
  legalEntityId: 'le1',
  legalEntityName: null,
  title: 'Phép năm',
  fromDate: '2026-12-07T00:00:00',
  toDate: '2026-12-07T00:00:00',
  totalDays: 1,
  totalMinutes: 480,
  reason: null,
  submittedAtUtc,
  assignedToMe: true,
  rowVersionBase64: 'rv',
});

describe('trang chủ — khối "Chờ tôi duyệt"', () => {
  it('không có việc nào: báo không ai đang chờ', async () => {
    state.taItems = [];
    state.todayItems = [];
    renderPanel();
    expect(await screen.findByText('Không có ai đang chờ bạn duyệt.')).toBeInTheDocument();
  });

  it('liệt kê người đang chờ (lâu nhất trước) và cộng tổng mọi loại việc chờ duyệt', async () => {
    state.taItems = [leave('2', 'Trần Thị B', '2026-12-05T02:00:00Z'), leave('1', 'Nguyễn Văn A', '2026-11-30T02:00:00Z')];
    state.todayItems = [
      { code: 'HR_ACTION_APPROVAL', count: 3, urgentCount: 0 },
      { code: 'OFFBOARDING_APPROVAL', count: 0, urgentCount: 0 },
    ];
    renderPanel();

    const people = await screen.findAllByText(/· NV\d/);
    expect(people.map((p) => p.textContent)).toEqual(['Nguyễn Văn A · NV1', 'Trần Thị B · NV2']);
    expect(screen.getByLabelText('5 việc đang chờ')).toHaveTextContent('5');
    expect(screen.getByRole('link', { name: /Đơn chấm công\s*2/ })).toHaveAttribute('href', '/approvals?tab=ta');
    expect(screen.getByRole('link', { name: /Quyết định nhân sự\s*3/ })).toHaveAttribute('href', '/approvals?tab=hr-actions');
    expect(screen.queryByRole('link', { name: /Đơn nghỉ việc/ })).not.toBeInTheDocument();
  });
});
