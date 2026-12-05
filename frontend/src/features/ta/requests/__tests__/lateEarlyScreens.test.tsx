import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuthStore } from '@/stores/authStore';
import { toIsoDate } from '../../shared';
import area from '../area';
import { MyRequestsPanel } from '../components/MyRequestsPanel';
import { PendingTaRequestsPanel } from '../components/PendingTaRequestsPanel';
import { TaLateEarlyRequestPage } from '../pages/TaLateEarlyRequestPage';
import { myTaRequestService, taLateEarlyRequestService } from '../services/taRequestsService';
import type { MyTaRequestListItem, TaLateEarlyDetail, TaLateEarlyListItem, TaRequestInboxItem } from '../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const paged = <T,>(items: T[]) => ({ items, page: 1, pageSize: 20, totalItems: items.length, totalPages: 1 });

const apiError = (status: number, code: string, message: string) => Object.assign(new Error(message), { status, code, message });

const row = (over: Partial<TaLateEarlyListItem> = {}): TaLateEarlyListItem => ({
  id: 'q1',
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  department: 'Phòng Kế toán',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  fromDate: '2026-12-07T00:00:00',
  toDate: '2026-12-31T00:00:00',
  dayCount: 25,
  lateInMinutes: 60,
  earlyOutMinutes: 0,
  reasonType: 'ChildCare',
  reason: 'Con dưới 12 tháng',
  status: 'Submitted',
  submittedAtUtc: '2026-12-05T02:00:00Z',
  decidedAtUtc: null,
  decidedByUserId: null,
  decidedByName: null,
  decisionNote: null,
  approverUserId: 'u-manager',
  approverName: 'Trần Thị Quản Lý',
  createdAtUtc: '2026-12-05T02:00:00Z',
  rowVersionBase64: 'rvq1',
  ...over,
});

const detail = (over: Partial<TaLateEarlyDetail> = {}): TaLateEarlyDetail => ({
  ...row(),
  createdByUserId: 'u-employee',
  createdByName: 'Nguyễn Văn A',
  isMine: false,
  canDecide: true,
  canHrCancel: false,
  canHrSubmit: false,
  history: [],
  ...over,
});

const inbox = (over: Partial<TaRequestInboxItem> = {}): TaRequestInboxItem => ({
  requestType: 'LateEarly',
  requestId: 'q1',
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  department: 'Phòng Kế toán',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  title: 'ChildCare',
  fromDate: '2026-12-07T00:00:00',
  toDate: '2026-12-31T00:00:00',
  totalDays: null,
  totalMinutes: null,
  lateInMinutes: 60,
  earlyOutMinutes: 15,
  reason: 'Con dưới 12 tháng',
  submittedAtUtc: '2026-12-05T02:00:00Z',
  assignedToMe: true,
  rowVersionBase64: 'rvq1',
  ...over,
});

const mine = (over: Partial<MyTaRequestListItem> = {}): MyTaRequestListItem => ({
  requestType: 'LateEarly',
  id: 'q1',
  title: 'ChildCare',
  place: null,
  fromDate: '2026-12-07T00:00:00',
  toDate: '2026-12-31T00:00:00',
  unit: null,
  halfDaySession: null,
  startAt: null,
  endAt: null,
  totalMinutes: 0,
  totalDays: null,
  dayCount: 25,
  lateInMinutes: 60,
  earlyOutMinutes: 15,
  reason: 'Con dưới 12 tháng',
  status: 'Submitted',
  submittedAtUtc: '2026-12-05T02:00:00Z',
  decidedByUserId: null,
  decidedByName: null,
  approverUserId: 'u-manager',
  approverName: 'Trần Thị Quản Lý',
  createdAtUtc: '2026-12-05T02:00:00Z',
  rowVersionBase64: 'rvq1',
  ...over,
});

const wrap = (ui: React.ReactElement, url = '/') =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );

const signIn = (permissions: string[]) =>
  useAuthStore.setState({ isAuthenticated: true, user: { id: 'u-hr', username: 'hr', fullName: 'HR', isAdmin: false, permissions } as never });

beforeEach(() => {
  vi.restoreAllMocks();
  signIn([]);
});

describe('khu vực đơn từ — màn đơn vào trễ / ra sớm', () => {
  it('màn HR cần quyền xem đơn vào trễ / ra sớm; mục menu ngay sau "Giải trình công"', () => {
    const screenDef = area.screens.find((s) => s.path === 'ta/late-early-requests');
    expect(screenDef?.permission).toBe('ta.late_early_request.view');
    expect(screenDef?.nav).toMatchObject({ group: 'ta', order: 34, label: 'Đơn vào trễ / ra sớm' });
  });
});

