import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { orgUnitService } from '@/services/orgUnitService';
import { useAuthStore } from '@/stores/authStore';
import { taPeriodService, type TaPeriod } from '../../periods';
import { TaTimecardPage } from '../pages/TaTimecardPage';
import { taTimecardService } from '../services/taTimecardService';
import { timecardExportFileName, timecardExportPath } from '../utils/timecardExport';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const TODAY = new Date(2026, 11, 5, 10, 0, 0);

const PERIOD: TaPeriod = {
  id: 'p1',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  code: '2026-12',
  fromDate: '2026-11-26T00:00:00',
  toDate: '2026-12-25T00:00:00',
  dayCount: 30,
  status: 'Locked',
  timecardDayCount: 0,
  employeeCount: 0,
  createdAtUtc: '2026-11-20T00:00:00Z',
  rowVersionBase64: 'rv',
};

const emptyGrid = { items: [], page: 1, pageSize: 25, totalItems: 0, totalPages: 0 };

const signIn = (permissions: string[]) =>
  useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions, roles: [] } as any });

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

describe('đường dẫn và tên tệp xuất tổng hợp công (T36)', () => {
  it('xuất theo một kỳ công', () => {
    expect(timecardExportPath('p 1')).toBe('/ta/timecards/export?periodId=p+1');
  });

  it('tên tệp dự phòng trùng tên máy chủ đặt (TaTimecardExportService.FileName)', () => {
    expect(timecardExportFileName('2026-12')).toBe('Tong_hop_cong_2026-12.xlsx');
    expect(timecardExportFileName('Kỳ 12/2026')).toBe('Tong_hop_cong_K__12_2026.xlsx');
  });
});

/** T36 — nút "Xuất Excel" trên thanh công cụ bảng công: quyền ta.timecard.export (độc lập với xem), xuất theo kỳ đang chọn. */
describe('nút xuất tổng hợp công trên thanh công cụ bảng công', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TODAY);
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as never);
    vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([] as never);
    vi.spyOn(taPeriodService, 'list').mockResolvedValue({ items: [PERIOD], page: 1, pageSize: 100, totalItems: 1, totalPages: 1 });
    vi.spyOn(taPeriodService, 'getById').mockResolvedValue(PERIOD);
    vi.spyOn(taTimecardService, 'getGrid').mockResolvedValue(emptyGrid);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('không có quyền xuất (chỉ xem) → không có nút', async () => {
    signIn(['ta.timecard.view']);
    wrap('/ta/timecards?le=le1&period=p1');

    await screen.findByText('Kỳ: 2026-12');
    expect(screen.queryByRole('button', { name: 'Xuất Excel tổng hợp công' })).not.toBeInTheDocument();
  });

  it('chưa chọn kỳ → cảnh báo chọn kỳ, không gọi máy chủ', async () => {
    signIn(['ta.timecard.view', 'ta.timecard.export']);
    const warning = vi.spyOn(toast, 'warning');
    const exportCall = vi.spyOn(taTimecardService, 'exportPeriodSummary').mockResolvedValue(undefined);
    wrap('/ta/timecards');

    fireEvent.click(await screen.findByRole('button', { name: 'Xuất Excel tổng hợp công' }));

    expect(warning).toHaveBeenCalledWith(expect.stringContaining('Chọn một kỳ công'));
    expect(exportCall).not.toHaveBeenCalled();
  });

  it('đang xem một kỳ → tải tệp của kỳ đó và báo thành công', async () => {
    signIn(['ta.timecard.view', 'ta.timecard.export']);
    const success = vi.spyOn(toast, 'success');
    const exportCall = vi.spyOn(taTimecardService, 'exportPeriodSummary').mockResolvedValue(undefined);
    wrap('/ta/timecards?le=le1&period=p1');
    await screen.findByText('Kỳ: 2026-12');

    const button = screen.getByRole('button', { name: 'Xuất Excel tổng hợp công' });
    expect(button).toHaveAttribute('title', expect.stringContaining('kỳ 2026-12'));
    fireEvent.click(button);

    await waitFor(() => expect(exportCall).toHaveBeenCalledWith('p1', '2026-12'));
    await waitFor(() => expect(success).toHaveBeenCalledWith(expect.stringContaining('2026-12')));
  });

  it('máy chủ từ chối (vượt giới hạn, 403) → toast lỗi với thông điệp của máy chủ', async () => {
    signIn(['ta.timecard.view', 'ta.timecard.export']);
    const error = vi.spyOn(toast, 'error');
    vi.spyOn(taTimecardService, 'exportPeriodSummary').mockRejectedValue(
      Object.assign(new Error('Kỳ công có 20.001 nhân viên, vượt giới hạn 20.000 dòng mỗi lần xuất.'), { status: 400 })
    );
    wrap('/ta/timecards?le=le1&period=p1');
    await screen.findByText('Kỳ: 2026-12');

    fireEvent.click(screen.getByRole('button', { name: 'Xuất Excel tổng hợp công' }));

    await waitFor(() => expect(error).toHaveBeenCalledWith('Kỳ công có 20.001 nhân viên, vượt giới hạn 20.000 dòng mỗi lần xuất.'));
  });
});
