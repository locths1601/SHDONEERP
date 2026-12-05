import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuthStore } from '@/stores/authStore';
import { MyLeaveRequestsPanel } from '../components/MyLeaveRequestsPanel';
import { MyRequestsPanel } from '../components/MyRequestsPanel';
import { PendingTaRequestsPanel } from '../components/PendingTaRequestsPanel';
import { TaMissionRequestPage } from '../pages/TaMissionRequestPage';
import { myTaRequestService, taMissionRequestService, taRequestAttachmentService } from '../services/taRequestsService';
import type {
  MyTaRequestListItem,
  TaLeaveRequestDetail,
  TaLeaveRequestListItem,
  TaLeaveTypeOption,
  TaMissionRequestDetail,
  TaMissionRequestListItem,
  TaRequestInboxItem,
} from '../types';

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
// ------------------------------------------------------------------ Dữ liệu mẫu của đơn công tác và "đơn của tôi"

const missionRow = (over: Partial<TaMissionRequestListItem> = {}): TaMissionRequestListItem => ({
  id: 'm1',
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  department: 'Phòng Kế toán',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  missionKind: 'Overseas',
  unit: 'MultiDay',
  fromDate: '2026-12-14T00:00:00',
  toDate: '2026-12-16T00:00:00',
  startAt: '2026-12-14T08:00:00',
  endAt: '2026-12-16T17:00:00',
  totalMinutes: 1440,
  dayCount: 3,
  location: 'Tokyo',
  countryCode: 'JP',
  purpose: 'Làm việc với đối tác',
  estimatedCost: 2500,
  currencyCode: 'USD',
  status: 'Submitted',
  submittedAtUtc: '2026-12-05T02:00:00Z',
  decidedAtUtc: null,
  decidedByUserId: null,
  decidedByName: null,
  decisionNote: null,
  approverUserId: 'u-manager',
  approverName: 'Trần Thị Quản Lý',
  createdAtUtc: '2026-12-05T02:00:00Z',
  rowVersionBase64: 'rvm1',
  ...over,
});

const missionDetail = (over: Partial<TaMissionRequestDetail> = {}): TaMissionRequestDetail => ({
  ...missionRow(),
  contactName: 'Chị Lan',
  contactPhone: '0905 000 111',
  createdByUserId: 'u-employee',
  createdByName: 'Nguyễn Văn A',
  attachmentCount: 1,
  isMine: true,
  canDecide: false,
  canHrCancel: false,
  canHrSubmit: false,
  intervals: [
    { workDate: '2026-12-14T00:00:00', startAt: '2026-12-14T08:00:00', endAt: '2026-12-14T17:00:00', minutes: 480 },
    { workDate: '2026-12-15T00:00:00', startAt: '2026-12-15T08:00:00', endAt: '2026-12-15T17:00:00', minutes: 480 },
    { workDate: '2026-12-16T00:00:00', startAt: '2026-12-16T08:00:00', endAt: '2026-12-16T17:00:00', minutes: 480 },
  ],
  history: [{ action: 'Submit', fromState: '', toState: 'PendingApproval', actorUserId: 'u-employee', actorName: 'Nguyễn Văn A', comments: null, occurredAtUtc: '2026-12-05T02:00:00Z' }],
  ...over,
});

const myRow = (over: Partial<MyTaRequestListItem> = {}): MyTaRequestListItem => ({
  requestType: 'Leave',
  id: 'r1',
  title: 'Phép năm',
  place: null,
  fromDate: '2026-12-07T00:00:00',
  toDate: '2026-12-08T00:00:00',
  unit: 'Day',
  halfDaySession: null,
  startAt: null,
  endAt: null,
  totalMinutes: 960,
  totalDays: 2,
  dayCount: null,
  reason: 'Về quê',
  status: 'Submitted',
  submittedAtUtc: '2026-12-05T02:00:00Z',
  decidedByUserId: null,
  decidedByName: null,
  approverUserId: 'u-manager',
  approverName: 'Trần Thị Quản Lý',
  createdAtUtc: '2026-12-05T02:00:00Z',
  rowVersionBase64: 'rv1',
  ...over,
});

