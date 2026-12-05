import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { toast } from 'sonner';
import { HrTrendDrawer, type DrillBucket } from '../TrendDrillDownDrawers';
import type { EnterpriseLifecycleEventItem } from '@/types/employee';

const navigateMock = vi.fn();
vi.mock('react-router-dom', async (orig) => {
  const actual = await orig<typeof import('react-router-dom')>();
  return { ...actual, useNavigate: () => navigateMock };
});

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));

const authState = { user: { isAdmin: false } as { isAdmin: boolean }, perms: new Set<string>() };
vi.mock('@/stores/authStore', () => ({
  useAuthStore: Object.assign(
    (sel: (s: unknown) => unknown) =>
      sel({ user: authState.user, hasPermission: (c: string) => authState.perms.has(c) }),
    { getState: () => ({ user: authState.user, hasPermission: (c: string) => authState.perms.has(c) }) },
  ),
}));

const buckets: DrillBucket[] = [
  { from: new Date(2026, 9, 1), to: new Date(2026, 9, 31, 23, 59, 59), label: 'T10', fullLabel: 'Tháng 10/2026' },
  { from: new Date(2026, 10, 1), to: new Date(2026, 10, 30, 23, 59, 59), label: 'T11', fullLabel: 'Tháng 11/2026' },
];

const ev = (id: string, code: string, date: string): EnterpriseLifecycleEventItem => ({
  id,
  employmentId: `em-${id}`,
  employeeId: `emp-${id}`,
  employeeCode: `NV${id}`,
  employeeFullName: `Nhân viên ${id}`,
  legalEntityName: 'SHD',
  eventCode: code,
  effectiveDate: date,
  createdAtUtc: date,
});

const events = [
  ev('1', 'HIRED', '2026-11-05'),
  ev('2', 'HIRED', '2026-11-20'),
  ev('3', 'TERMINATED', '2026-11-10'),
  ev('4', 'HIRED', '2026-10-15'),
];

const renderDrawer = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <HrTrendDrawer isOpen onClose={vi.fn()} buckets={buckets} index={1} events={events} />
      </MemoryRouter>
    </QueryClientProvider>
  );

describe('HrTrendDrawer — chi tiết điểm trên biểu đồ', () => {
  beforeEach(() => {
    navigateMock.mockReset();
    vi.mocked(toast.error).mockReset();
    authState.user = { isAdmin: false };
    authState.perms = new Set();
  });

  it('chỉ liệt kê sự kiện của kỳ và chỉ số đang chọn, kèm chênh lệch so với kỳ trước', () => {
    renderDrawer();
    expect(screen.getByText('Nhân viên 1')).toBeInTheDocument();
    expect(screen.getByText('Nhân viên 2')).toBeInTheDocument();
    expect(screen.queryByText('Nhân viên 3')).not.toBeInTheDocument(); // thôi việc
    expect(screen.queryByText('Nhân viên 4')).not.toBeInTheDocument(); // kỳ trước
    // Tuyển mới: 2 kỳ này so với 1 kỳ trước => +1
    expect(screen.getByRole('tab', { name: /Tuyển mới/ })).toHaveTextContent('+1');

    fireEvent.click(screen.getByRole('tab', { name: /Thôi việc/ }));
    expect(screen.getByText('Nhân viên 3')).toBeInTheDocument();
    expect(screen.queryByText('Nhân viên 1')).not.toBeInTheDocument();
  });

  it('có quyền: bấm xem thì điều hướng đến hồ sơ nhân viên', () => {
    authState.perms = new Set(['hrm.employee.view']);
    renderDrawer();
    fireEvent.click(screen.getAllByRole('button', { name: 'Mở hồ sơ nhân viên' })[0]);
    expect(navigateMock).toHaveBeenCalledWith(expect.stringMatching(/^\/hrm\/employees\/emp-/));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('không có quyền: không điều hướng, báo thiếu quyền', () => {
    renderDrawer();
    fireEvent.click(screen.getAllByRole('button', { name: 'Không có quyền mở hồ sơ nhân viên' })[0]);
    expect(navigateMock).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(
      'Bạn chưa có quyền xem hồ sơ nhân viên',
      expect.objectContaining({ description: expect.stringContaining('hrm.employee.view') })
    );
  });
});
