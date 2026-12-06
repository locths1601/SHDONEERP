import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuthStore } from '@/stores/authStore';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { employeeService } from '@/services/employeeService';
import { orgUnitService } from '@/services/orgUnitService';
import { myTaRequestService, taLeaveRequestService, taMissionRequestService, taOtRequestService } from '../../requests';
import { taScheduleService } from '../services/taScheduleService';
import { taSetupService } from '../../setup';
import type { TaRosterDay, TaRosterRequest, TaRosterRow } from '../types';
import { isoDayOfWeek } from '../../shared';
import { rosterDates } from '../utils/roster';
import { TaSchedulePage } from '../pages/TaSchedulePage';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

/** "Hôm nay" cố định: Thứ 7, 05/12/2026 → tuần hiện tại là 30/11 – 06/12/2026. */
const TODAY = new Date(2026, 11, 5, 10, 0, 0);
const WEEK = rosterDates('2026-11-30', '2026-12-06');

const day = (workDate: string, over: Partial<TaRosterDay> = {}): TaRosterDay => {
  const weekend = isoDayOfWeek(workDate) >= 6;
  return {
    workDate: `${workDate}T00:00:00`,
    isoDayOfWeek: isoDayOfWeek(workDate),
    hasEmployment: true,
    source: 'OrgUnit',
    requiredOneShift: true,
    dailyPatternCode: weekend ? 'OFF' : 'D_HC',
    shiftCode: weekend ? null : 'HC',
    shiftName: weekend ? null : 'Hành chính',
    shiftCardCount: weekend ? null : 1,
    startOffsetMinutes: weekend ? null : 480,
    endOffsetMinutes: weekend ? null : 1050,
    isCompensatoryWorkingDay: false,
    dayType: weekend ? 'Weekend' : 'Workday',
    requiredMinutes: weekend ? 0 : 480,
    ...over,
  };
};

const row = (employeeId: string, code: string, name: string): TaRosterRow => ({
  employeeId,
  employeeCode: code,
  employeeName: name,
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  orgUnitId: 'ou1',
  orgUnitName: 'Phòng Kế toán',
  days: WEEK.map((d) => day(d)),
});

const rows = (): TaRosterRow[] => [row('e1', 'NV001', 'Nguyễn Văn A'), row('e2', 'NV002', 'Trần Thị B')];

const req = (over: Partial<TaRosterRequest>): TaRosterRequest => ({
  requestType: 'Leave',
  requestId: 'r',
  employeeId: 'e1',
  workDate: '2026-12-01T00:00:00',
  status: 'Approved',
  startAt: null,
  endAt: null,
  minutes: 0,
  rowVersionBase64: null,
  canDecide: false,
  decideRoute: null,
  detailScope: null,
  unit: null,
  halfDaySession: null,
  payType: null,
  leaveTypeName: null,
  mode: null,
  compensation: null,
  lateInMinutes: null,
  earlyOutMinutes: null,
  missionKind: null,
  ...over,
});

/**
 * 01/12 (A): phép năm buổi chiều chờ duyệt (HR duyệt, xem đơn phạm vi HR) + OT 18:00–20:00 chờ duyệt (người được giao duyệt)
 * + công tác đã duyệt (không xem, không duyệt). 02/12 (A): phép theo giờ đã duyệt, loại phép bị che.
 */
const leave1 = (over: Partial<TaRosterRequest> = {}) =>
  req({
    requestId: 'l1',
    status: 'Submitted',
    unit: 'HalfDay',
    halfDaySession: 'PM',
    minutes: 240,
    leaveTypeName: 'Phép năm',
    canDecide: true,
    decideRoute: 'Hr',
    detailScope: 'hr',
    rowVersionBase64: 'rvL1',
    ...over,
  });
