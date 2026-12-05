import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { useAuthStore } from '@/stores/authStore';
import tab from '../approvalInboxTab';
import { PendingUnitTimecardsPanel } from '../components/PendingUnitTimecardsPanel';
import { approvalProgress } from '../components/PeriodApprovalsDrawer';
import { unitDecisionCommentError } from '../components/UnitApprovalDecisionDialog';
import { formatApprovalMinutes } from '../components/UnitApprovalEmployeesTable';
import { syncResultMessage } from '../hooks/useTaPeriodApprovals';
import { TaPeriodsPage } from '../pages/TaPeriodsPage';
import { taPeriodApprovalService } from '../services/taPeriodApprovalService';
import { taPeriodService } from '../services/taPeriodService';
import type { TaPeriod, TaPeriodApproval } from '../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const approval = (over: Partial<TaPeriodApproval> = {}): TaPeriodApproval => ({
  id: 'a1',
  periodId: 'p1',
  periodCode: '2026-12',
  periodFromDate: '2026-12-01T00:00:00',
  periodToDate: '2026-12-31T00:00:00',
  periodStatus: 'ManagerApproving',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  orgUnitId: 'u1',
  orgUnitCode: 'KT',
  orgUnitName: 'Phòng Kế toán',
  parentOrgUnitName: 'Khối Văn phòng',
  status: 'Pending',
  currentStep: 'PendingApproval',
  assignedUserId: 'me',
  assignedUserName: 'Trần Trưởng',
  assignedToMe: true,
  employeeCount: 12,
  resetCount: 0,
  createdAtUtc: '2026-12-28T00:00:00Z',
  rowVersionBase64: 'rv-1',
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
  status: 'ManagerApproving',
  timecardDayCount: 124,
  employeeCount: 4,
  createdAtUtc: '2026-12-01T00:00:00Z',
  rowVersionBase64: 'rv-p',
  ...over,
});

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
describe('Hàm thuần của bảng công đơn vị', () => {
  it('từ chối bắt buộc lý do; duyệt thì không; ý kiến tối đa 1000 ký tự', () => {
    expect(unitDecisionCommentError('reject', '  ')).toMatch(/lý do/);
    expect(unitDecisionCommentError('reject', 'Thiếu công')).toBeUndefined();
    expect(unitDecisionCommentError('approve', '')).toBeUndefined();
    expect(unitDecisionCommentError('approve', 'x'.repeat(1001))).toMatch(/1000/);
  });

  it('tiến độ, kết quả cập nhật đơn vị, số phút', () => {
    expect(approvalProgress([{ status: 'Approved' }, { status: 'Rejected' }, { status: 'Pending' }])).toBe('1/3 đã duyệt · 1 bị từ chối');
    expect(approvalProgress([])).toBe('');
    expect(syncResultMessage({ createdApprovalCount: 0, addedEmployeeCount: 0, resetApprovalCount: 0, employeesWithoutUnitCount: 0 })).toMatch(/đã thuộc/);
    expect(syncResultMessage({ createdApprovalCount: 1, addedEmployeeCount: 3, resetApprovalCount: 1, employeesWithoutUnitCount: 2 })).toBe(
      'Đã cập nhật đơn vị duyệt: thêm 3 nhân viên, tạo 1 đơn vị duyệt mới, 1 đơn vị đã duyệt quay về chờ duyệt. Còn 2 nhân viên chưa có đơn vị — cập nhật phân công rồi thử lại.'
    );
    expect(formatApprovalMinutes(0)).toBe('—');
    expect(formatApprovalMinutes(45)).toBe('45p');
    expect(formatApprovalMinutes(90)).toBe('1g 30p');
  });

  it('tab hộp duyệt: id riêng, xếp sau tab đơn chấm công', () => {
    expect(tab.id).toBe('ta-timecards');
    expect(tab.label).toBe('Bảng công đơn vị');
    expect(tab.order).toBeGreaterThan(10);
  });
});

