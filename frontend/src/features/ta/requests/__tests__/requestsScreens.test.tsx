import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { MyLeaveRequestsPanel } from '../components/MyLeaveRequestsPanel';
import { PendingTaRequestsPanel } from '../components/PendingTaRequestsPanel';
import { myTaRequestService } from '../services/taRequestsService';
import type { TaLeaveRequestDetail, TaLeaveRequestListItem, TaLeaveTypeOption, TaRequestInboxItem } from '../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const paged = <T,>(items: T[]) => ({ items, page: 1, pageSize: 20, totalItems: items.length, totalPages: 1 });

const request = (over: Partial<TaLeaveRequestListItem> = {}): TaLeaveRequestListItem => ({
  id: 'r1',
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  department: 'Phòng Kế toán',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  leaveTypeId: 'lt1',
  leaveTypeCode: 'PN',
  leaveTypeName: 'Phép năm',
  payType: 'Paid',
  fromDate: '2026-12-07T00:00:00',
  toDate: '2026-12-08T00:00:00',
  unit: 'Day',
  halfDaySession: null,
  totalMinutes: 960,
  totalDays: 2,
  reason: 'Về quê',
  status: 'Submitted',
  submittedAtUtc: '2026-12-05T02:00:00Z',
  decidedAtUtc: null,
  decidedByUserId: null,
  decidedByName: null,
  decisionNote: null,
  approverUserId: 'u-manager',
  approverName: 'Trần Thị Quản Lý',
  createdAtUtc: '2026-12-05T02:00:00Z',
  rowVersionBase64: 'rv1',
  ...over,
});

const detail = (over: Partial<TaLeaveRequestDetail> = {}): TaLeaveRequestDetail => ({
  ...request(),
  createdByUserId: 'u-employee',
  createdByName: 'Nguyễn Văn A',
  attachmentCount: 0,
  isMine: false,
  canDecide: true,
  canHrCancel: false,
  canHrSubmit: false,
  intervals: [
    { workDate: '2026-12-07T00:00:00', unit: 'Day', halfDaySession: null, startAt: '2026-12-07T08:00:00', endAt: '2026-12-07T17:00:00', minutes: 480 },
    { workDate: '2026-12-08T00:00:00', unit: 'Day', halfDaySession: null, startAt: '2026-12-08T08:00:00', endAt: '2026-12-08T17:00:00', minutes: 480 },
  ],
  history: [{ action: 'Submit', fromState: '', toState: 'PendingApproval', actorUserId: 'u-employee', actorName: 'Nguyễn Văn A', comments: null, occurredAtUtc: '2026-12-05T02:00:00Z' }],
  ...over,
});

const inboxItem = (over: Partial<TaRequestInboxItem> = {}): TaRequestInboxItem => ({
  requestType: 'Leave',
  requestId: 'r1',
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  department: 'Phòng Kế toán',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  title: 'Phép năm',
  fromDate: '2026-12-07T00:00:00',
  toDate: '2026-12-08T00:00:00',
  totalDays: 2,
  totalMinutes: 960,
  reason: 'Về quê',
  submittedAtUtc: '2026-12-05T02:00:00Z',
  assignedToMe: true,
  rowVersionBase64: 'rv1',
  ...over,
});

const leaveType = (over: Partial<TaLeaveTypeOption> = {}): TaLeaveTypeOption => ({
  id: 'lt1', code: 'PN', name: 'Phép năm', payType: 'Paid', allowDay: true, allowHalfDay: true, allowHour: false, requiresAttachment: false, maxDaysPerRequest: null, ...over,
});

const apiError = (status: number, code: string, message: string) => Object.assign(new Error(message), { status, code, message });