const requests = (over: Partial<TaRosterRequest> = {}): TaRosterRequest[] => [
  leave1(over),
  req({
    requestId: 'o1',
    requestType: 'Ot',
    status: 'Submitted',
    minutes: 120,
    mode: 'TimeRange',
    compensation: 'Pay',
    startAt: '2026-12-01T18:00:00',
    endAt: '2026-12-01T20:00:00',
    canDecide: true,
    decideRoute: 'Me',
    detailScope: 'me',
    rowVersionBase64: 'rvO1',
  }),
  req({ requestId: 'm1', requestType: 'Mission', minutes: 480, missionKind: 'Domestic' }),
  req({ requestId: 'l2', workDate: '2026-12-02T00:00:00', unit: 'Hour', minutes: 120, startAt: '2026-12-02T08:00:00', endAt: '2026-12-02T10:00:00' }),
];

const paged = <T,>(items: T[]) => ({ items, page: 1, pageSize: 25, totalItems: items.length, totalPages: 1 });
const apiError = (status: number, code: string, message: string) => Object.assign(new Error(message), { status, code, message });

const wrap = (url = '/ta/schedule') => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[url]}>
          <TaSchedulePage />
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

/** Bấm ô (đợi dấu hiệu đơn đã vẽ để đơn của trang chắc chắn đã về) → ngăn chi tiết ngày. */
const openDay = async (emp: string, date: string, waitForMarkers = true) => {
  const cell = await screen.findByTestId(`ta-roster-cell-${emp}-${date}`);
  if (waitForMarkers) await waitFor(() => expect(cell.querySelector('[data-roster-marker]')).not.toBeNull());
  fireEvent.click(cell);
  return screen.findByTestId('ta-roster-day-drawer');
};
const card = (type: string, id: string) => screen.getByTestId(`ta-roster-request-${type}-${id}`);
const actionDialog = (name: string) => screen.findByRole('dialog', { name });

