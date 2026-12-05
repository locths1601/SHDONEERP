import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuthStore } from '@/stores/authStore';
import { MyRequestsPanel } from '../components/MyRequestsPanel';
import { PendingTaRequestsPanel } from '../components/PendingTaRequestsPanel';
import { TaOtRequestPage } from '../pages/TaOtRequestPage';
import { myTaRequestService, taOtRequestService } from '../services/taRequestsService';
import type { MyTaRequestListItem, TaOtRequestDetail, TaOtRequestListItem, TaOtRequestOptions, TaRequestInboxItem } from '../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const paged = <T,>(items: T[]) => ({ items, page: 1, pageSize: 20, totalItems: items.length, totalPages: 1 });

const apiError = (status: number, code: string, message: string, details?: { field: string; message: string }[]) =>
  Object.assign(new Error(message), { status, code, message, details });

const otRow = (over: Partial<TaOtRequestListItem> = {}): TaOtRequestListItem => ({
  id: 'o1',
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  department: 'Phòng Kế toán',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  workDate: '2026-12-03T00:00:00',
  mode: 'TimeRange',
  startAt: '2026-12-03T17:30:00',
  endAt: '2026-12-03T20:00:00',
  beforeNonOtHours: null,
  centerNonOtHours: null,
  afterNonOtHours: null,
  requestedMinutes: 150,
  compensation: 'CompOff',
  isLateRegistration: true,
  reason: 'Chốt số liệu cuối tháng',
  status: 'Submitted',
  submittedAtUtc: '2026-12-05T02:00:00Z',
  decidedAtUtc: null,
  decidedByUserId: null,
  decidedByName: null,
  decisionNote: null,
  approverUserId: 'u-manager',
  approverName: 'Trần Thị Quản Lý',
  createdAtUtc: '2026-12-05T02:00:00Z',
  rowVersionBase64: 'rvo1',
  ...over,
});

const otDetail = (over: Partial<TaOtRequestDetail> = {}): TaOtRequestDetail => ({
  ...otRow(),
  createdByUserId: 'u-employee',
  createdByName: 'Nguyễn Văn A',
  isMine: false,
  canDecide: true,
  canHrCancel: false,
  canHrSubmit: false,
  monthFromDate: '2026-12-01T00:00:00',
  monthApprovedMinutes: 600,
  monthPendingMinutes: 90,
  history: [{ action: 'Submit', fromState: '', toState: 'PendingApproval', actorUserId: 'u-employee', actorName: 'Nguyễn Văn A', comments: null, occurredAtUtc: '2026-12-05T02:00:00Z' }],
  ...over,
});

const options = (over: Partial<TaOtRequestOptions> = {}): TaOtRequestOptions => ({
  available: true, compOffEnabled: false, lateRegistrationDays: 0, today: '2026-12-05T00:00:00', earliestWorkDate: '2026-12-05T00:00:00', ...over,
});

const otInbox = (over: Partial<TaRequestInboxItem> = {}): TaRequestInboxItem => ({
  requestType: 'Ot',
  requestId: 'o1',
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  department: 'Phòng Kế toán',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  title: 'Pay',
  fromDate: '2026-12-07T00:00:00',
  toDate: '2026-12-07T00:00:00',
  totalDays: null,
  totalMinutes: 150,
  reason: 'Chốt số liệu',
  submittedAtUtc: '2026-12-05T02:00:00Z',
  assignedToMe: true,
  rowVersionBase64: 'rvo1',
  ...over,
});

