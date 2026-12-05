import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuthStore } from '@/stores/authStore';
import area from '../area';
import { ExplainDayLink } from '../components/ExplainDayLink';
import { MyRequestsPanel } from '../components/MyRequestsPanel';
import { PendingTaRequestsPanel } from '../components/PendingTaRequestsPanel';
import { TaExplanationPage } from '../pages/TaExplanationPage';
import { myTaRequestService, taExplanationService } from '../services/taRequestsService';
import type { MyTaRequestListItem, TaExplanationDetail, TaExplanationListItem, TaRequestInboxItem } from '../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const paged = <T,>(items: T[]) => ({ items, page: 1, pageSize: 20, totalItems: items.length, totalPages: 1 });

const apiError = (status: number, code: string, message: string) => Object.assign(new Error(message), { status, code, message });

const row = (over: Partial<TaExplanationListItem> = {}): TaExplanationListItem => ({
  id: 'x1',
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  department: 'Phòng Kế toán',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  workDate: '2026-12-03T00:00:00',
  missingType: 'Both',
  proposedIn: '2026-12-03T08:00:00',
  proposedOut: '2026-12-03T17:30:00',
  reason: 'Quên chấm công',
  status: 'Submitted',
  submittedAtUtc: '2026-12-04T02:00:00Z',
  decidedAtUtc: null,
  decidedByUserId: null,
  decidedByName: null,
  decisionNote: null,
  approverUserId: 'u-manager',
  approverName: 'Trần Thị Quản Lý',
  createdAtUtc: '2026-12-04T02:00:00Z',
  rowVersionBase64: 'rvx1',
  ...over,
});

const detail = (over: Partial<TaExplanationDetail> = {}): TaExplanationDetail => ({
  ...row(),
  createdByUserId: 'u-employee',
  createdByName: 'Nguyễn Văn A',
  isMine: false,
  canDecide: true,
  canHrCancel: false,
  canHrSubmit: false,
  logs: [],
  history: [],
  ...over,
});

const inbox = (over: Partial<TaRequestInboxItem> = {}): TaRequestInboxItem => ({
  requestType: 'Explanation',
  requestId: 'x1',
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  department: 'Phòng Kế toán',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  title: 'In',
  fromDate: '2026-12-03T00:00:00',
  toDate: '2026-12-03T00:00:00',
  totalDays: null,
  totalMinutes: null,
  reason: 'Quên chấm công',
  submittedAtUtc: '2026-12-04T02:00:00Z',
  assignedToMe: true,
  rowVersionBase64: 'rvx1',
  ...over,
});

const mine = (over: Partial<MyTaRequestListItem> = {}): MyTaRequestListItem => ({
  requestType: 'Explanation',
  id: 'x1',
  title: 'In',
  place: null,
  fromDate: '2026-12-03T00:00:00',
  toDate: '2026-12-03T00:00:00',
  unit: 'In',
  halfDaySession: null,
  startAt: '2026-12-03T08:00:00',
  endAt: null,
  totalMinutes: 0,
  totalDays: null,
  dayCount: null,
  reason: 'Quên chấm công',
  status: 'Submitted',
  submittedAtUtc: '2026-12-04T02:00:00Z',
  decidedByUserId: null,
  decidedByName: null,
  approverUserId: 'u-manager',
  approverName: 'Trần Thị Quản Lý',
  createdAtUtc: '2026-12-04T02:00:00Z',
  rowVersionBase64: 'rvx1',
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
  signIn([]);
});

describe('khu vực đơn từ — màn giải trình công', () => {
  it('màn HR cần quyền xem giải trình; mục menu ngay sau "Đơn làm thêm giờ"', () => {
    const screenDef = area.screens.find((s) => s.path === 'ta/explanations');
    expect(screenDef?.permission).toBe('ta.explanation.view');
    expect(screenDef?.nav).toMatchObject({ group: 'ta', order: 33, label: 'Giải trình công' });
  });
});