describe('MyRequestsPanel — đơn vào trễ / ra sớm của tôi', () => {
  it('lưới hiện đơn: lý do, khoảng ngày, số phút mỗi phía', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged([mine()]));
    wrap(<MyRequestsPanel />);
    expect(await screen.findByText('Vào trễ / ra sớm · Nuôi con nhỏ')).toBeTruthy();
    expect(screen.getByText('07/12/2026 → 31/12/2026')).toBeTruthy();
    expect(screen.getByText('Trễ 60 phút · Sớm 15 phút')).toBeTruthy();
  });

  it('tạo đơn: kiểm form trước khi gửi; gửi KHÔNG kèm mã nhân viên', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged<MyTaRequestListItem>([]));
    const create = vi.spyOn(myTaRequestService, 'createLateEarly').mockResolvedValue({ id: 'new', status: 'Submitted', approverUserId: 'u-manager' });
    wrap(<MyRequestsPanel />);

    fireEvent.click((await screen.findAllByRole('button', { name: 'Tạo đơn vào trễ / ra sớm' }))[0]);
    const drawer = await screen.findByRole('dialog');
    fireEvent.click(within(drawer).getByRole('radio', { name: 'Lý do khác' }));
    fireEvent.click(within(drawer).getByRole('button', { name: 'Gửi duyệt' }));
    expect(await within(drawer).findByText('Nhập số phút vào trễ hoặc ra sớm (ít nhất một phía).')).toBeTruthy();
    expect(within(drawer).getByText('Lý do khác: ghi rõ lý do.')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();

    fireEvent.change(within(drawer).getByLabelText(/Được ra sớm/, { selector: 'input' }), { target: { value: '20' } });
    fireEvent.change(within(drawer).getByLabelText(/Ghi chú/, { selector: 'textarea' }), { target: { value: 'Đưa đón con' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Gửi duyệt' }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    const today = toIsoDate(new Date());
    const payload = create.mock.calls[0][0];
    expect(payload).toEqual({ fromDate: today, toDate: today, lateInMinutes: 0, earlyOutMinutes: 20, reasonType: 'Other', reason: 'Đưa đón con', submit: true });
    expect('employeeId' in payload).toBe(false);
  });

  it('trùng khoảng ngày với đơn khác (backend): báo trong form, form không đóng', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged<MyTaRequestListItem>([]));
    vi.spyOn(myTaRequestService, 'createLateEarly').mockRejectedValue(
      apiError(400, 'LATE_EARLY_OVERLAP', 'Đã có đơn vào trễ / ra sớm khác đang chờ duyệt hoặc đã duyệt trùng khoảng ngày này.')
    );
    wrap(<MyRequestsPanel />);

    fireEvent.click((await screen.findAllByRole('button', { name: 'Tạo đơn vào trễ / ra sớm' }))[0]);
    const drawer = await screen.findByRole('dialog');
    fireEvent.change(within(drawer).getByLabelText(/Được vào trễ/, { selector: 'input' }), { target: { value: '30' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Gửi duyệt' }));

    expect((await within(drawer).findAllByText(/trùng khoảng ngày này/)).length).toBeGreaterThan(0);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});

describe('PendingTaRequestsPanel — đơn vào trễ / ra sớm trong hộp chờ duyệt', () => {
  it('tóm tắt: lý do · khoảng ngày · số phút; duyệt đi qua endpoint của đơn vào trễ / ra sớm với phiên bản dòng của nó', async () => {
    vi.spyOn(myTaRequestService, 'approvals').mockResolvedValue([inbox()]);
    const approveLateEarly = vi.spyOn(myTaRequestService, 'approveLateEarly').mockResolvedValue(undefined);
    const approveLeave = vi.spyOn(myTaRequestService, 'approveLeave').mockResolvedValue(undefined);
    wrap(<PendingTaRequestsPanel />, '/approvals?tab=ta&taType=LateEarly');

    expect(await screen.findByText('Nuôi con nhỏ · 07/12/2026 → 31/12/2026 · Trễ 60 phút · Sớm 15 phút')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Duyệt$/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Duyệt' }));

    await waitFor(() => expect(approveLateEarly).toHaveBeenCalledWith('q1', { comment: null, rowVersionBase64: 'rvq1' }));
    expect(approveLeave).not.toHaveBeenCalled();
  });

  it('chi tiết đơn chờ duyệt: số phút mỗi phía; hộp thoại duyệt nói hệ quả lên bảng công', async () => {
    vi.spyOn(myTaRequestService, 'approvals').mockResolvedValue([inbox()]);
    vi.spyOn(myTaRequestService, 'getLateEarly').mockResolvedValue(detail());
    wrap(<PendingTaRequestsPanel />);

    fireEvent.click(await screen.findByRole('button', { name: /Xem chi tiết đơn/ }));
    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText('60 phút')).toBeTruthy();
    expect(within(drawer).getByText('Không xin')).toBeTruthy();

    fireEvent.click(within(drawer).getByRole('button', { name: /^Duyệt$/ }));
    const dialogs = await screen.findAllByRole('dialog');
    expect(within(dialogs[dialogs.length - 1]).getByText(/cộng vào ngưỡng miễn trễ \/ sớm của mọi ngày trong khoảng/)).toBeTruthy();
  });
});

describe('TaLateEarlyRequestPage — đơn vào trễ / ra sớm của HR', () => {
  it('liệt kê đơn: nhân viên, khoảng ngày, số phút, lý do; bộ lọc trên URL gửi lên API', async () => {
    signIn(['ta.late_early_request.view']);
    const list = vi.spyOn(taLateEarlyRequestService, 'list').mockResolvedValue(
      paged([row(), row({ id: 'q2', fromDate: '2026-12-10T00:00:00', toDate: '2026-12-10T00:00:00', lateInMinutes: 0, earlyOutMinutes: 45, reasonType: 'Personal' })])
    );
    wrap(<TaLateEarlyRequestPage />, '/ta/late-early-requests?status=Submitted&reason=ChildCare&from=2026-12-01&to=2026-12-31');

    expect((await screen.findAllByText('Nguyễn Văn A')).length).toBe(2);
    expect(screen.getByText('07/12/2026 → 31/12/2026')).toBeTruthy();
    expect(screen.getByText('60 phút')).toBeTruthy();
    expect(screen.getByText('45 phút')).toBeTruthy();
    expect(screen.getAllByText('Nuôi con nhỏ').length).toBeGreaterThan(0);
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'Submitted', reasonType: 'ChildCare', fromDate: '2026-12-01', toDate: '2026-12-31', pageNumber: 1, pageSize: 20 })
    );
  });

  it('không có quyền (403): báo không có quyền và không có nút lập đơn', async () => {
    signIn(['ta.late_early_request.view']);
    vi.spyOn(taLateEarlyRequestService, 'list').mockRejectedValue(apiError(403, 'FORBIDDEN', 'Forbidden'));
    wrap(<TaLateEarlyRequestPage />, '/ta/late-early-requests');

    expect(await screen.findByText('Bạn không có quyền xem nội dung này')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Lập đơn/ })).toBeNull();
  });

  it('danh sách trống: có quyền lập thay thì có nút lập đơn', async () => {
    signIn(['ta.late_early_request.view', 'ta.late_early_request.create']);
    vi.spyOn(taLateEarlyRequestService, 'list').mockResolvedValue(paged<TaLateEarlyListItem>([]));
    wrap(<TaLateEarlyRequestPage />, '/ta/late-early-requests');

    expect(await screen.findByText('Chưa có đơn vào trễ / ra sớm nào')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Lập đơn vào trễ \/ ra sớm$/ }));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByText('Lập đơn vào trễ / ra sớm thay nhân viên')).toBeTruthy();
  });

  it('HR hủy thay đơn đã duyệt: hộp thoại nói bảng công được tính lại; lý do bắt buộc', async () => {
    signIn(['ta.late_early_request.view', 'ta.late_early_request.approve']);
    vi.spyOn(taLateEarlyRequestService, 'list').mockResolvedValue(paged([row({ status: 'Approved' })]));
    vi.spyOn(taLateEarlyRequestService, 'get').mockResolvedValue(detail({ status: 'Approved', canDecide: false, canHrCancel: true }));
    const cancel = vi.spyOn(taLateEarlyRequestService, 'cancel').mockResolvedValue(undefined);
    wrap(<TaLateEarlyRequestPage />, '/ta/late-early-requests?open=q1');

    const drawer = await screen.findByRole('dialog');
    fireEvent.click(await within(drawer).findByRole('button', { name: /Hủy đơn/ }));
    const dialogs = await screen.findAllByRole('dialog');
    const confirm = dialogs[dialogs.length - 1];
    expect(within(confirm).getByText(/thôi được cộng vào ngưỡng miễn trễ \/ sớm/)).toBeTruthy();
    fireEvent.click(within(confirm).getByRole('button', { name: /Hủy đơn/ }));
    expect(cancel).not.toHaveBeenCalled();

    fireEvent.change(within(confirm).getByRole('textbox'), { target: { value: 'Hết chế độ con nhỏ' } });
    fireEvent.click(within(confirm).getByRole('button', { name: /Hủy đơn/ }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith('q1', { reason: 'Hết chế độ con nhỏ', rowVersionBase64: 'rvq1' }));
  });
});
