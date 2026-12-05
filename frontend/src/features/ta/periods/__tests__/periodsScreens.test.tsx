import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { useAuthStore } from '@/stores/authStore';
import { TaPeriodsPage } from '../pages/TaPeriodsPage';
import { taPeriodService } from '../services/taPeriodService';
import type { TaPeriod } from '../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const period = (over: Partial<TaPeriod> = {}): TaPeriod => ({
  id: 'p1',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  code: '2026-12',
  fromDate: '2026-12-01T00:00:00',
  toDate: '2026-12-31T00:00:00',
  dayCount: 31,
  status: 'Open',
  timecardDayCount: 124,
  employeeCount: 4,
  createdAtUtc: '2026-12-01T00:00:00Z',
  rowVersionBase64: 'rv-1',
  ...over,
});

const paged = <T,>(items: T[], total = items.length) => ({ items, page: 1, pageSize: 25, totalItems: total, totalPages: Math.max(1, Math.ceil(total / 25)) });
const apiError = (status: number, code: string | undefined, message: string) => Object.assign(new Error(message), { status, code });

const signIn = (permissions: string[]) =>
  useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions, roles: [] } as any });

const wrap = (url = '/ta/periods') => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[url]}>
          <TaPeriodsPage />
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

beforeEach(() => {
  vi.restoreAllMocks();
  signIn(['ta.timecard.view', 'ta.period.manage']);
  vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as any);
});

// =====================================================================================
describe('TaPeriodsPage — danh sách kỳ công', () => {
  it('mỗi dòng: mã, khoảng ngày, pháp nhân, trạng thái có màu, số ngày công; mặc định không lọc', async () => {
    const list = vi.spyOn(taPeriodService, 'list').mockResolvedValue(
      paged([period(), period({ id: 'p0', code: '2026-11', fromDate: '2026-11-01T00:00:00', toDate: '2026-11-30T00:00:00', dayCount: 30, status: 'Locked', lockedAtUtc: '2026-12-03T02:15:00Z', lockedByName: 'Lê HR', timecardDayCount: 0 })])
    );
    wrap();

    expect(screen.getByRole('heading', { level: 1, name: 'Kỳ công' })).toBeInTheDocument();
    expect(await screen.findByText('2026-12')).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith({
      year: undefined, legalEntityId: undefined, status: undefined, searchTerm: undefined, sortBy: undefined, sortOrder: undefined, pageNumber: 1, pageSize: 25,
    });
    expect(screen.getByText('01/12/2026 – 31/12/2026')).toBeInTheDocument();
    expect(screen.getByText('Đang mở')).toBeInTheDocument();
    expect(screen.getByText('Đã khóa')).toBeInTheDocument();
    expect(screen.getByText(/03\/12\/2026 \d{2}:15 · Lê HR/)).toBeInTheDocument();
    expect(screen.getByText('Chưa có')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem bảng công kỳ 2026-12' })).toHaveAttribute('href', '/ta/timecards?le=le1&period=p1');
  });

  it('bộ lọc trên URL: pháp nhân, trạng thái, năm hiện thành chip cùng hàng', async () => {
    const list = vi.spyOn(taPeriodService, 'list').mockResolvedValue(paged([period({ status: 'Locked' })]));
    wrap('/ta/periods?le=le1&st=Locked&year=2026');

    expect(await screen.findByText('Pháp nhân: SHD Việt Nam')).toBeInTheDocument();
    expect(screen.getByText('Trạng thái: Đã khóa')).toBeInTheDocument();
    expect(screen.getByText('Năm: 2026')).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ legalEntityId: 'le1', status: 'Locked', year: 2026 }));
  });

  it('403 khi tải: báo rõ không có quyền', async () => {
    vi.spyOn(taPeriodService, 'list').mockRejectedValue(apiError(403, 'FORBIDDEN', 'Forbidden'));
    wrap();

    expect(await screen.findByText('Bạn không có quyền xem nội dung này')).toBeInTheDocument();
  });

  it('lỗi khác khi tải: có nút Thử lại và tải lại được', async () => {
    const list = vi.spyOn(taPeriodService, 'list').mockRejectedValueOnce(apiError(500, undefined, 'Máy chủ lỗi')).mockResolvedValue(paged([period()]));
    wrap();

    expect(await screen.findByText('Không tải được danh sách kỳ công')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/ }));
    expect(await screen.findByText('2026-12')).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('chưa có kỳ nào: trạng thái trống mời tạo kỳ', async () => {
    vi.spyOn(taPeriodService, 'list').mockResolvedValue(paged([]));
    wrap();

    expect(await screen.findByText('Chưa có kỳ công nào')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Tạo kỳ/ }).length).toBeGreaterThan(0);
  });

  it('chỉ có quyền xem bảng công: xem được danh sách và mở bảng công của kỳ, không tạo / chuyển trạng thái được', async () => {
    signIn(['ta.timecard.view']);
    vi.spyOn(taPeriodService, 'list').mockResolvedValue(paged([period()]));
    wrap();

    expect(await screen.findByText('2026-12')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xem bảng công kỳ 2026-12' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Mở xác nhận/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tạo kỳ' })).toBeNull();
  });
});