describe('MyRequestsPanel — giải trình công của tôi', () => {
  it('lưới hiện đơn giải trình: phía bị thiếu và giờ đề xuất', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged([mine()]));
    wrap(<MyRequestsPanel />);
    expect(await screen.findByText('Giải trình · Thiếu giờ vào')).toBeTruthy();
    expect(screen.getByText('03/12/2026 · Vào 08:00')).toBeTruthy();
  });

  it('mở từ một ngày thiếu chấm công (URL): form điền sẵn ngày và phía thiếu; gửi KHÔNG kèm mã nhân viên', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged<MyTaRequestListItem>([]));
    const create = vi.spyOn(myTaRequestService, 'createExplanation').mockResolvedValue({ id: 'new', status: 'Submitted', approverUserId: 'u-manager' });
    wrap(<MyRequestsPanel />, '/me/attendance?tab=requests&lrExplain=2026-12-03&lrMissing=Out');

    const drawer = await screen.findByRole('dialog');
    expect((within(drawer).getByLabelText(/Ngày giải trình/, { selector: 'input' }) as HTMLInputElement).value).toBe('03/12/2026');
    expect(within(drawer).getByRole('radio', { name: 'Thiếu giờ ra' }).getAttribute('aria-checked')).toBe('true');
    // Thiếu giờ ra: không hỏi giờ vào.
    expect(within(drawer).queryByLabelText(/Giờ vào/, { selector: 'input' })).toBeNull();

    fireEvent.click(within(drawer).getByRole('button', { name: 'Gửi duyệt' }));
    expect(await within(drawer).findByText('Chọn giờ ra đề xuất.')).toBeTruthy();
    expect(within(drawer).getByText('Ghi lý do giải trình.')).toBeTruthy();
    expect(create).not.toHaveBeenCalled();

    typeInto(within(drawer).getByLabelText(/Giờ ra/, { selector: 'input' }), '17:30');
    fireEvent.change(within(drawer).getByLabelText(/Lý do/, { selector: 'textarea' }), { target: { value: 'Máy chấm công lỗi' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Gửi duyệt' }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    const payload = create.mock.calls[0][0];
    expect(payload).toEqual({ workDate: '2026-12-03', missingType: 'Out', proposedInTime: null, proposedOutTime: '17:30', outNextDay: false, reason: 'Máy chấm công lỗi', submit: true });
    expect('employeeId' in payload).toBe(false);
  });

  it('trùng đơn giải trình khác (backend): báo trong form, form không đóng', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue(paged<MyTaRequestListItem>([]));
    vi.spyOn(myTaRequestService, 'createExplanation').mockRejectedValue(apiError(400, 'EXPLANATION_OVERLAP', 'Đã có đơn giải trình khác cho ngày này.'));
    wrap(<MyRequestsPanel />, '/?lrExplain=2026-12-03&lrMissing=In');

    const drawer = await screen.findByRole('dialog');
    typeInto(within(drawer).getByLabelText(/Giờ vào/, { selector: 'input' }), '08:00');
    fireEvent.change(within(drawer).getByLabelText(/Lý do/, { selector: 'textarea' }), { target: { value: 'Quên chấm' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Gửi duyệt' }));

    expect((await within(drawer).findAllByText('Đã có đơn giải trình khác cho ngày này.')).length).toBeGreaterThan(0);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});

describe('PendingTaRequestsPanel — đơn giải trình trong hộp chờ duyệt', () => {
  it('tóm tắt: phía thiếu · ngày; duyệt đi qua endpoint của đơn giải trình với phiên bản dòng của nó', async () => {
    vi.spyOn(myTaRequestService, 'approvals').mockResolvedValue([inbox()]);
    const approveExplanation = vi.spyOn(myTaRequestService, 'approveExplanation').mockResolvedValue(undefined);
    const approveLeave = vi.spyOn(myTaRequestService, 'approveLeave').mockResolvedValue(undefined);
    wrap(<PendingTaRequestsPanel />, '/approvals?tab=ta&taType=Explanation');

    expect(await screen.findByText('Thiếu giờ vào · 03/12/2026')).toBeTruthy();
    expect(screen.getByText('Giải trình công')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Duyệt$/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Duyệt' }));

    await waitFor(() => expect(approveExplanation).toHaveBeenCalledWith('x1', { comment: null, rowVersionBase64: 'rvx1' }));
    expect(approveLeave).not.toHaveBeenCalled();
  });

  it('chi tiết đơn chờ duyệt: chưa có log — nói rõ log được tạo khi duyệt; hộp thoại duyệt nói hệ quả', async () => {
    vi.spyOn(myTaRequestService, 'approvals').mockResolvedValue([inbox()]);
    vi.spyOn(myTaRequestService, 'getExplanation').mockResolvedValue(detail());
    wrap(<PendingTaRequestsPanel />);

    fireEvent.click(await screen.findByRole('button', { name: /Xem chi tiết đơn/ }));
    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText(/được tạo theo giờ đề xuất khi đơn được duyệt/)).toBeTruthy();
    expect(within(drawer).getAllByText('Vào 08:00 · Ra 17:30').length).toBeGreaterThan(0);

    fireEvent.click(within(drawer).getByRole('button', { name: /^Duyệt$/ }));
    const dialogs = await screen.findAllByRole('dialog');
    expect(within(dialogs[dialogs.length - 1]).getByText(/sẽ được ghi thành log chấm công/)).toBeTruthy();
  });
});

describe('TaExplanationPage — giải trình công của HR', () => {
  it('liệt kê đơn: nhân viên, ngày, phía thiếu, giờ đề xuất; bộ lọc trên URL gửi lên API', async () => {
    signIn(['ta.explanation.view']);
    const list = vi.spyOn(taExplanationService, 'list').mockResolvedValue(
      paged([row(), row({ id: 'x2', missingType: 'Out', proposedIn: null, proposedOut: '2026-12-04T02:00:00' })])
    );
    wrap(<TaExplanationPage />, '/ta/explanations?status=Submitted&missing=Both');

    expect((await screen.findAllByText('Nguyễn Văn A')).length).toBe(2);
    expect(screen.getByText('Vào 08:00 · Ra 17:30')).toBeTruthy();
    expect(screen.getByText('Ra 02:00 (hôm sau)')).toBeTruthy();
    expect(screen.getAllByText('Thiếu cả giờ vào và giờ ra').length).toBeGreaterThan(0);
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ status: 'Submitted', missingType: 'Both', pageNumber: 1, pageSize: 20 }));
  });

  it('không có quyền (403): báo không có quyền và không có nút lập đơn', async () => {
    signIn(['ta.explanation.view']);
    vi.spyOn(taExplanationService, 'list').mockRejectedValue(apiError(403, 'FORBIDDEN', 'Forbidden'));
    wrap(<TaExplanationPage />, '/ta/explanations');

    expect(await screen.findByText('Bạn không có quyền xem nội dung này')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Lập đơn/ })).toBeNull();
  });

  it('liên kết từ ngày công: có quyền lập thay thì form mở sẵn ngày và phía thiếu; không có quyền thì không mở', async () => {
    signIn(['ta.explanation.view', 'ta.explanation.create']);
    vi.spyOn(taExplanationService, 'list').mockResolvedValue(paged<TaExplanationListItem>([]));
    const view = wrap(<TaExplanationPage />, '/ta/explanations?new=1&newEmp=e1&newDate=2026-12-02&newMissing=In');

    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByText('Lập đơn giải trình công thay nhân viên')).toBeTruthy();
    expect((within(drawer).getByLabelText(/Ngày giải trình/, { selector: 'input' }) as HTMLInputElement).value).toBe('02/12/2026');
    expect(within(drawer).getByRole('radio', { name: 'Thiếu giờ vào' }).getAttribute('aria-checked')).toBe('true');
    view.unmount();

    signIn(['ta.explanation.view']);
    wrap(<TaExplanationPage />, '/ta/explanations?new=1&newEmp=e1&newDate=2026-12-02&newMissing=In');
    expect(await screen.findByText('Chưa có đơn giải trình nào')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('HR hủy thay đơn đã duyệt: thấy log của đơn; hộp thoại nói log sẽ bị hủy; lý do bắt buộc', async () => {
    signIn(['ta.explanation.view', 'ta.explanation.approve']);
    vi.spyOn(taExplanationService, 'list').mockResolvedValue(paged([row({ status: 'Approved' })]));
    vi.spyOn(taExplanationService, 'get').mockResolvedValue(
      detail({
        status: 'Approved',
        canDecide: false,
        canHrCancel: true,
        logs: [
          { id: 'l1', logTime: '2026-12-03T08:00:00', status: 'Active', voidReason: null },
          { id: 'l2', logTime: '2026-12-04T02:00:00', status: 'Voided', voidReason: 'Tự động hủy: đơn giải trình công ngày 03/12/2026 đã bị hủy.' },
        ],
      })
    );
    const cancel = vi.spyOn(taExplanationService, 'cancel').mockResolvedValue(undefined);
    wrap(<TaExplanationPage />, '/ta/explanations?open=x1');

    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText('Đang hiệu lực')).toBeTruthy();
    expect(within(drawer).getByText('02:00 · 04/12/2026')).toBeTruthy();
    expect(within(drawer).getByText(/Tự động hủy: đơn giải trình công ngày 03\/12\/2026/)).toBeTruthy();

    fireEvent.click(within(drawer).getByRole('button', { name: /Hủy đơn/ }));
    const dialogs = await screen.findAllByRole('dialog');
    const confirm = dialogs[dialogs.length - 1];
    expect(within(confirm).getByText(/các log chấm công do đơn tạo ra sẽ bị hủy/)).toBeTruthy();
    fireEvent.click(within(confirm).getByRole('button', { name: /Hủy đơn/ }));
    expect(cancel).not.toHaveBeenCalled();

    fireEvent.change(within(confirm).getByRole('textbox'), { target: { value: 'Nhân viên khai sai giờ' } });
    fireEvent.click(within(confirm).getByRole('button', { name: /Hủy đơn/ }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith('x1', { reason: 'Nhân viên khai sai giờ', rowVersionBase64: 'rvx1' }));
  });
});