const myOtRow = (over: Partial<MyTaRequestListItem> = {}): MyTaRequestListItem => ({
  requestType: 'Ot',
  id: 'o1',
  title: 'Pay',
  place: null,
  fromDate: '2026-12-07T00:00:00',
  toDate: '2026-12-07T00:00:00',
  unit: 'TimeRange',
  halfDaySession: null,
  startAt: '2026-12-07T22:00:00',
  endAt: '2026-12-08T02:00:00',
  totalMinutes: 240,
  totalDays: null,
  dayCount: null,
  reason: 'Bảo trì hệ thống',
  status: 'Submitted',
  submittedAtUtc: '2026-12-05T02:00:00Z',
  decidedByUserId: null,
  decidedByName: null,
  approverUserId: 'u-manager',
  approverName: 'Trần Thị Quản Lý',
  createdAtUtc: '2026-12-05T02:00:00Z',
  rowVersionBase64: 'rvo1',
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

/** Ô giờ / ô ngày dùng chung chỉ nhận giá trị khi rời ô (blur). */
const typeInto = (input: HTMLElement, value: string) => {
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};

const signIn = (permissions: string[]) =>
  useAuthStore.setState({ isAuthenticated: true, user: { id: 'u-hr', username: 'hr', fullName: 'HR', isAdmin: false, permissions } as never });

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('PendingTaRequestsPanel — đơn làm thêm giờ chung hộp chờ duyệt', () => {
  it('hiện đơn OT với nhãn loại đơn: hình thức · ngày · số giờ; duyệt đi qua endpoint của đơn OT với phiên bản dòng của nó', async () => {
    vi.spyOn(myTaRequestService, 'approvals').mockResolvedValue([otInbox()]);
    const approveOt = vi.spyOn(myTaRequestService, 'approveOt').mockResolvedValue(undefined);
    const approveLeave = vi.spyOn(myTaRequestService, 'approveLeave').mockResolvedValue(undefined);
    wrap(<PendingTaRequestsPanel />, '/approvals?tab=ta&taType=Ot');

    expect(await screen.findByText(/Trả lương · 07\/12\/2026 · 2 giờ 30 phút/)).toBeTruthy();
    expect(screen.getByText('Đơn làm thêm giờ')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Duyệt$/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Duyệt' }));

    await waitFor(() => expect(approveOt).toHaveBeenCalledWith('o1', { comment: null, rowVersionBase64: 'rvo1' }));
    expect(approveLeave).not.toHaveBeenCalled();
  });

  it('chi tiết đơn từ hộp chờ duyệt: lũy kế tháng (đã duyệt, đang chờ, cộng cả đơn này), cờ đăng ký bổ sung, hình thức nghỉ bù', async () => {
    vi.spyOn(myTaRequestService, 'approvals').mockResolvedValue([otInbox()]);
    const get = vi.spyOn(myTaRequestService, 'getOt').mockResolvedValue(otDetail());
    wrap(<PendingTaRequestsPanel />);

    fireEvent.click(await screen.findByRole('button', { name: /Xem chi tiết đơn/ }));
    const drawer = await screen.findByRole('dialog');

    expect(await within(drawer).findByText('10 giờ')).toBeTruthy();
    expect(within(drawer).getByText('1 giờ 30 phút')).toBeTruthy();
    expect(within(drawer).getByText('14 giờ')).toBeTruthy();
    expect(within(drawer).getByText(/từ 01\/12\/2026 đến 03\/12\/2026/)).toBeTruthy();
    expect(within(drawer).getAllByText('Đăng ký bổ sung').length).toBeGreaterThan(0);
    expect(within(drawer).getAllByText('Nghỉ bù').length).toBeGreaterThan(0);
    expect(within(drawer).getByRole('button', { name: /^Duyệt$/ })).toBeTruthy();
    expect(get).toHaveBeenCalledWith('o1');
  });
});

describe('MyRequestsPanel — đơn làm thêm giờ của tôi', () => {
  it('trống: có nút tạo đơn OT; lưới hiện đơn OT qua nửa đêm với hình thức và số giờ', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValueOnce(paged<MyTaRequestListItem>([]));
    const view = wrap(<MyRequestsPanel />);
    expect(await screen.findByText('Bạn chưa có đơn nào')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Tạo đơn làm thêm giờ/ }).length).toBeGreaterThan(0);
    view.unmount();

    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged([myOtRow()]));
    wrap(<MyRequestsPanel />);
    expect(await screen.findByText('Làm thêm giờ · Trả lương')).toBeTruthy();
    expect(screen.getByText('07/12/2026 · 22:00–02:00 (hôm sau)')).toBeTruthy();
    expect(screen.getByText('4 giờ')).toBeTruthy();
  });

  it('pháp nhân chưa bật nghỉ bù: không có lựa chọn nghỉ bù; gửi đơn theo khoảng giờ KHÔNG kèm mã nhân viên', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged<MyTaRequestListItem>([]));
    vi.spyOn(myTaRequestService, 'otOptions').mockResolvedValue(options());
    const create = vi.spyOn(myTaRequestService, 'createOt').mockResolvedValue({ id: 'new', status: 'Submitted', requestedMinutes: 150, isLateRegistration: false, approverUserId: 'u-manager' });
    wrap(<MyRequestsPanel />);

    fireEvent.click((await screen.findAllByRole('button', { name: /Tạo đơn làm thêm giờ/ }))[0]);
    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText('Pháp nhân chưa bật nghỉ bù nên chỉ chọn được trả lương.')).toBeTruthy();
    expect(within(drawer).queryByRole('radio', { name: 'Nghỉ bù' })).toBeNull();

    fireEvent.click(within(drawer).getByRole('button', { name: 'Gửi duyệt' }));
    expect(await within(drawer).findByText('Chọn giờ bắt đầu.')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();

    typeInto(within(drawer).getByLabelText(/Từ giờ/, { selector: 'input' }), '17:30');
    typeInto(within(drawer).getByLabelText(/Đến giờ/, { selector: 'input' }), '20:00');
    fireEvent.click(within(drawer).getByRole('button', { name: 'Gửi duyệt' }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    const payload = create.mock.calls[0][0];
    expect(payload).toMatchObject({ mode: 'TimeRange', startTime: '17:30', endTime: '20:00', compensation: 'Pay', afterNonOtHours: null, submit: true });
    expect('employeeId' in payload).toBe(false);
  });

  it('pháp nhân bật nghỉ bù: chọn được nghỉ bù; theo số giờ gửi đúng ba ô số giờ và không có giờ', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged<MyTaRequestListItem>([]));
    vi.spyOn(myTaRequestService, 'otOptions').mockResolvedValue(options({ compOffEnabled: true }));
    const create = vi.spyOn(myTaRequestService, 'createOt').mockResolvedValue({ id: 'new', status: 'Submitted', requestedMinutes: 120, isLateRegistration: false, approverUserId: null });
    wrap(<MyRequestsPanel />);

    fireEvent.click((await screen.findAllByRole('button', { name: /Tạo đơn làm thêm giờ/ }))[0]);
    const drawer = await screen.findByRole('dialog');
    fireEvent.click(await within(drawer).findByRole('radio', { name: 'Nghỉ bù' }));
    fireEvent.click(within(drawer).getByRole('radio', { name: 'Theo số giờ' }));
    fireEvent.change(within(drawer).getByLabelText(/Sau giờ làm/), { target: { value: '2' } });
    expect(within(drawer).getByText(/Tổng: 2 giờ/)).toBeTruthy();
    fireEvent.click(within(drawer).getByRole('button', { name: 'Gửi duyệt' }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][0]).toMatchObject({ mode: 'ByHour', compensation: 'CompOff', startTime: null, endTime: null, beforeNonOtHours: null, afterNonOtHours: 2 });
  });

  it('lỗi theo ô từ backend (vd. nghỉ bù vừa bị tắt) hiện dưới đúng ô và form không đóng', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged<MyTaRequestListItem>([]));
    vi.spyOn(myTaRequestService, 'otOptions').mockResolvedValue(options({ compOffEnabled: true }));
    vi.spyOn(myTaRequestService, 'createOt').mockRejectedValue(
      apiError(400, 'COMP_OFF_DISABLED', 'Pháp nhân của nhân viên chưa bật nghỉ bù.', [{ field: 'compensation', message: 'Pháp nhân của nhân viên chưa bật nghỉ bù.' }])
    );
    wrap(<MyRequestsPanel />);

    fireEvent.click((await screen.findAllByRole('button', { name: /Tạo đơn làm thêm giờ/ }))[0]);
    const drawer = await screen.findByRole('dialog');
    fireEvent.click(await within(drawer).findByRole('radio', { name: 'Nghỉ bù' }));
    typeInto(within(drawer).getByLabelText(/Từ giờ/, { selector: 'input' }), '17:30');
    typeInto(within(drawer).getByLabelText(/Đến giờ/, { selector: 'input' }), '20:00');
    fireEvent.click(within(drawer).getByRole('button', { name: 'Gửi duyệt' }));

    expect((await within(drawer).findAllByText('Pháp nhân của nhân viên chưa bật nghỉ bù.')).length).toBeGreaterThan(0);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('đăng ký bổ sung: form nói rõ hạn, ô ngày không nhận ngày trước hạn; ngày đã qua trong hạn hiện cờ "Đăng ký bổ sung"', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged<MyTaRequestListItem>([]));
    vi.spyOn(myTaRequestService, 'otOptions').mockResolvedValue(options({ lateRegistrationDays: 2, earliestWorkDate: '2026-12-03T00:00:00' }));
    const create = vi.spyOn(myTaRequestService, 'createOt').mockResolvedValue({ id: 'new', status: 'Submitted', requestedMinutes: 150, isLateRegistration: true, approverUserId: 'u-manager' });
    wrap(<MyRequestsPanel />);

    fireEvent.click((await screen.findAllByRole('button', { name: /Tạo đơn làm thêm giờ/ }))[0]);
    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText(/Được đăng ký bổ sung trong 2 ngày sau ngày làm thêm \(từ 03\/12\/2026\)/)).toBeTruthy();
    const workDate = within(drawer).getByLabelText(/Ngày làm thêm/, { selector: 'input' }) as HTMLInputElement;

    typeInto(workDate, '02/12/2026');
    expect(workDate.value).not.toBe('02/12/2026');

    typeInto(workDate, '03/12/2026');
    expect(within(drawer).getByText('Đăng ký bổ sung')).toBeTruthy();
    typeInto(within(drawer).getByLabelText(/Từ giờ/, { selector: 'input' }), '17:30');
    typeInto(within(drawer).getByLabelText(/Đến giờ/, { selector: 'input' }), '20:00');
    fireEvent.click(within(drawer).getByRole('button', { name: 'Gửi duyệt' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ workDate: '2026-12-03' })));
  });
});

