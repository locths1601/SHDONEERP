import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { KpiDrillDrawers } from '../KpiDrillDrawers';
import type { EnterpriseLifecycleEventItem } from '@/types/employee';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));
vi.mock('@/stores/authStore', () => ({
  useAuthStore: Object.assign(
    (sel: (s: unknown) => unknown) => sel({ user: { isAdmin: true }, hasPermission: () => true }),
    { getState: () => ({ user: { isAdmin: true }, hasPermission: () => true }) },
  ),
}));

const now = new Date(2026, 10, 18);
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

describe('KpiDrillDrawers — thẻ "Biến động nhân sự 30 ngày"', () => {
  it('tách đúng các nhóm trong cửa sổ 30 ngày, bỏ sự kiện cũ hơn', () => {
    const events = [
      ev('1', 'HIRED', '2026-11-05'),
      ev('2', 'EMPLOYMENT_TERMINATED', '2026-11-01'),
      ev('3', 'CONTRACT_SIGNED', '2026-10-25'),
      ev('4', 'HIRED', '2026-09-01'), // ngoài 30 ngày
    ];
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <KpiDrillDrawers
            open="hr"
            onClose={vi.fn()}
            now={now}
            recentDays={7}
            hrEvents={events}
            hrWindowDays={30}
          />
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(screen.getByRole('tab', { name: /Tất cả biến động/ })).toHaveTextContent('3');
    expect(screen.getByRole('tab', { name: /Tuyển mới/ })).toHaveTextContent('1');
    expect(screen.getByRole('tab', { name: /Khác/ })).toHaveTextContent('1');
    expect(screen.queryByText('Nhân viên 4')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Thôi việc/ }));
    expect(screen.getByText('Nhân viên 2')).toBeInTheDocument();
    expect(screen.queryByText('Nhân viên 1')).not.toBeInTheDocument();
  });
});