describe('ExplainDayLink — nút "Giải trình" của một ngày thiếu chấm công', () => {
  it('trang cá nhân: liên kết tới tab "Đơn từ" với ngày và phía thiếu; ngày không cần giải trình thì không hiện', () => {
    const view = wrap(<ExplainDayLink scope="me" workDate="2026-12-03T00:00:00" calculationStatus="MissingOut" />);
    expect(screen.getByRole('link', { name: /Giải trình công ngày 03\/12\/2026/ }).getAttribute('href')).toBe('/me/attendance?tab=requests&lrExplain=2026-12-03&lrMissing=Out');
    view.unmount();

    wrap(<ExplainDayLink scope="me" workDate="2026-12-03" calculationStatus="NoSchedule" />);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('HR: chỉ hiện khi có quyền lập thay; liên kết mang mã nhân viên của ngày công', () => {
    signIn(['ta.timecard.view']);
    const view = wrap(<ExplainDayLink scope="hr" employeeId="e1" workDate="2026-12-03" calculationStatus="MissingIn" />);
    expect(screen.queryByRole('link')).toBeNull();
    view.unmount();

    signIn(['ta.explanation.create']);
    wrap(<ExplainDayLink scope="hr" employeeId="e1" workDate="2026-12-03" calculationStatus="MissingIn" />);
    expect(screen.getByRole('link').getAttribute('href')).toBe('/ta/explanations?new=1&newEmp=e1&newDate=2026-12-03&newMissing=In');
  });
});
