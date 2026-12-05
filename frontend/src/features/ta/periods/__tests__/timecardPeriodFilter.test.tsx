import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { orgUnitService } from '@/services/orgUnitService';
import { useAuthStore } from '@/stores/authStore';
import { TaTimecardPage, taTimecardService } from '../../timecard';
import { taPeriodService } from '../services/taPeriodService';
import type { TaPeriod } from '../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

/** "Hôm nay" cố định: 05/12/2026 → tháng mặc định của bảng công là 12/2026. */
const TODAY = new Date(2026, 11, 5, 10, 0, 0);

const PERIOD: TaPeriod = {
  id: 'p1',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  code: '2026-12',
  fromDate: '2026-11-26T00:00:00',
  toDate: '2026-12-25T00:00:00',
  dayCount: 30,
  status: 'EmployeeConfirming',
  timecardDayCount: 0,
  employeeCount: 0,
  createdAtUtc: '2026-11-20T00:00:00Z',
  rowVersionBase64: 'rv',
};

const emptyGrid = { items: [], page: 1, pageSize: 25, totalItems: 0, totalPages: 0 };

const wrap = (url: string) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[url]}>
          <TaTimecardPage />
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

/** T30 — màn bảng công lọc theo kỳ công: xem đúng pháp nhân và khoảng ngày của kỳ thay cho tháng. */
describe('bảng công lọc theo kỳ công', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TODAY);
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions: ['ta.timecard.view'], roles: [] } as any });
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as never);
    vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([] as never);
    vi.spyOn(taPeriodService, 'list').mockResolvedValue({ items: [PERIOD], page: 1, pageSize: 100, totalItems: 1, totalPages: 1 });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('liên kết từ màn kỳ công (?le&period): lưới tải đúng khoảng ngày của kỳ, không tải nhầm tháng trước', async () => {
    const getById = vi.spyOn(taPeriodService, 'getById').mockResolvedValue(PERIOD);
    const getGrid = vi.spyOn(taTimecardService, 'getGrid').mockResolvedValue(emptyGrid);
    wrap('/ta/timecards?le=le1&period=p1');

    await waitFor(() => expect(getGrid).toHaveBeenCalled());
    expect(getById).toHaveBeenCalledWith('p1');
    expect(getGrid).toHaveBeenCalledTimes(1);
    expect(getGrid).toHaveBeenCalledWith(expect.objectContaining({ legalEntityId: 'le1', fromDate: '2026-11-26', toDate: '2026-12-25' }));
    expect(screen.getByTestId('ta-timecard-period')).toHaveTextContent('Kỳ 2026-12');
    expect(screen.getByText('Kỳ: 2026-12')).toBeInTheDocument();
    expect(await screen.findByText('Không có nhân viên khớp bộ lọc')).toBeInTheDocument();
  });

  it('bỏ chip kỳ: quay về xem theo tháng', async () => {
    vi.spyOn(taPeriodService, 'getById').mockResolvedValue(PERIOD);
    const getGrid = vi.spyOn(taTimecardService, 'getGrid').mockResolvedValue(emptyGrid);
    wrap('/ta/timecards?le=le1&period=p1');

    const chip = await screen.findByText('Kỳ: 2026-12');
    fireEvent.click(within(chip.parentElement as HTMLElement).getByRole('button', { name: 'Bỏ bộ lọc này' }));

    await waitFor(() => expect(getGrid).toHaveBeenLastCalledWith(expect.objectContaining({ fromDate: '2026-12-01', toDate: '2026-12-31' })));
    expect(screen.getByTestId('ta-timecard-period')).toHaveTextContent('Tháng 12/2026');
  });

  it('kỳ không xem được (403 / không tồn tại): quay về tháng và nói rõ trên chip', async () => {
    vi.spyOn(taPeriodService, 'getById').mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403 }));
    const getGrid = vi.spyOn(taTimecardService, 'getGrid').mockResolvedValue(emptyGrid);
    wrap('/ta/timecards?period=p1');

    expect(await screen.findByText('Kỳ: không xem được')).toBeInTheDocument();
    await waitFor(() => expect(getGrid).toHaveBeenCalledWith(expect.objectContaining({ fromDate: '2026-12-01', toDate: '2026-12-31' })));
  });
});
