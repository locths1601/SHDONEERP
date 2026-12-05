import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NotificationBell, type BellAttention } from '../components/NotificationBell';
import { notificationService } from '../service';

vi.mock('../service', () => ({
  notificationService: {
    getCounts: vi.fn(),
    getMine: vi.fn(),
    markRead: vi.fn(),
    markAllRead: vi.fn(),
  },
}));

const svc = notificationService as unknown as Record<string, ReturnType<typeof vi.fn>>;

const Where = () => <div data-testid="where">{useLocation().pathname}</div>;

const renderBell = (attention: BellAttention) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/']}>
        <NotificationBell attention={attention} />
        <Routes>
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

const NONE: BellAttention = { approvalCount: 0, taskReviewCount: 0, overdueTaskCount: 0, canViewTasks: true };

describe('NotificationBell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    svc.markRead.mockResolvedValue(null);
    svc.markAllRead.mockResolvedValue(1);
  });

  it('số trên chuông = chưa đọc + việc cần làm; giữ 3 nguồn "Việc cần làm" với link cũ', async () => {
    svc.getCounts.mockResolvedValue({ unread: 2, unreadCritical: 0 });
    svc.getMine.mockResolvedValue({ items: [], page: 1, pageSize: 20, totalItems: 0, totalPages: 0 });
    renderBell({ approvalCount: 1, taskReviewCount: 2, overdueTaskCount: 3, canViewTasks: true });

    const trigger = await screen.findByRole('button', { name: /2 chưa đọc/ });
    await waitFor(() => expect(trigger).toHaveTextContent('8'));
    fireEvent.click(trigger);

    expect(await screen.findByText('Việc cần làm')).toBeInTheDocument();
    expect(screen.getByText('Đơn & quyết định chờ duyệt')).toBeInTheDocument();
    expect(screen.getByText('Công việc chờ rà soát / duyệt')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Công việc của tôi quá hạn'));
    expect(screen.getByTestId('where')).toHaveTextContent('/tasks/my-day');
  });

  it('bấm thông báo chưa đọc → đánh dấu đã đọc + mở deep link nội bộ', async () => {
    svc.getCounts.mockResolvedValue({ unread: 1, unreadCritical: 1 });
    svc.getMine.mockResolvedValue({
      items: [
        {
          id: 'n1',
          eventCode: 'NTF-CRM-04',
          module: 'CRM',
          title: 'Lead A vi phạm SLA',
          body: 'Thu hồi',
          deepLink: '/crm/leads/L1',
          severity: 'Critical',
          isRead: false,
          isArchived: false,
          createdAtUtc: new Date().toISOString(),
        },
      ],
      page: 1,
      pageSize: 20,
      totalItems: 1,
      totalPages: 1,
    });
    renderBell(NONE);
    fireEvent.click(await screen.findByRole('button', { name: /1 khẩn/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Chưa đọc: Lead A vi phạm SLA/ }));
    await waitFor(() => expect(svc.markRead).toHaveBeenCalledWith('n1'));
    expect(screen.getByTestId('where')).toHaveTextContent('/crm/leads/L1');
  });

  it('API thông báo lỗi (backend cũ) vẫn hiện việc cần làm, không vỡ chuông', async () => {
    svc.getCounts.mockRejectedValue(Object.assign(new Error('Not found'), { status: 404 }));
    svc.getMine.mockRejectedValue(Object.assign(new Error('Not found'), { status: 404 }));
    renderBell({ ...NONE, approvalCount: 4 });
    const trigger = await screen.findByRole('button', { name: /4 việc cần làm/ });
    expect(trigger).toHaveTextContent('4');
    fireEvent.click(trigger);
    expect(await screen.findByText('Không tải được thông báo')).toBeInTheDocument();
    expect(screen.getByText('Đơn & quyết định chờ duyệt')).toBeInTheDocument();
  });
});