// =====================================================================================
describe('TaPeriodsPage — chuyển trạng thái', () => {
  it('mở xác nhận: hộp thoại nêu hệ quả; xác nhận gửi trạng thái đích và phiên bản dòng', async () => {
    vi.spyOn(taPeriodService, 'list').mockResolvedValue(paged([period()]));
    const transition = vi.spyOn(taPeriodService, 'transition').mockResolvedValue(undefined);
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: 'Mở xác nhận kỳ 2026-12' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Mở cho nhân viên xác nhận công?')).toBeInTheDocument();
    expect(within(dialog).getByText('Nhân viên xác nhận')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mở xác nhận' }));

    await waitFor(() => expect(transition).toHaveBeenCalledWith('p1', { toStatus: 'EmployeeConfirming', reason: undefined, rowVersionBase64: 'rv-1' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('khóa kỳ khi còn đơn vị chưa duyệt: báo lỗi nghiệp vụ của máy chủ và đóng hộp thoại', async () => {
    vi.spyOn(taPeriodService, 'list').mockResolvedValue(paged([period({ status: 'ManagerApproving' })]));
    vi.spyOn(taPeriodService, 'transition').mockRejectedValue(apiError(400, 'TA_PERIOD_UNITS_NOT_APPROVED', 'Chưa khóa được kỳ 2026-12: còn 2 đơn vị chưa duyệt bảng công.'));
    const error = vi.spyOn(toast, 'error');
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: 'Khóa kỳ kỳ 2026-12' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/không tính lại, không sửa tay/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Khóa kỳ' }));

    await waitFor(() => expect(error).toHaveBeenCalledWith('Chưa khóa được kỳ 2026-12: còn 2 đơn vị chưa duyệt bảng công.'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('mở lại kỳ đã khóa: bắt buộc lý do; có lý do thì gửi lý do đã bỏ khoảng trắng thừa', async () => {
    vi.spyOn(taPeriodService, 'list').mockResolvedValue(paged([period({ status: 'Locked', lockedAtUtc: '2026-12-03T02:15:00Z', lockedByName: 'Lê HR' })]));
    const transition = vi.spyOn(taPeriodService, 'transition').mockResolvedValue(undefined);
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: 'Mở lại kỳ 2026-12' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/Xác nhận của nhân viên được giữ/)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Mở lại' }));
    expect(await within(dialog).findByText('Phải nêu lý do mở lại kỳ.')).toBeInTheDocument();
    expect(transition).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText(/Lý do mở lại/), { target: { value: '  Sai công ngày 12  ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mở lại' }));

    await waitFor(() => expect(transition).toHaveBeenCalledWith('p1', { toStatus: 'Open', reason: 'Sai công ngày 12', rowVersionBase64: 'rv-1' }));
  });

  it('phiên bản cũ (409): tải lại, giữ hộp thoại mở với dữ liệu mới và ghi chú xung đột; xác nhận lại dùng phiên bản mới', async () => {
    vi.spyOn(taPeriodService, 'list')
      .mockResolvedValueOnce(paged([period()]))
      .mockResolvedValue(paged([period({ rowVersionBase64: 'rv-2', timecardDayCount: 130 })]));
    const transition = vi
      .spyOn(taPeriodService, 'transition')
      .mockRejectedValueOnce(apiError(409, 'CONCURRENCY_CONFLICT', 'Dữ liệu đã bị người khác thay đổi.'))
      .mockResolvedValue(undefined);
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: 'Mở xác nhận kỳ 2026-12' }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mở xác nhận' }));

    expect(await within(dialog).findByText('Dữ liệu vừa được người khác thay đổi.')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mở xác nhận' }));
    await waitFor(() => expect(transition).toHaveBeenLastCalledWith('p1', expect.objectContaining({ rowVersionBase64: 'rv-2' })));
  });

  it('người khác đã chuyển kỳ sang bước khác (409): đóng hộp thoại thay vì làm bước cũ', async () => {
    vi.spyOn(taPeriodService, 'list')
      .mockResolvedValueOnce(paged([period()]))
      .mockResolvedValue(paged([period({ status: 'EmployeeConfirming', rowVersionBase64: 'rv-2' })]));
    const transition = vi.spyOn(taPeriodService, 'transition').mockRejectedValue(apiError(409, 'CONCURRENCY_CONFLICT', 'Dữ liệu đã bị người khác thay đổi.'));
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: 'Mở xác nhận kỳ 2026-12' }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mở xác nhận' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(transition).toHaveBeenCalledTimes(1);
  });
});

// =====================================================================================
describe('TaPeriodsPage — tạo kỳ', () => {
  it('chọn pháp nhân → mã và ngày điền sẵn theo kỳ đề xuất; lưu gửi đúng dữ liệu', async () => {
    vi.spyOn(taPeriodService, 'list').mockResolvedValue(paged([]));
    const proposal = vi.spyOn(taPeriodService, 'proposal').mockResolvedValue({
      legalEntityId: 'le1', code: '2027-01', fromDate: '2026-12-26T00:00:00', toDate: '2027-01-25T00:00:00', periodStartDay: 26,
    });
    const create = vi.spyOn(taPeriodService, 'create').mockResolvedValue({ id: 'p9', linkedDayCount: 12 });
    const success = vi.spyOn(toast, 'success');
    wrap('/ta/periods?le=le1');

    fireEvent.click((await screen.findAllByRole('button', { name: 'Tạo kỳ' }))[0]);
    const drawer = await screen.findByRole('dialog');
    await waitFor(() => expect(proposal).toHaveBeenCalledWith('le1'));
    await waitFor(() => expect((within(drawer).getByLabelText(/Mã kỳ/) as HTMLInputElement).value).toBe('2027-01'));
    expect(within(drawer).getByText('31 ngày')).toBeInTheDocument();

    fireEvent.click(within(drawer).getByRole('button', { name: 'Tạo kỳ' }));

    await waitFor(() => expect(create).toHaveBeenCalledWith({ legalEntityId: 'le1', code: '2027-01', fromDate: '2026-12-26', toDate: '2027-01-25' }));
    await waitFor(() => expect(success).toHaveBeenCalledWith('Đã tạo kỳ công 2027-01 và gắn 12 ngày công đã tính vào kỳ.'));
  });

  it('kỳ chồng lấn kỳ khác: lỗi của máy chủ hiện tại ô ngày, ngăn kéo giữ mở', async () => {
    vi.spyOn(taPeriodService, 'list').mockResolvedValue(paged([]));
    vi.spyOn(taPeriodService, 'proposal').mockResolvedValue({
      legalEntityId: 'le1', code: '2026-12', fromDate: '2026-12-01T00:00:00', toDate: '2026-12-31T00:00:00', periodStartDay: 1,
    });
    vi.spyOn(taPeriodService, 'create').mockRejectedValue(apiError(400, 'TA_PERIOD_OVERLAP', 'Khoảng ngày chồng lên kỳ 2026-11 (01/11/2026 – 01/12/2026) của cùng pháp nhân.'));
    wrap('/ta/periods?le=le1');

    fireEvent.click((await screen.findAllByRole('button', { name: 'Tạo kỳ' }))[0]);
    const drawer = await screen.findByRole('dialog');
    await waitFor(() => expect((within(drawer).getByLabelText(/Mã kỳ/) as HTMLInputElement).value).toBe('2026-12'));
    fireEvent.click(within(drawer).getByRole('button', { name: 'Tạo kỳ' }));

    expect(await within(drawer).findByText(/chồng lên kỳ 2026-11/)).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('khoảng quá 62 ngày: không gọi máy chủ, báo ngay tại ô ngày', async () => {
    vi.spyOn(taPeriodService, 'list').mockResolvedValue(paged([]));
    vi.spyOn(taPeriodService, 'proposal').mockResolvedValue({
      legalEntityId: 'le1', code: 'Q1', fromDate: '2027-01-01T00:00:00', toDate: '2027-03-04T00:00:00', periodStartDay: 1,
    });
    const create = vi.spyOn(taPeriodService, 'create');
    wrap('/ta/periods?le=le1');

    fireEvent.click((await screen.findAllByRole('button', { name: 'Tạo kỳ' }))[0]);
    const drawer = await screen.findByRole('dialog');
    await waitFor(() => expect((within(drawer).getByLabelText(/Mã kỳ/) as HTMLInputElement).value).toBe('Q1'));
    fireEvent.click(within(drawer).getByRole('button', { name: 'Tạo kỳ' }));

    expect(await within(drawer).findByText('Một kỳ công tối đa 62 ngày (đang chọn 63 ngày).')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });
});
