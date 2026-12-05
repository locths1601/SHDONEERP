import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { useAuthStore } from '@/stores/authStore';
import { MyConfirmationPanel } from '../components/MyConfirmationPanel';
import { TaPeriodsPage } from '../pages/TaPeriodsPage';
import { taPeriodConfirmationService } from '../services/taPeriodConfirmationService';
import { taPeriodService } from '../services/taPeriodService';
import type { TaMyConfirmation, TaPeriod, TaPeriodConfirmation, TaPeriodConfirmationSummary } from '../types';
import {
  confirmationProgress,
  disputeErrors,
  dueHint,
  formatDisputedDates,
  periodDays,
  resolutionError,
  sortMyConfirmations,
} from '../utils/confirmations';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const mine = (over: Partial<TaMyConfirmation> = {}): TaMyConfirmation => ({
  id: 'c1',
  periodId: 'p1',
  periodCode: '2026-12',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  fromDate: '2026-12-01T00:00:00',
  toDate: '2026-12-07T00:00:00',
  periodStatus: 'EmployeeConfirming',
  confirmationDueDate: '2026-12-10T00:00:00',
  employeeId: 'e1',
  status: 'Pending',
  disputedDates: [],
  canRespond: true,
  ...over,
});

const row = (over: Partial<TaPeriodConfirmation> = {}): TaPeriodConfirmation => ({
  id: 'r1',
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn An',
  employeeUserId: 'u1',
  status: 'Confirmed',
  disputedDates: [],
  rowVersionBase64: 'rv-1',
  ...over,
});

const summary = (over: Partial<TaPeriodConfirmationSummary> = {}): TaPeriodConfirmationSummary => ({
  periodId: 'p1',
  legalEntityId: 'le1',
  periodCode: '2026-12',
  periodStatus: 'EmployeeConfirming',
  confirmationDueDate: '2026-12-10T00:00:00',
  totalCount: 3,
  pendingCount: 1,
  confirmedCount: 1,
  autoConfirmedCount: 0,
  disputedCount: 1,
  resolvedCount: 0,
  employeesWithoutConfirmationCount: 0,
  ...over,
});

const period = (over: Partial<TaPeriod> = {}): TaPeriod => ({
  id: 'p1',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  code: '2026-12',
  fromDate: '2026-12-01T00:00:00',
  toDate: '2026-12-31T00:00:00',
  dayCount: 31,
  status: 'EmployeeConfirming',
  confirmationDueDate: '2026-12-10T00:00:00',
  timecardDayCount: 124,
  employeeCount: 4,
  createdAtUtc: '2026-12-01T00:00:00Z',
  rowVersionBase64: 'rv-p',
  ...over,
});

const paged = <T,>(items: T[]) => ({ items, page: 1, pageSize: 50, totalItems: items.length, totalPages: 1 });
const apiError = (status: number, code: string | undefined, message: string) => Object.assign(new Error(message), { status, code });
const signIn = (permissions: string[]) => useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions, roles: [] } as any });

const renderWith = (ui: React.ReactElement) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

beforeEach(() => {
  vi.restoreAllMocks();
  signIn([]);
});

// =====================================================================================