const myMissionRow = (over: Partial<MyTaRequestListItem> = {}): MyTaRequestListItem =>
  myRow({
    requestType: 'Mission', id: 'm1', title: 'Overseas', place: 'Tokyo', fromDate: '2026-12-14T00:00:00', toDate: '2026-12-16T00:00:00', unit: 'MultiDay',
    startAt: '2026-12-14T08:00:00', endAt: '2026-12-16T17:00:00', totalMinutes: 1440, totalDays: null, dayCount: 3, reason: 'Làm việc với đối tác', rowVersionBase64: 'rvm1', ...over,
  });

describe('PendingTaRequestsPanel — đơn công tác chung hộp với đơn nghỉ', () => {
  const both = () => [inboxItem(), inboxItem({ requestType: 'Mission', requestId: 'm1', title: 'Overseas', totalDays: null, totalMinutes: 1440, reason: 'Làm việc với đối tác', rowVersionBase64: 'rvm1', fromDate: '2026-12-14T00:00:00', toDate: '2026-12-16T00:00:00' })];

  it('hiện cả hai loại đơn với nhãn loại đơn; đơn công tác hiện loại công tác và tổng giờ', async () => {
    vi.spyOn(myTaRequestService, 'approvals').mockResolvedValue(both());
    wrap(<PendingTaRequestsPanel />);

    expect(await screen.findByText(/Công tác nước ngoài · 14\/12\/2026 → 16\/12\/2026 · 24 giờ/)).toBeTruthy();
    expect(screen.getByText(/Phép năm · 07\/12\/2026 → 08\/12\/2026 · 2 ngày/)).toBeTruthy();
    expect(screen.getByText('Đơn công tác')).toBeTruthy();
    expect(screen.getByText('Đơn nghỉ')).toBeTruthy();
  });

  it('lọc theo loại đơn (trên URL): chỉ còn đơn của loại đó', async () => {
    vi.spyOn(myTaRequestService, 'approvals').mockResolvedValue(both());
    wrap(<PendingTaRequestsPanel />, '/approvals?tab=ta&taType=Mission');

    expect(await screen.findByText(/Công tác nước ngoài/)).toBeTruthy();
    expect(screen.queryByText(/Phép năm · 07\/12\/2026/)).toBeNull();
  });

  it('lọc loại đơn không còn đơn nào: nói rõ và cho bỏ lọc', async () => {
    vi.spyOn(myTaRequestService, 'approvals').mockResolvedValue([inboxItem()]);
    wrap(<PendingTaRequestsPanel />, '/approvals?tab=ta&taType=Mission');

    expect(await screen.findByText('Không có đơn công tác nào chờ bạn duyệt')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Xem mọi loại đơn' }));
    expect(await screen.findByText(/Phép năm · 07\/12\/2026/)).toBeTruthy();
  });

  it('duyệt / từ chối đơn công tác đi qua endpoint của đơn công tác với phiên bản dòng của nó', async () => {
    vi.spyOn(myTaRequestService, 'approvals').mockResolvedValue(both());
    const approveLeave = vi.spyOn(myTaRequestService, 'approveLeave').mockResolvedValue(undefined);
    const approveMission = vi.spyOn(myTaRequestService, 'approveMission').mockResolvedValue(undefined);
    wrap(<PendingTaRequestsPanel />, '/approvals?tab=ta&taType=Mission');

    fireEvent.click(await screen.findByRole('button', { name: /^Duyệt$/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Duyệt' }));

    await waitFor(() => expect(approveMission).toHaveBeenCalledWith('m1', { comment: null, rowVersionBase64: 'rvm1' }));
    expect(approveLeave).not.toHaveBeenCalled();
  });
});

describe('MyRequestsPanel — đơn của tôi (đơn nghỉ + đơn công tác)', () => {
  it('tên cũ MyLeaveRequestsPanel vẫn là cùng một panel', () => {
    expect(MyLeaveRequestsPanel).toBe(MyRequestsPanel);
  });

  it('chưa có đơn: trạng thái trống có nút tạo cả hai loại đơn', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged<MyTaRequestListItem>([]));
    wrap(<MyRequestsPanel />);

    expect(await screen.findByText('Bạn chưa có đơn nào')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Tạo đơn nghỉ/ }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: /Tạo đơn công tác/ }).length).toBeGreaterThan(0);
  });

  it('liệt kê cả hai loại đơn trong một lưới: loại đơn, nội dung, thời gian, tổng, trạng thái, người đang giữ đơn', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged([myRow(), myMissionRow({ status: 'Approved', decidedByUserId: 'u-manager', decidedByName: 'Trần Thị Quản Lý' })]));
    wrap(<MyRequestsPanel />);

    expect(await screen.findByText('Công tác nước ngoài · Tokyo')).toBeTruthy();
    expect(screen.getByText('Phép năm')).toBeTruthy();
    expect(screen.getByText('14/12/2026 → 16/12/2026')).toBeTruthy();
    expect(screen.getByText('3 ngày')).toBeTruthy();
    expect(screen.getByText('2 ngày')).toBeTruthy();
    expect(screen.getAllByText('Trần Thị Quản Lý').length).toBe(2);
    expect(screen.getAllByText('Chờ duyệt').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Đã duyệt').length).toBeGreaterThan(0);
  });

  it('lọc loại đơn và trạng thái (trên URL) được gửi lên API', async () => {
    const list = vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged([myMissionRow()]));
    wrap(<MyRequestsPanel />, '/me/leave-requests?lrType=Mission&lrStatus=Submitted');

    await screen.findByText('Công tác nước ngoài · Tokyo');
    expect(list).toHaveBeenCalledWith({ requestType: 'Mission', status: 'Submitted', pageNumber: 1, pageSize: 20 });
  });

  it('lọc không có kết quả: nói rõ loại đơn đang lọc và cho bỏ lọc', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged<MyTaRequestListItem>([]));
    wrap(<MyRequestsPanel />, '/me/leave-requests?lrType=Mission');

    expect(await screen.findByText('Không có đơn công tác nào')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Xem mọi đơn' })).toBeTruthy();
  });

  it('lỗi tải: hiện lỗi và nút thử lại', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockRejectedValue(apiError(500, 'SERVER_ERROR', 'Lỗi máy chủ'));
    wrap(<MyRequestsPanel />);

    expect(await screen.findByText('Không tải được đơn của bạn')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Thử lại/ })).toBeTruthy();
  });

  it('mở đơn nghỉ từ liên kết cũ (chỉ có lrOpen): chủ đơn thấy khoảng nghỉ theo ngày và nút hủy, không có nút duyệt', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged([myRow()]));
    vi.spyOn(myTaRequestService, 'getLeave').mockResolvedValue(detail({ isMine: true, canDecide: false }));
    wrap(<MyRequestsPanel />, '/me/leave-requests?lrOpen=r1');

    const drawer = await screen.findByRole('dialog');
    expect((await within(drawer).findAllByText('08:00–17:00', { exact: false })).length).toBe(2);
    expect(within(drawer).getByRole('button', { name: /Hủy đơn/ })).toBeTruthy();
    expect(within(drawer).queryByRole('button', { name: /^Duyệt$/ })).toBeNull();
  });

  it('mở đơn công tác: nội dung, chi phí kèm loại tiền, quốc gia, khoảng theo ngày và tệp đính kèm tải về được', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged([myMissionRow()]));
    vi.spyOn(myTaRequestService, 'getMission').mockResolvedValue(missionDetail());
    const files = vi.spyOn(taRequestAttachmentService, 'list').mockResolvedValue([
      { documentId: 'd1', fileName: 'giay-moi.pdf', contentType: 'application/pdf', fileSizeBytes: 20480, uploadedAtUtc: '2026-12-05T02:00:00Z' },
    ]);
    const download = vi.spyOn(taRequestAttachmentService, 'download').mockResolvedValue(undefined);
    wrap(<MyRequestsPanel />, '/me/leave-requests?lrOpen=m1&lrOpenType=Mission');

    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText('2.500 USD')).toBeTruthy();
    expect(within(drawer).getByText('(JP)')).toBeTruthy();
    expect(within(drawer).getByText('Chị Lan · 0905 000 111')).toBeTruthy();
    expect(within(drawer).getAllByText('08:00–17:00', { exact: false }).length).toBe(3);
    expect(within(drawer).getByRole('button', { name: /Hủy đơn/ })).toBeTruthy();

    expect(await within(drawer).findByText('giay-moi.pdf')).toBeTruthy();
    expect(within(drawer).getByText('20 KB')).toBeTruthy();
    expect(files).toHaveBeenCalledWith('me', 'Mission', 'm1');
    fireEvent.click(within(drawer).getByRole('button', { name: 'Tải tệp giay-moi.pdf' }));
    await waitFor(() => expect(download).toHaveBeenCalledWith('me', 'Mission', 'm1', expect.objectContaining({ documentId: 'd1', fileName: 'giay-moi.pdf' })));
  });

  it('đơn không có tệp đính kèm: không gọi API tệp', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged([myMissionRow()]));
    vi.spyOn(myTaRequestService, 'getMission').mockResolvedValue(missionDetail({ attachmentCount: 0 }));
    const files = vi.spyOn(taRequestAttachmentService, 'list').mockResolvedValue([]);
    wrap(<MyRequestsPanel />, '/me/leave-requests?lrOpen=m1&lrOpenType=Mission');

    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText('Không có', { selector: 'span' })).toBeTruthy();
    expect(files).not.toHaveBeenCalled();
  });

  it('đơn công tác không xem được (404): báo lỗi trong ngăn chi tiết, không hiện nội dung trống', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged([myMissionRow()]));
    vi.spyOn(myTaRequestService, 'getMission').mockRejectedValue(apiError(404, 'NOT_FOUND', 'Không tìm thấy đơn công tác.'));
    wrap(<MyRequestsPanel />, '/me/leave-requests?lrOpen=m1&lrOpenType=Mission');

    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText('Không tải được đơn công tác')).toBeTruthy();
  });

  it('tạo đơn nghỉ: thiếu loại nghỉ thì báo lỗi tại trường và chưa gọi API', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged<MyTaRequestListItem>([]));
    vi.spyOn(myTaRequestService, 'leaveTypeOptions').mockResolvedValue([leaveType()]);
    const create = vi.spyOn(myTaRequestService, 'createLeave').mockResolvedValue({ id: 'new', status: 'Submitted', totalMinutes: 480, totalDays: 1, approverUserId: 'u-manager' });
    wrap(<MyRequestsPanel />);

    fireEvent.click((await screen.findAllByRole('button', { name: /Tạo đơn nghỉ/ }))[0]);
    const drawer = await screen.findByRole('dialog');

    fireEvent.click(within(drawer).getByRole('button', { name: 'Gửi duyệt' }));
    expect(await within(drawer).findByText('Chọn loại nghỉ.')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
  });

  it('tạo đơn công tác: thiếu địa điểm thì báo tại trường; đủ thì gửi nội dung KHÔNG có mã nhân viên', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged<MyTaRequestListItem>([]));
    const create = vi.spyOn(myTaRequestService, 'createMission').mockResolvedValue({ id: 'new', status: 'Submitted', totalMinutes: 480, dayCount: 1, approverUserId: 'u-manager' });
    wrap(<MyRequestsPanel />);

    fireEvent.click((await screen.findAllByRole('button', { name: /Tạo đơn công tác/ }))[0]);
    const drawer = await screen.findByRole('dialog');
    fireEvent.click(within(drawer).getByRole('button', { name: 'Gửi duyệt' }));

    expect(await within(drawer).findByText('Ghi địa điểm công tác.')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();

    fireEvent.change(within(drawer).getByLabelText(/Địa điểm/), { target: { value: 'Chi nhánh Đà Nẵng' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Gửi duyệt' }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    const payload = create.mock.calls[0][0];
    expect(payload).toMatchObject({ missionKind: 'Domestic', unit: 'Day', location: 'Chi nhánh Đà Nẵng', countryCode: null, estimatedCost: null, currencyCode: null, submit: true });
    expect('employeeId' in payload).toBe(false);
  });

  it('tạo đơn công tác nước ngoài: đòi quốc gia; lỗi nghiệp vụ từ backend hiện trong form và form không đóng', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged<MyTaRequestListItem>([]));
    const create = vi.spyOn(myTaRequestService, 'createMission').mockRejectedValue(apiError(400, 'MISSION_OVERLAP', 'Ngày 07/12/2026 đã có đơn công tác khác.'));
    wrap(<MyRequestsPanel />);

    fireEvent.click((await screen.findAllByRole('button', { name: /Tạo đơn công tác/ }))[0]);
    const drawer = await screen.findByRole('dialog');
    fireEvent.click(within(drawer).getByRole('radio', { name: 'Công tác nước ngoài' }));
    fireEvent.change(within(drawer).getByLabelText(/Địa điểm/), { target: { value: 'Tokyo' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Gửi duyệt' }));

    expect(await within(drawer).findByText('Công tác nước ngoài phải ghi quốc gia.')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();

    fireEvent.change(within(drawer).getByLabelText(/Quốc gia/), { target: { value: 'jp' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Gửi duyệt' }));

    await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ missionKind: 'Overseas', countryCode: 'JP', location: 'Tokyo' })));
    expect(await within(drawer).findByText(/đã có đơn công tác khác/)).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});

describe('TaMissionRequestPage — đơn công tác của HR', () => {
  const signIn = (permissions: string[]) =>
    useAuthStore.setState({ isAuthenticated: true, user: { id: 'u-hr', username: 'hr', fullName: 'HR', isAdmin: false, permissions } as never });

  it('liệt kê đơn với nhân viên kèm mã, loại, địa điểm kèm quốc gia, thời gian, chi phí; bộ lọc trên URL gửi lên API', async () => {
    signIn(['ta.mission_request.view']);
    const list = vi.spyOn(taMissionRequestService, 'list').mockResolvedValue(paged([missionRow()]));
    wrap(<TaMissionRequestPage />, '/ta/mission-requests?kind=Overseas&status=Submitted');

    expect(await screen.findByText('Nguyễn Văn A')).toBeTruthy();
    expect(screen.getByText('NV001')).toBeTruthy();
    expect(screen.getByText('Tokyo (JP)')).toBeTruthy();
    expect(screen.getByText('14/12/2026 → 16/12/2026')).toBeTruthy();
    expect(screen.getByText('2.500 USD')).toBeTruthy();
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ missionKind: 'Overseas', status: 'Submitted', pageNumber: 1, pageSize: 20 }));
  });

  it('không có quyền lập thay: không có nút lập đơn; không có quyền (403): báo không có quyền', async () => {
    signIn(['ta.mission_request.view']);
    vi.spyOn(taMissionRequestService, 'list').mockRejectedValue(apiError(403, 'FORBIDDEN', 'Forbidden'));
    wrap(<TaMissionRequestPage />, '/ta/mission-requests');

    expect(await screen.findByText('Bạn không có quyền xem nội dung này')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Lập đơn công tác/ })).toBeNull();
  });

  it('có quyền lập thay: có nút lập đơn; danh sách trống có lời dẫn', async () => {
    signIn(['ta.mission_request.view', 'ta.mission_request.create']);
    vi.spyOn(taMissionRequestService, 'list').mockResolvedValue(paged<TaMissionRequestListItem>([]));
    wrap(<TaMissionRequestPage />, '/ta/mission-requests');

    expect(await screen.findByText('Chưa có đơn công tác nào')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Lập đơn công tác/ }).length).toBeGreaterThan(0);
  });

  it('HR mở đơn: duyệt thay cần quyền duyệt; xung đột phiên bản (409) báo trong hộp thoại', async () => {
    signIn(['ta.mission_request.view', 'ta.mission_request.approve']);
    vi.spyOn(taMissionRequestService, 'list').mockResolvedValue(paged([missionRow()]));
    vi.spyOn(taMissionRequestService, 'get').mockResolvedValue(missionDetail({ isMine: false, canDecide: true, canHrCancel: true, attachmentCount: 0 }));
    const approve = vi.spyOn(taMissionRequestService, 'approve').mockRejectedValue(apiError(409, 'CONCURRENCY_CONFLICT', 'Đơn vừa được người khác xử lý.'));
    wrap(<TaMissionRequestPage />, '/ta/mission-requests?open=m1');

    const drawer = await screen.findByRole('dialog');
    fireEvent.click(await within(drawer).findByRole('button', { name: /^Duyệt$/ }));
    const dialogs = await screen.findAllByRole('dialog');
    const confirm = dialogs[dialogs.length - 1];
    fireEvent.click(within(confirm).getByRole('button', { name: 'Duyệt' }));

    await waitFor(() => expect(approve).toHaveBeenCalledWith('m1', { comment: null, rowVersionBase64: 'rvm1' }));
    expect(await within(confirm).findByRole('alert')).toBeTruthy();
  });
});