describe('TaOtRequestPage — đơn làm thêm giờ của HR', () => {
  it('liệt kê đơn: nhân viên kèm mã, ngày · giờ, cờ đăng ký bổ sung, số giờ, hình thức; bộ lọc trên URL gửi lên API', async () => {
    signIn(['ta.ot_request.view']);
    const list = vi.spyOn(taOtRequestService, 'list').mockResolvedValue(paged([otRow(), otRow({ id: 'o2', mode: 'ByHour', startAt: null, endAt: null, afterNonOtHours: 2, beforeNonOtHours: 1, requestedMinutes: 180, compensation: 'Pay', isLateRegistration: false })]));
    wrap(<TaOtRequestPage />, '/ta/ot-requests?status=Submitted&comp=CompOff&mode=TimeRange');

    expect((await screen.findAllByText('Nguyễn Văn A')).length).toBe(2);
    expect(screen.getByText('03/12/2026 · 17:30–20:00')).toBeTruthy();
    expect(screen.getByText('Đăng ký bổ sung')).toBeTruthy();
    expect(screen.getByText('Trước 1 giờ · Sau 2 giờ')).toBeTruthy();
    expect(screen.getAllByText('Nghỉ bù').length).toBeGreaterThan(0);
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ status: 'Submitted', compensation: 'CompOff', mode: 'TimeRange', pageNumber: 1, pageSize: 20 }));
  });

  it('không có quyền (403): báo không có quyền và không có nút lập đơn', async () => {
    signIn(['ta.ot_request.view']);
    vi.spyOn(taOtRequestService, 'list').mockRejectedValue(apiError(403, 'FORBIDDEN', 'Forbidden'));
    wrap(<TaOtRequestPage />, '/ta/ot-requests');

    expect(await screen.findByText('Bạn không có quyền xem nội dung này')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Lập đơn/ })).toBeNull();
  });

  it('có quyền lập thay: danh sách trống có lời dẫn và nút lập đơn; form HR đòi chọn nhân viên', async () => {
    signIn(['ta.ot_request.view', 'ta.ot_request.create']);
    vi.spyOn(taOtRequestService, 'list').mockResolvedValue(paged<TaOtRequestListItem>([]));
    const create = vi.spyOn(taOtRequestService, 'create');
    wrap(<TaOtRequestPage />, '/ta/ot-requests');

    expect(await screen.findByText('Chưa có đơn làm thêm giờ nào')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: /Lập đơn/ })[0]);
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByText('Chọn nhân viên để biết pháp nhân có bật nghỉ bù không.')).toBeTruthy();
    fireEvent.click(within(drawer).getByRole('button', { name: 'Gửi duyệt' }));
    expect(await within(drawer).findByText('Chọn nhân viên.')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
  });

  it('HR mở đơn: duyệt thay cần quyền duyệt; xung đột phiên bản (409) báo trong hộp thoại', async () => {
    signIn(['ta.ot_request.view', 'ta.ot_request.approve']);
    vi.spyOn(taOtRequestService, 'list').mockResolvedValue(paged([otRow()]));
    vi.spyOn(taOtRequestService, 'get').mockResolvedValue(otDetail({ canHrCancel: true }));
    const approve = vi.spyOn(taOtRequestService, 'approve').mockRejectedValue(apiError(409, 'CONCURRENCY_CONFLICT', 'Đơn vừa được người khác xử lý.'));
    wrap(<TaOtRequestPage />, '/ta/ot-requests?open=o1');

    const drawer = await screen.findByRole('dialog');
    fireEvent.click(await within(drawer).findByRole('button', { name: /^Duyệt$/ }));
    const dialogs = await screen.findAllByRole('dialog');
    const confirm = dialogs[dialogs.length - 1];
    expect(within(confirm).getByText(/Lũy kế tháng \(gồm đơn này\): 14 giờ/)).toBeTruthy();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Duyệt' }));

    await waitFor(() => expect(approve).toHaveBeenCalledWith('o1', { comment: null, rowVersionBase64: 'rvo1' }));
    expect(await within(confirm).findByRole('alert')).toBeTruthy();
  });
});