describe('Hàm thuần của xác nhận công', () => {
  it('tiến độ: số đã trả lời trên tổng, khiếu nại chưa xử lý, tự xác nhận; kỳ chưa có dòng thì trống', () => {
    expect(confirmationProgress(summary())).toBe('2/3 đã trả lời · 1 khiếu nại chưa xử lý');
    expect(confirmationProgress(summary({ pendingCount: 0, disputedCount: 0, confirmedCount: 1, autoConfirmedCount: 2 }))).toBe('3/3 đã trả lời · 2 tự xác nhận');
    expect(confirmationProgress(summary({ totalCount: 0 }))).toBe('');
    expect(confirmationProgress(undefined)).toBe('');
  });

  it('ngày chọn được khi khiếu nại: mọi ngày của kỳ, tính cả hai đầu', () => {
    expect(periodDays('2026-11-29T00:00:00', '2026-12-02T00:00:00')).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']);
    expect(periodDays('2026-12-01', '2026-12-01')).toEqual(['2026-12-01']);
  });

  it('khiếu nại cần ít nhất một ngày và lý do (tối đa 1000 ký tự); xử lý cần ghi chú', () => {
    expect(disputeErrors([], '  ')).toEqual({ dates: expect.any(String), comment: expect.any(String) });
    expect(disputeErrors(['2026-12-01'], 'Đi công tác')).toEqual({});
    expect(disputeErrors(['2026-12-01'], 'x'.repeat(1001)).comment).toMatch(/1000/);
    expect(resolutionError(' ')).toBeDefined();
    expect(resolutionError('Đã bổ sung giờ')).toBeUndefined();
    expect(resolutionError('x'.repeat(1001))).toMatch(/1000/);
  });

  it('ngày khiếu nại hiển thị ngắn; dòng cần trả lời lên trước rồi kỳ mới nhất', () => {
    expect(formatDisputedDates(['2026-12-05', '2026-12-09'])).toBe('05/12, 09/12');
    const old = mine({ id: 'old', fromDate: '2026-10-01T00:00:00', canRespond: false, status: 'Confirmed' });
    const newer = mine({ id: 'newer', fromDate: '2026-11-01T00:00:00', canRespond: false, status: 'AutoConfirmed' });
    const open = mine({ id: 'open', fromDate: '2026-09-01T00:00:00' });
    expect(sortMyConfirmations([old, newer, open]).map((c) => c.id)).toEqual(['open', 'newer', 'old']);
  });

  it('nhắc hạn: còn trả lời thì nêu hạn và việc tự xác nhận; quá hạn mà còn chờ thì báo đã hết nhận', () => {
    expect(dueHint(mine())).toMatch(/hết ngày 10\/12\/2026.*tự xác nhận/);
    expect(dueHint(mine({ canRespond: false }))).toBe('Kỳ không còn nhận trả lời.');
    expect(dueHint(mine({ canRespond: false, status: 'Confirmed' }))).toBe('');
  });
});

// =====================================================================================