describe('Bảng phân ca — ngăn chi tiết ngày', () => {
  let getRoster: MockInstance<typeof taScheduleService.getRoster>;
  let getRosterRequests: MockInstance<typeof taScheduleService.getRosterRequests>;
  let getRosterSummary: MockInstance<typeof taScheduleService.getRosterSummary>;

  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TODAY);
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: true, permissions: [], roles: [] } as any });
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as any);
    vi.spyOn(employeeService, 'getLookup').mockResolvedValue([
      { id: 'e1', employeeCode: 'NV001', fullName: 'Nguyễn Văn A', department: 'Kế toán' },
    ] as any);
    vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([] as any);
    vi.spyOn(taSetupService, 'list').mockResolvedValue([] as any);
    getRoster = vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue(paged(rows()));
    getRosterRequests = vi.spyOn(taScheduleService, 'getRosterRequests').mockResolvedValue(requests());
    getRosterSummary = vi
      .spyOn(taScheduleService, 'getRosterSummary')
      .mockResolvedValue({ employeeCount: 2, tooLarge: false, maxEmployees: 500, days: [], shiftCounts: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
    window.localStorage.clear();
  });

  it('opens_on_cell_click_with_date_name_code_title', async () => {
    wrap();
    const drawer = await openDay('e1', '2026-12-01');

    const title = screen.getByRole('heading', { name: /01\/12/ });
    expect(title).toHaveTextContent('01/12');
    expect(title).toHaveTextContent('Nguyễn Văn A');
    expect(title).toHaveTextContent('NV001');
    // Khối Ca: chi tiết ngày như trước (DayDetail).
    expect(within(drawer).getByTestId('ta-day-detail')).toHaveTextContent('Hành chính');
    expect(screen.getByTestId('ta-roster-cell-e1-2026-12-01')).toHaveAttribute('aria-expanded', 'true');
    // Mỗi đơn một thẻ, theo thứ tự Phép → Công tác → OT.
    const cards = Array.from(drawer.querySelectorAll('[data-testid^="ta-roster-request-"]')).map((c) => c.getAttribute('data-testid'));
    expect(cards).toEqual(['ta-roster-request-Leave-l1', 'ta-roster-request-Mission-m1', 'ta-roster-request-Ot-o1']);
    expect(card('Leave', 'l1')).toHaveTextContent('Phép năm');
    expect(card('Leave', 'l1')).toHaveTextContent('nửa ngày (buổi chiều)');
    expect(card('Leave', 'l1')).toHaveTextContent('Chờ duyệt');
    expect(card('Ot', 'o1')).toHaveTextContent('18:00–20:00');
    expect(card('Mission', 'm1')).toHaveTextContent('Đã duyệt');
    // Không có nút nhắc duyệt (đợt sau).
    expect(within(drawer).queryByRole('button', { name: /Nhắc/ })).toBeNull();
  });

  it('change_shift_button_only_with_schedule_edit', async () => {
    const { unmount } = wrap();
    const drawer = await openDay('e1', '2026-12-01');
    fireEvent.click(within(drawer).getByRole('button', { name: /Đổi ca ngày này/ }));

    const bulk = await screen.findByRole('dialog', { name: /Đổi ca hàng loạt/ });
    await waitFor(() => expect(within(bulk).getByRole('button', { name: 'Bỏ chọn Nguyễn Văn A (NV001)' })).toBeInTheDocument());
    expect((bulk.querySelector('#ta-bulk-override-from') as HTMLInputElement).value).toBe('01/12/2026');
    expect((bulk.querySelector('#ta-bulk-override-to') as HTMLInputElement).value).toBe('01/12/2026');
    expect(screen.queryByTestId('ta-roster-day-drawer')).toBeNull();
    unmount();

    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions: ['ta.schedule.view'], roles: [] } as any });
    wrap();
    const viewOnly = await openDay('e1', '2026-12-01');
    expect(within(viewOnly).getByTestId('ta-day-detail')).toHaveTextContent('Hành chính');
    expect(within(viewOnly).queryByRole('button', { name: /Đổi ca ngày này/ })).toBeNull();
  });

  it('view_button_hidden_when_detailScope_null_and_opens_detail_drawer_with_scope', async () => {
    const hrGet = vi.spyOn(taLeaveRequestService, 'get').mockReturnValue(new Promise(() => {}));
    const meGetOt = vi.spyOn(myTaRequestService, 'getOt').mockReturnValue(new Promise(() => {}));
    const hrGetOt = vi.spyOn(taOtRequestService, 'get').mockReturnValue(new Promise(() => {}));
    const mission = vi.spyOn(taMissionRequestService, 'get');
    wrap();
    await openDay('e1', '2026-12-01');

    expect(within(card('Mission', 'm1')).queryByRole('button', { name: /Xem đơn/ })).toBeNull();

    fireEvent.click(within(card('Ot', 'o1')).getByRole('button', { name: /Xem đơn/ }));
    await waitFor(() => expect(meGetOt).toHaveBeenCalledWith('o1'));
    expect(hrGetOt).not.toHaveBeenCalled();
    expect(await screen.findByRole('dialog', { name: /Đơn làm thêm giờ/ })).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Đơn làm thêm giờ/ })).toBeNull());

    fireEvent.click(within(card('Leave', 'l1')).getByRole('button', { name: /Xem đơn/ }));
    await waitFor(() => expect(hrGet).toHaveBeenCalledWith('l1'));
    expect(mission).not.toHaveBeenCalled();
  });

  it('approve_reject_hidden_without_canDecide', async () => {
    wrap();
    await openDay('e1', '2026-12-01');
    expect(within(card('Mission', 'm1')).queryByRole('button', { name: 'Duyệt' })).toBeNull();
    expect(within(card('Mission', 'm1')).queryByRole('button', { name: 'Từ chối' })).toBeNull();
    expect(within(card('Leave', 'l1')).getByRole('button', { name: 'Duyệt' })).toBeInTheDocument();
    expect(within(card('Leave', 'l1')).getByRole('button', { name: 'Từ chối' })).toBeInTheDocument();
  });

  it('approve_uses_hr_route_when_decideRoute_Hr', async () => {
    const hrApprove = vi.spyOn(taLeaveRequestService, 'approve').mockResolvedValue(undefined);
    const meApprove = vi.spyOn(myTaRequestService, 'approveLeave').mockResolvedValue(undefined);
    wrap();
    await openDay('e1', '2026-12-01');

    fireEvent.click(within(card('Leave', 'l1')).getByRole('button', { name: 'Duyệt' }));
    const dialog = await actionDialog('Duyệt đơn');
    expect(dialog).toHaveTextContent('Nguyễn Văn A');
    expect(dialog).toHaveTextContent('Phép năm');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Duyệt' }));

    await waitFor(() => expect(hrApprove).toHaveBeenCalledWith('l1', { comment: null, rowVersionBase64: 'rvL1' }));
    expect(meApprove).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Duyệt đơn' })).toBeNull());
  });

  it('uses_me_route_when_Me', async () => {
    const meApprove = vi.spyOn(myTaRequestService, 'approveOt').mockResolvedValue(undefined);
    const hrApprove = vi.spyOn(taOtRequestService, 'approve').mockResolvedValue(undefined);
    wrap();
    await openDay('e1', '2026-12-01');

    fireEvent.click(within(card('Ot', 'o1')).getByRole('button', { name: 'Duyệt' }));
    const dialog = await actionDialog('Duyệt đơn');
    fireEvent.change(within(dialog).getByLabelText(/Ý kiến/), { target: { value: 'Đồng ý' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Duyệt' }));

    await waitFor(() => expect(meApprove).toHaveBeenCalledWith('o1', { comment: 'Đồng ý', rowVersionBase64: 'rvO1' }));
    expect(hrApprove).not.toHaveBeenCalled();
  });

  it('reject_requires_reason', async () => {
    const reject = vi.spyOn(taLeaveRequestService, 'reject').mockResolvedValue(undefined);
    wrap();
    await openDay('e1', '2026-12-01');

    fireEvent.click(within(card('Leave', 'l1')).getByRole('button', { name: 'Từ chối' }));
    const dialog = await actionDialog('Từ chối đơn');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Từ chối' }));
    expect(await within(dialog).findByText('Lý do từ chối không được để trống.')).toBeInTheDocument();
    expect(reject).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText(/Lý do từ chối/), { target: { value: 'Trùng lịch kiểm kê' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Từ chối' }));
    await waitFor(() => expect(reject).toHaveBeenCalledWith('l1', { comment: 'Trùng lịch kiểm kê', rowVersionBase64: 'rvL1' }));
  });

  it('decide_success_refetches_roster_requests_and_summary', async () => {
    vi.spyOn(taLeaveRequestService, 'approve').mockResolvedValue(undefined);
    wrap();
    await openDay('e1', '2026-12-01');
    await waitFor(() => expect(getRosterSummary).toHaveBeenCalled());
    const before = { roster: getRoster.mock.calls.length, requests: getRosterRequests.mock.calls.length, summary: getRosterSummary.mock.calls.length };
    // Sau khi duyệt, máy chủ trả đơn đã duyệt → thẻ trong ngăn đổi theo.
    getRosterRequests.mockResolvedValue(requests({ status: 'Approved', canDecide: false, decideRoute: null }));

    fireEvent.click(within(card('Leave', 'l1')).getByRole('button', { name: 'Duyệt' }));
    fireEvent.click(within(await actionDialog('Duyệt đơn')).getByRole('button', { name: 'Duyệt' }));

    await waitFor(() => expect(getRosterRequests.mock.calls.length).toBeGreaterThan(before.requests));
    await waitFor(() => expect(getRoster.mock.calls.length).toBeGreaterThan(before.roster));
    await waitFor(() => expect(getRosterSummary.mock.calls.length).toBeGreaterThan(before.summary));
    await waitFor(() => expect(card('Leave', 'l1')).toHaveTextContent('Đã duyệt'));
    expect(within(card('Leave', 'l1')).queryByRole('button', { name: 'Duyệt' })).toBeNull();
    expect(screen.getByTestId('ta-roster-day-drawer')).toBeInTheDocument();
  });

  it('decide_conflict_shows_dialog_error_and_refetches', async () => {
    const approve = vi
      .spyOn(taLeaveRequestService, 'approve')
      .mockRejectedValueOnce(apiError(409, 'CONCURRENCY_CONFLICT', 'Đơn vừa được người khác xử lý.'))
      .mockRejectedValueOnce(apiError(409, 'REQUEST_NOT_PENDING', 'Đơn không còn ở trạng thái chờ duyệt.'));
    wrap();
    await openDay('e1', '2026-12-01');
    const before = getRosterRequests.mock.calls.length;
    // Người khác vừa sửa đơn (đổi loại phép): lần tải lại trả phiên bản dòng mới.
    getRosterRequests.mockResolvedValue(requests({ rowVersionBase64: 'rvL1b', leaveTypeName: 'Phép ốm' }));

    fireEvent.click(within(card('Leave', 'l1')).getByRole('button', { name: 'Duyệt' }));
    const dialog = await actionDialog('Duyệt đơn');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Duyệt' }));

    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Duyệt đơn' })).toBeInTheDocument();
    await waitFor(() => expect(getRosterRequests.mock.calls.length).toBeGreaterThan(before));

    // Bấm lại dùng phiên bản dòng MỚI; lỗi nghiệp vụ (đơn không còn chờ duyệt) hiện thông điệp của máy chủ.
    // Ngăn và hộp thoại đọc dữ liệu mới của đơn.
    await waitFor(() => expect(card('Leave', 'l1')).toHaveTextContent('Phép ốm'));
    expect(screen.getByRole('dialog', { name: 'Duyệt đơn' })).toHaveTextContent('Phép ốm');
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Duyệt đơn' })).getByRole('button', { name: 'Duyệt' }));
    await waitFor(() => expect(approve).toHaveBeenLastCalledWith('l1', { comment: null, rowVersionBase64: 'rvL1b' }));
    expect(await within(screen.getByRole('dialog', { name: 'Duyệt đơn' })).findByText(/Đơn không còn ở trạng thái chờ duyệt/)).toBeInTheDocument();
  });

  it('confirm_blocked_when_refreshed_row_can_no_longer_be_decided', async () => {
    const approve = vi
      .spyOn(taLeaveRequestService, 'approve')
      .mockRejectedValueOnce(apiError(409, 'CONCURRENCY_CONFLICT', 'Đơn vừa được người khác xử lý.'));
    wrap();
    await openDay('e1', '2026-12-01');
    // Người khác vừa duyệt: lần tải lại trả dòng đã duyệt, không còn duyệt được.
    getRosterRequests.mockResolvedValue(requests({ status: 'Approved', canDecide: false, decideRoute: null }));

    fireEvent.click(within(card('Leave', 'l1')).getByRole('button', { name: 'Duyệt' }));
    const dialog = await actionDialog('Duyệt đơn');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Duyệt' }));

    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(await within(dialog).findByTestId('ta-request-action-blocked')).toHaveTextContent('không còn duyệt được');
    const confirm = within(dialog).getByRole('button', { name: 'Duyệt' });
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(approve).toHaveBeenCalledTimes(1);
    // Đóng được để xem trạng thái mới.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Đóng' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Duyệt đơn' })).toBeNull());
    expect(card('Leave', 'l1')).toHaveTextContent('Đã duyệt');
  });

  it('confirm_blocked_when_refreshed_list_no_longer_has_the_request', async () => {
    const approve = vi
      .spyOn(taLeaveRequestService, 'approve')
      .mockRejectedValueOnce(apiError(409, 'CONCURRENCY_CONFLICT', 'Đơn vừa được người khác xử lý.'));
    wrap();
    await openDay('e1', '2026-12-01');
    // Đơn bị đổi sang ngày khác: không còn trong danh sách của ngày này.
    getRosterRequests.mockResolvedValue(requests().filter((r) => r.requestId !== 'l1'));

    fireEvent.click(within(card('Leave', 'l1')).getByRole('button', { name: 'Duyệt' }));
    const dialog = await actionDialog('Duyệt đơn');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Duyệt' }));

    expect(await within(dialog).findByTestId('ta-request-action-blocked')).toHaveTextContent('không còn trong ngày này');
    expect(within(dialog).getByRole('button', { name: 'Duyệt' })).toBeDisabled();
    expect(approve).toHaveBeenCalledTimes(1);
  });

  it('shifts_mode_drawer_lists_requests_and_decide_buttons', async () => {
    wrap('/ta/schedule?mode=shifts');
    // Ô "Bảng phân ca" không có dấu hiệu đơn → không đợi dấu hiệu.
    const drawer = await openDay('e1', '2026-12-01', false);
    const leave = await within(drawer).findByTestId('ta-roster-request-Leave-l1');
    expect(leave).toHaveTextContent('Chờ duyệt');
    expect(within(leave).getByRole('button', { name: 'Duyệt' })).toBeInTheDocument();
    expect(within(leave).getByRole('button', { name: 'Từ chối' })).toBeInTheDocument();
    expect(screen.getByTestId('ta-roster-cell-e1-2026-12-01').querySelector('[data-roster-marker]')).toBeNull();
  });

  it('masked_leave_shows_Nghỉ_phép_only', async () => {
    wrap();
    await openDay('e1', '2026-12-02');
    const masked = card('Leave', 'l2');
    expect(within(masked).getByText('Nghỉ phép')).toBeInTheDocument();
    expect(masked).toHaveTextContent('2h (08:00–10:00)');
    expect(masked).not.toHaveTextContent('Phép năm');
    expect(within(masked).queryByRole('button', { name: /Xem đơn/ })).toBeNull();
  });

  it('drawer_loading_and_empty_day_states', async () => {
    const { unmount } = wrap();
    // Ngày không có đơn: chỉ khối Ca, không có câu "không có đơn".
    // Đợi đơn của trang về (ô 01/12 có dấu hiệu) rồi mới mở ngày 04/12 — ngày không có đơn.
    await waitFor(() => expect(screen.getByTestId('ta-roster-cell-e1-2026-12-01').querySelector('[data-roster-marker]')).not.toBeNull());
    const empty = await openDay('e1', '2026-12-04', false);
    expect(within(empty).getByTestId('ta-day-detail')).toBeInTheDocument();
    expect(empty.querySelectorAll('[data-testid^="ta-roster-request-"]')).toHaveLength(0);
    expect(empty).not.toHaveTextContent(/Không có đơn/);
    expect(within(empty).queryByTestId('ta-roster-day-requests-loading')).toBeNull();
    unmount();

    // Đơn của trang chưa về: khối đơn hiện khung xương, khối Ca vẫn xem được.
    getRosterRequests.mockReturnValue(new Promise(() => {}));
    wrap();
    const loading = await openDay('e1', '2026-12-01', false);
    expect(within(loading).getByTestId('ta-day-detail')).toBeInTheDocument();
    expect(within(loading).getByTestId('ta-roster-day-requests-loading')).toBeInTheDocument();
  });

  it('drawer_requests_error_offers_retry', async () => {
    getRosterRequests.mockRejectedValue(apiError(500, 'INTERNAL', 'Lỗi máy chủ'));
    wrap();
    const drawer = await openDay('e1', '2026-12-01', false);
    const alert = await within(drawer).findByTestId('ta-roster-day-requests-error');
    getRosterRequests.mockResolvedValue(requests());
    fireEvent.click(within(alert).getByRole('button', { name: 'Thử lại' }));
    expect(await within(drawer).findByTestId('ta-roster-request-Leave-l1')).toBeInTheDocument();
  });
});