// =====================================================================================
describe('Hộp duyệt — bảng công đơn vị', () => {
  it('đang tải → danh sách: đơn vị, kỳ, số nhân viên; đơn vị chưa có trưởng được đánh dấu', async () => {
    vi.spyOn(taPeriodApprovalService, 'inbox').mockResolvedValue([
      approval(),
      approval({ id: 'a2', orgUnitName: 'Phòng Kho', assignedToMe: false, assignedUserId: null, assignedUserName: null, resetCount: 2 }),
    ]);
    renderWith(<PendingUnitTimecardsPanel />);

    expect(await screen.findByText('Phòng Kế toán')).toBeInTheDocument();
    expect(screen.getAllByText(/01\/12\/2026 – 31\/12\/2026 · 12 nhân viên/)).toHaveLength(2);
    expect(screen.getByText('Chưa có trưởng đơn vị')).toBeInTheDocument();
    expect(screen.getByText('Dữ liệu đổi 2 lần')).toBeInTheDocument();
  });

  it('trống: thông điệp và nút làm mới', async () => {
    vi.spyOn(taPeriodApprovalService, 'inbox').mockResolvedValue([]);
    renderWith(<PendingUnitTimecardsPanel />);
    expect(await screen.findByText('Không có bảng công đơn vị nào chờ bạn duyệt')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Làm mới' })).toBeInTheDocument();
  });

  it('lỗi tải: có nút thử lại', async () => {
    const inbox = vi.spyOn(taPeriodApprovalService, 'inbox').mockRejectedValue(apiError(500, 'SERVER', 'Lỗi máy chủ'));
    renderWith(<PendingUnitTimecardsPanel />);
    expect(await screen.findByText('Không tải được bảng công đơn vị chờ duyệt')).toBeInTheDocument();
    inbox.mockResolvedValue([]);
    fireEvent.click(screen.getByRole('button', { name: /thử lại/i }));
    expect(await screen.findByText('Không có bảng công đơn vị nào chờ bạn duyệt')).toBeInTheDocument();
  });

  it('từ chối không có lý do thì không gửi; có lý do thì gửi kèm phiên bản dòng', async () => {
    vi.spyOn(taPeriodApprovalService, 'inbox').mockResolvedValue([approval()]);
    const reject = vi.spyOn(taPeriodApprovalService, 'reject').mockResolvedValue(undefined);
    renderWith(<PendingUnitTimecardsPanel />);

    fireEvent.click(await screen.findByRole('button', { name: /Từ chối/ }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Từ chối' }));
    expect(await within(dialog).findByText(/Phải ghi lý do từ chối/)).toBeInTheDocument();
    expect(reject).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText(/Lý do từ chối/), { target: { value: 'Thiếu công ngày 12' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Từ chối' }));
    await waitFor(() => expect(reject).toHaveBeenCalledWith('a1', { comment: 'Thiếu công ngày 12', rowVersionBase64: 'rv-1' }));
  });

  it('409 khi duyệt: tải lại, giữ hộp thoại với phiên bản mới; duyệt lại dùng phiên bản mới', async () => {
    const inbox = vi.spyOn(taPeriodApprovalService, 'inbox').mockResolvedValue([approval()]);
    const approve = vi
      .spyOn(taPeriodApprovalService, 'approve')
      .mockRejectedValueOnce(apiError(409, 'CONCURRENCY_CONFLICT', 'Đã đổi'))
      .mockResolvedValueOnce(undefined);
    renderWith(<PendingUnitTimecardsPanel />);

    fireEvent.click(await screen.findByRole('button', { name: /^Duyệt$/ }));
    const dialog = await screen.findByRole('alertdialog');
    inbox.mockResolvedValue([approval({ rowVersionBase64: 'rv-2', resetCount: 1 })]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Duyệt' }));

    expect(await within(dialog).findByText(/người khác/i)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Duyệt' }));
    await waitFor(() => expect(approve).toHaveBeenLastCalledWith('a1', { comment: null, rowVersionBase64: 'rv-2' }));
  });

  it('chi tiết: tổng công từng nhân viên kèm mã nhân viên', async () => {
    vi.spyOn(taPeriodApprovalService, 'inbox').mockResolvedValue([approval()]);
    vi.spyOn(taPeriodApprovalService, 'employees').mockResolvedValue([
      {
        employeeId: 'e1', employeeCode: 'NV001', employeeName: 'Nguyễn An', dayCount: 22, recognizedCardCount: 21.5, workingCardCount: 20.5,
        leavePaidCardCount: 1, leaveUnpaidCardCount: 0, absentCardCount: 0, holidayCardCount: 0, lateMinutes: 35, earlyMinutes: 0, otApprovedMinutes: 120,
      },
    ]);
    renderWith(<PendingUnitTimecardsPanel />);

    fireEvent.click(await screen.findByRole('button', { name: 'Xem bảng công Phòng Kế toán' }));
    expect(await screen.findByText('Nguyễn An')).toBeInTheDocument();
    expect(screen.getByText('NV001')).toBeInTheDocument();
    expect(screen.getByText('21,5')).toBeInTheDocument();
    expect(screen.getByText('35p')).toBeInTheDocument();
    expect(screen.getByText('2g')).toBeInTheDocument();
  });
});

// =====================================================================================
describe('Màn kỳ công — ngăn kéo bảng công đơn vị (HR)', () => {
  const openDrawer = async () => {
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as any);
    vi.spyOn(taPeriodService, 'list').mockResolvedValue({ items: [period()], page: 1, pageSize: 25, totalItems: 1, totalPages: 1 } as any);
    renderWith(<TaPeriodsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Xem bảng công đơn vị kỳ 2026-12' }));
  };

  it('liệt kê đơn vị (bị từ chối lên đầu), tiến độ; HR gửi duyệt lại đơn vị bị từ chối và cập nhật đơn vị', async () => {
    signIn(['ta.timecard.view', 'ta.period.manage']);
    vi.spyOn(taPeriodApprovalService, 'listByPeriod').mockResolvedValue([
      approval({ status: 'Approved' }),
      approval({ id: 'a2', orgUnitName: 'Phòng Kho', status: 'Rejected', comment: 'Thiếu công', rowVersionBase64: 'rv-9' }),
    ]);
    const resubmit = vi.spyOn(taPeriodApprovalService, 'resubmit').mockResolvedValue(undefined);
    const sync = vi.spyOn(taPeriodApprovalService, 'sync').mockResolvedValue({ createdApprovalCount: 0, addedEmployeeCount: 1, resetApprovalCount: 0, employeesWithoutUnitCount: 0 });
    await openDrawer();

    expect(await screen.findByText('1/2 đã duyệt · 1 bị từ chối')).toBeInTheDocument();
    const names = screen.getAllByText(/^Phòng (Kho|Kế toán)$/).map((n) => n.textContent);
    expect(names).toEqual(['Phòng Kho', 'Phòng Kế toán']);

    fireEvent.click(screen.getByRole('button', { name: /Gửi duyệt lại/ }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gửi duyệt lại' }));
    await waitFor(() => expect(resubmit).toHaveBeenCalledWith('a2', 'rv-9'));

    fireEvent.click(screen.getByRole('button', { name: /Cập nhật đơn vị/ }));
    await waitFor(() => expect(sync).toHaveBeenCalledWith('p1'));
  });

  it('chỉ có quyền xem: không có nút gửi duyệt lại / cập nhật đơn vị', async () => {
    signIn(['ta.timecard.view']);
    vi.spyOn(taPeriodApprovalService, 'listByPeriod').mockResolvedValue([approval({ status: 'Rejected' })]);
    await openDrawer();

    expect(await screen.findByText('0/1 đã duyệt · 1 bị từ chối')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Gửi duyệt lại/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cập nhật đơn vị/ })).not.toBeInTheDocument();
  });

  it('403: báo không có quyền thay vì lỗi chung', async () => {
    vi.spyOn(taPeriodApprovalService, 'listByPeriod').mockRejectedValue(apiError(403, 'FORBIDDEN', 'Không có quyền'));
    await openDrawer();
    expect(await screen.findByText('Bạn không có quyền xem bảng công đơn vị của kỳ này')).toBeInTheDocument();
  });

  it('kỳ chưa tới bước quản lý duyệt: trống có giải thích', async () => {
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([] as any);
    vi.spyOn(taPeriodService, 'list').mockResolvedValue({ items: [period({ status: 'Open' })], page: 1, pageSize: 25, totalItems: 1, totalPages: 1 } as any);
    vi.spyOn(taPeriodApprovalService, 'listByPeriod').mockResolvedValue([]);
    renderWith(<TaPeriodsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Xem bảng công đơn vị kỳ 2026-12' }));
    expect(await screen.findByText('Kỳ chưa tới bước quản lý duyệt')).toBeInTheDocument();
  });
});