const wrap = (ui: React.ReactElement, url = '/') =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('PendingTaRequestsPanel — tab "Đơn chấm công" của hộp chờ duyệt', () => {
  it('trống: nói rõ khi nào đơn sẽ xuất hiện', async () => {
    vi.spyOn(myTaRequestService, 'approvals').mockResolvedValue([]);
    wrap(<PendingTaRequestsPanel />);

    expect(await screen.findByText('Không có đơn chấm công nào chờ bạn duyệt')).toBeTruthy();
  });

  it('không có quyền (403): báo không có quyền thay vì danh sách trống', async () => {
    vi.spyOn(myTaRequestService, 'approvals').mockRejectedValue(apiError(403, 'FORBIDDEN', 'Forbidden'));
    wrap(<PendingTaRequestsPanel />);

    expect(await screen.findByText('Bạn không có quyền xem nội dung này')).toBeTruthy();
    expect(screen.queryByText('Không có đơn chấm công nào chờ bạn duyệt')).toBeNull();
  });

  it('hiện tên nhân viên kèm mã, loại nghỉ, khoảng ngày, tổng ngày; đơn chưa có người duyệt được đánh dấu', async () => {
    vi.spyOn(myTaRequestService, 'approvals').mockResolvedValue([inboxItem(), inboxItem({ requestId: 'r2', employeeCode: 'NV002', employeeName: 'Lê Thị B', assignedToMe: false })]);
    wrap(<PendingTaRequestsPanel />);

    expect(await screen.findByText('Nguyễn Văn A')).toBeTruthy();
    expect(screen.getByText('NV001')).toBeTruthy();
    expect(screen.getAllByText(/Phép năm · 07\/12\/2026 → 08\/12\/2026 · 2 ngày/).length).toBe(2);
    expect(screen.getAllByText('Chưa có người duyệt').length).toBe(1);
  });

  it('duyệt: gửi đúng đơn và phiên bản dòng đang thấy', async () => {
    vi.spyOn(myTaRequestService, 'approvals').mockResolvedValue([inboxItem()]);
    const approve = vi.spyOn(myTaRequestService, 'approveLeave').mockResolvedValue(undefined);
    wrap(<PendingTaRequestsPanel />);

    fireEvent.click(await screen.findByRole('button', { name: /^Duyệt$/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Duyệt' }));

    await waitFor(() => expect(approve).toHaveBeenCalledWith('r1', { comment: null, rowVersionBase64: 'rv1' }));
  });

  it('từ chối: bắt buộc ghi lý do trước khi gửi', async () => {
    vi.spyOn(myTaRequestService, 'approvals').mockResolvedValue([inboxItem()]);
    const reject = vi.spyOn(myTaRequestService, 'rejectLeave').mockResolvedValue(undefined);
    wrap(<PendingTaRequestsPanel />);

    fireEvent.click(await screen.findByRole('button', { name: /Từ chối/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Từ chối' }));

    expect(await within(dialog).findByText('Lý do từ chối không được để trống.')).toBeTruthy();
    expect(reject).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Trùng lịch bàn giao' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Từ chối' }));

    await waitFor(() => expect(reject).toHaveBeenCalledWith('r1', { comment: 'Trùng lịch bàn giao', rowVersionBase64: 'rv1' }));
  });

  it('xung đột phiên bản (409): báo trong hộp thoại, không đóng', async () => {
    vi.spyOn(myTaRequestService, 'approvals').mockResolvedValue([inboxItem()]);
    vi.spyOn(myTaRequestService, 'approveLeave').mockRejectedValue(apiError(409, 'CONCURRENCY_CONFLICT', 'Đơn vừa được người khác xử lý.'));
    wrap(<PendingTaRequestsPanel />);

    fireEvent.click(await screen.findByRole('button', { name: /^Duyệt$/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Duyệt' }));

    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});

describe('MyLeaveRequestsPanel — đơn nghỉ của tôi', () => {
  it('chưa có đơn: trạng thái trống có nút tạo đơn', async () => {
    vi.spyOn(myTaRequestService, 'listLeave').mockResolvedValue(paged<TaLeaveRequestListItem>([]));
    wrap(<MyLeaveRequestsPanel />);

    expect(await screen.findByText('Bạn chưa có đơn nghỉ nào')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Tạo đơn nghỉ/ }).length).toBeGreaterThan(0);
  });

  it('liệt kê đơn với trạng thái có nhãn tiếng Việt và người đang giữ đơn; lọc trạng thái gửi lên API', async () => {
    const list = vi.spyOn(myTaRequestService, 'listLeave').mockResolvedValue(paged([request(), request({ id: 'r2', status: 'Approved', decidedByUserId: 'u-manager', decidedByName: 'Trần Thị Quản Lý' })]));
    wrap(<MyLeaveRequestsPanel />, '/me/leave-requests?lrStatus=Submitted');

    expect((await screen.findAllByText('Trần Thị Quản Lý')).length).toBe(2);
    expect(screen.getAllByText('Chờ duyệt').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Đã duyệt').length).toBeGreaterThan(0);
    expect(list).toHaveBeenCalledWith({ status: 'Submitted', pageNumber: 1, pageSize: 20 });
  });

  it('lỗi tải: hiện lỗi và nút thử lại', async () => {
    vi.spyOn(myTaRequestService, 'listLeave').mockRejectedValue(apiError(500, 'SERVER_ERROR', 'Lỗi máy chủ'));
    wrap(<MyLeaveRequestsPanel />);

    expect(await screen.findByText('Không tải được đơn nghỉ của bạn')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Thử lại/ })).toBeTruthy();
  });

  it('mở đơn từ URL: chủ đơn thấy khoảng nghỉ theo ngày và nút hủy, không có nút duyệt', async () => {
    vi.spyOn(myTaRequestService, 'listLeave').mockResolvedValue(paged([request()]));
    vi.spyOn(myTaRequestService, 'getLeave').mockResolvedValue(detail({ isMine: true, canDecide: false }));
    wrap(<MyLeaveRequestsPanel />, '/me/leave-requests?lrOpen=r1');

    const drawer = await screen.findByRole('dialog');
    expect((await within(drawer).findAllByText('08:00–17:00', { exact: false })).length).toBe(2);
    expect(within(drawer).getByRole('button', { name: /Hủy đơn/ })).toBeTruthy();
    expect(within(drawer).queryByRole('button', { name: /^Duyệt$/ })).toBeNull();
  });

  it('tạo đơn: thiếu loại nghỉ thì báo lỗi tại trường và chưa gọi API', async () => {
    vi.spyOn(myTaRequestService, 'listLeave').mockResolvedValue(paged<TaLeaveRequestListItem>([]));
    vi.spyOn(myTaRequestService, 'leaveTypeOptions').mockResolvedValue([leaveType()]);
    const create = vi.spyOn(myTaRequestService, 'createLeave').mockResolvedValue({ id: 'new', status: 'Submitted', totalMinutes: 480, totalDays: 1, approverUserId: 'u-manager' });
    wrap(<MyLeaveRequestsPanel />);

    fireEvent.click((await screen.findAllByRole('button', { name: /Tạo đơn nghỉ/ }))[0]);
    const drawer = await screen.findByRole('dialog');

    // Chưa chọn loại nghỉ → báo lỗi tại trường, chưa gọi API.
    fireEvent.click(within(drawer).getByRole('button', { name: 'Gửi duyệt' }));
    expect(await within(drawer).findByText('Chọn loại nghỉ.')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
  });
});