describe('"Công của tôi" — tab Xác nhận công', () => {
  it('trống: giải thích khi nào bảng công hiện ở đây', async () => {
    vi.spyOn(taPeriodConfirmationService, 'mine').mockResolvedValue([]);
    renderWith(<MyConfirmationPanel />);
    expect(await screen.findByText('Chưa có kỳ công nào cần bạn xác nhận')).toBeInTheDocument();
  });

  it('lỗi tải: có nút thử lại', async () => {
    const load = vi.spyOn(taPeriodConfirmationService, 'mine').mockRejectedValueOnce(apiError(500, 'ERR', 'Lỗi')).mockResolvedValueOnce([]);
    renderWith(<MyConfirmationPanel />);
    fireEvent.click(await screen.findByRole('button', { name: /Thử lại/ }));
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  });

  it('xác nhận: hỏi lại rồi gửi đúng kỳ, không kèm mã nhân viên', async () => {
    vi.spyOn(taPeriodConfirmationService, 'mine').mockResolvedValue([mine()]);
    const confirm = vi.spyOn(taPeriodConfirmationService, 'confirm').mockResolvedValue(undefined);
    renderWith(<MyConfirmationPanel />);

    expect(await screen.findByText(/Hạn trả lời: hết ngày 10\/12\/2026/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận/ }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận' }));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith('p1'));
  });

  it('khiếu nại: thiếu ngày / lý do thì không gửi; đủ thì gửi các ngày đã chọn kèm lý do', async () => {
    vi.spyOn(taPeriodConfirmationService, 'mine').mockResolvedValue([mine()]);
    const dispute = vi.spyOn(taPeriodConfirmationService, 'dispute').mockResolvedValue(undefined);
    renderWith(<MyConfirmationPanel />);

    fireEvent.click(await screen.findByRole('button', { name: /Khiếu nại/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gửi khiếu nại' }));
    expect(await within(dialog).findByText(/Chọn ít nhất một ngày/)).toBeInTheDocument();
    expect(dispute).not.toHaveBeenCalled();

    // 2026-12-05 là thứ Bảy, 2026-12-02 là thứ Tư; chọn không theo thứ tự vẫn gửi theo ngày tăng dần.
    fireEvent.click(within(dialog).getByRole('button', { name: 'T7 05/12' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'T4 02/12' }));
    expect(within(dialog).getByRole('button', { name: 'T7 05/12' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gửi khiếu nại' }));
    expect(await within(dialog).findByText(/Ghi rõ lý do/)).toBeInTheDocument();
    expect(dispute).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText(/Lý do/), { target: { value: 'Ngày 02 đi công tác' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gửi khiếu nại' }));
    await waitFor(() => expect(dispute).toHaveBeenCalledWith('p1', { dates: ['2026-12-02', '2026-12-05'], comment: 'Ngày 02 đi công tác' }));
  });

  it('đã trả lời hoặc hết hạn: không còn nút; khiếu nại đã xử lý hiện trả lời của HR', async () => {
    vi.spyOn(taPeriodConfirmationService, 'mine').mockResolvedValue([
      mine({ status: 'Resolved', canRespond: false, disputedDates: ['2026-12-05'], comment: 'Sai giờ', resolutionNote: 'Đã sửa giờ ra', resolvedAtUtc: '2026-12-11T02:00:00Z' }),
    ]);
    renderWith(<MyConfirmationPanel />);

    expect(await screen.findByText('Đã sửa giờ ra')).toBeInTheDocument();
    expect(screen.getByText('05/12')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Xác nhận/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Khiếu nại/ })).not.toBeInTheDocument();
  });
});

// =====================================================================================

describe('Màn kỳ công — ngăn kéo xác nhận công (HR)', () => {
  const openDrawer = async (p: TaPeriod = period()) => {
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as any);
    vi.spyOn(taPeriodService, 'list').mockResolvedValue({ items: [p], page: 1, pageSize: 25, totalItems: 1, totalPages: 1 } as any);
    renderWith(<TaPeriodsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Xem xác nhận công kỳ 2026-12' }, { timeout: 5000 }));
  };

  it('tiến độ, hạn, khiếu nại kèm ngày và lý do; xử lý bắt buộc ghi chú và gửi kèm phiên bản dòng', async () => {
    signIn(['ta.timecard.view', 'ta.period.manage']);
    vi.spyOn(taPeriodConfirmationService, 'summary').mockResolvedValue(summary());
    vi.spyOn(taPeriodConfirmationService, 'list').mockResolvedValue(
      paged([row({ id: 'r2', status: 'Disputed', employeeName: 'Trần Thị Bình', employeeCode: 'NV002', disputedDates: ['2026-12-05'], comment: 'Đi công tác', rowVersionBase64: 'rv-9' }), row()])
    );
    const resolve = vi.spyOn(taPeriodConfirmationService, 'resolve').mockResolvedValue(undefined);
    await openDrawer();

    expect(await screen.findByText(/2\/3 đã trả lời · 1 khiếu nại chưa xử lý · Hạn trả lời: 10\/12\/2026/)).toBeInTheDocument();
    expect(screen.getByText('Đi công tác')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Xử lý/ }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ghi kết quả xử lý' }));
    expect(await within(dialog).findByText(/Ghi cách đã xử lý/)).toBeInTheDocument();
    expect(resolve).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText(/Cách đã xử lý/), { target: { value: 'Đã bổ sung công tác' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ghi kết quả xử lý' }));
    await waitFor(() => expect(resolve).toHaveBeenCalledWith('r2', { resolutionNote: 'Đã bổ sung công tác', rowVersionBase64: 'rv-9' }));
  });

  it('409 khi xử lý: tải lại, giữ hộp thoại với phiên bản mới; gửi lại dùng phiên bản mới', async () => {
    signIn(['ta.timecard.view', 'ta.period.manage']);
    vi.spyOn(taPeriodConfirmationService, 'summary').mockResolvedValue(summary());
    const list = vi.spyOn(taPeriodConfirmationService, 'list').mockResolvedValue(paged([row({ status: 'Disputed', disputedDates: ['2026-12-05'], comment: 'Sai' })]));
    const resolve = vi
      .spyOn(taPeriodConfirmationService, 'resolve')
      .mockRejectedValueOnce(apiError(409, 'CONCURRENCY_CONFLICT', 'Đã đổi'))
      .mockResolvedValueOnce(undefined);
    await openDrawer();

    fireEvent.click(await screen.findByRole('button', { name: /Xử lý/ }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.change(within(dialog).getByLabelText(/Cách đã xử lý/), { target: { value: 'Đã sửa' } });
    list.mockResolvedValue(paged([row({ status: 'Disputed', disputedDates: ['2026-12-05'], comment: 'Sai', rowVersionBase64: 'rv-2' })]));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ghi kết quả xử lý' }));

    expect(await within(dialog).findByText(/người khác/i)).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/Cách đã xử lý/), { target: { value: 'Đã sửa' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ghi kết quả xử lý' }));
    await waitFor(() => expect(resolve).toHaveBeenLastCalledWith('r1', { resolutionNote: 'Đã sửa', rowVersionBase64: 'rv-2' }));
  });

  it('tìm nhân viên: từ khóa gửi lên máy chủ và về trang 1', async () => {
    signIn(['ta.timecard.view', 'ta.period.manage']);
    vi.spyOn(taPeriodConfirmationService, 'summary').mockResolvedValue(summary());
    const list = vi.spyOn(taPeriodConfirmationService, 'list').mockResolvedValue(paged([row()]));
    await openDrawer();
    await waitFor(() => expect(list).toHaveBeenCalledWith('p1', { pageNumber: 1, pageSize: 50 }));

    fireEvent.change(screen.getByRole('textbox', { name: 'Tìm nhân viên' }), { target: { value: 'NV001' } });
    await waitFor(() => expect(list).toHaveBeenCalledWith('p1', expect.objectContaining({ searchTerm: 'NV001', pageNumber: 1 })), { timeout: 2000 });
  });

  it('chỉ có quyền xem bảng công: không có nút xác nhận công trên dòng kỳ', async () => {
    signIn(['ta.timecard.view']);
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([] as any);
    vi.spyOn(taPeriodService, 'list').mockResolvedValue({ items: [period()], page: 1, pageSize: 25, totalItems: 1, totalPages: 1 } as any);
    renderWith(<TaPeriodsPage />);
    expect(await screen.findByRole('button', { name: 'Xem bảng công đơn vị kỳ 2026-12' }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xem xác nhận công kỳ 2026-12' })).not.toBeInTheDocument();
  });

  it('403 (không quản lý kỳ ở pháp nhân này): báo không có quyền thay vì lỗi chung', async () => {
    signIn(['ta.timecard.view', 'ta.period.manage']);
    vi.spyOn(taPeriodConfirmationService, 'summary').mockRejectedValue(apiError(403, 'FORBIDDEN', 'Không có quyền'));
    vi.spyOn(taPeriodConfirmationService, 'list').mockRejectedValue(apiError(403, 'FORBIDDEN', 'Không có quyền'));
    await openDrawer();
    expect(await screen.findByText('Bạn không có quyền xem xác nhận công của kỳ này')).toBeInTheDocument();
  });

  it('kỳ còn mở: trống có giải thích cách mở xác nhận', async () => {
    signIn(['ta.timecard.view', 'ta.period.manage']);
    vi.spyOn(taPeriodConfirmationService, 'summary').mockResolvedValue(summary({ totalCount: 0, pendingCount: 0, confirmedCount: 0, disputedCount: 0, periodStatus: 'Open' }));
    vi.spyOn(taPeriodConfirmationService, 'list').mockResolvedValue(paged([]));
    await openDrawer(period({ status: 'Open', confirmationDueDate: null }));
    expect(await screen.findByText('Kỳ chưa mở cho nhân viên xác nhận')).toBeInTheDocument();
  });
});
