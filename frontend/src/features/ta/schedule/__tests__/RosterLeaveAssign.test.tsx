import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuthStore } from '@/stores/authStore';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { employeeService } from '@/services/employeeService';
import { orgUnitService } from '@/services/orgUnitService';
import { taLeaveRequestService } from '../../requests';
import type { TaLeaveTypeOption } from '../../requests';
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

/**
 * Spec roster overlay §9 — gán phép nhanh ở chế độ "Nghỉ phép": bấm ô trống / kéo nhiều ô cùng dòng → ngăn "Gán phép"
 * (đơn nghỉ HR lập thay, nhân viên khoá); bấm ô đã có phép → ngăn chi tiết ngày có thêm nút "Gán phép".
 */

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

/** 01/12 (A): phép năm cả ngày đã duyệt. 02/12 (A): chỉ có OT (ô phép trống). */
const requests = (): TaRosterRequest[] => [
  req({ requestId: 'l1', unit: 'Day', minutes: 480, leaveTypeName: 'Phép năm', detailScope: 'hr' }),
  req({ requestId: 'o1', requestType: 'Ot', workDate: '2026-12-02T00:00:00', minutes: 120 }),
];

const leaveType = (over: Partial<TaLeaveTypeOption> = {}): TaLeaveTypeOption => ({
  id: 'lt1', code: 'PN', name: 'Phép năm', payType: 'Paid', allowDay: true, allowHalfDay: true, allowHour: false, requiresAttachment: false, maxDaysPerRequest: null, ...over,
});

const paged = <T,>(items: T[]) => ({ items, page: 1, pageSize: 25, totalItems: items.length, totalPages: 1 });

const wrap = (url = '/ta/schedule?mode=leave') => {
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

const signIn = (permissions: string[] | 'admin') =>
  useAuthStore.setState({
    isAuthenticated: true,
    user: (permissions === 'admin' ? { isAdmin: true, permissions: [], roles: [] } : { isAdmin: false, permissions, roles: [] }) as never,
  });

const HR_CREATE = ['ta.schedule.view', 'ta.leave_request.view', 'ta.leave_request.create'];

const cell = (emp: string, date: string) => screen.getByTestId(`ta-roster-cell-${emp}-${date}`);
/** Đợi đơn của trang về (ô 01/12 của A có dấu phép) — trước đó chưa biết ô nào trống. */
const ready = async () => {
  await screen.findByTestId('ta-roster-table');
  await waitFor(() => expect(cell('e1', '2026-12-01').querySelector('[data-roster-marker]')).not.toBeNull());
};
const assignDrawer = () => screen.findByRole('dialog', { name: /Gán phép/ });
const dateValue = (drawer: HTMLElement, key: 'from' | 'to') => (drawer.querySelector(`#ta-leave-form-${key}`) as HTMLInputElement).value;

describe('Bảng phân ca — gán phép nhanh ở chế độ Nghỉ phép (§9)', () => {
  let getRoster: MockInstance<typeof taScheduleService.getRoster>;
  let getRosterRequests: MockInstance<typeof taScheduleService.getRosterRequests>;
  let create: MockInstance<typeof taLeaveRequestService.create>;

  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TODAY);
    signIn('admin');
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as any);
    vi.spyOn(employeeService, 'getLookup').mockResolvedValue([] as any);
    vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([] as any);
    vi.spyOn(taSetupService, 'list').mockResolvedValue([] as any);
    getRoster = vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue(paged(rows()));
    getRosterRequests = vi.spyOn(taScheduleService, 'getRosterRequests').mockResolvedValue(requests());
    vi.spyOn(taScheduleService, 'getRosterSummary').mockResolvedValue({ employeeCount: 2, tooLarge: false, maxEmployees: 500, days: [], shiftCounts: [] });
    vi.spyOn(taLeaveRequestService, 'leaveTypeOptions').mockResolvedValue([leaveType()]);
    create = vi.spyOn(taLeaveRequestService, 'create').mockResolvedValue({
      id: 'new', status: 'Approved', totalMinutes: 480, totalDays: 1, approverUserId: null, approveNowFailedReason: null,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    window.localStorage.clear();
  });

  it('drag_across_three_cells_of_one_row_opens_assign_drawer_with_that_range', async () => {
    wrap();
    await ready();
    fireEvent.mouseDown(cell('e2', '2026-12-03'), { button: 0 });
    fireEvent.mouseOver(cell('e2', '2026-12-02'));
    // Kéo sang dòng khác không đổi dòng đang chọn.
    fireEvent.mouseOver(cell('e1', '2026-11-30'));
    fireEvent.mouseOver(cell('e2', '2026-12-01'));
    // Khoảng đang kéo được tô (từ ngày nhỏ đến ngày lớn), chỉ trên dòng đang chọn.
    for (const d of ['2026-12-01', '2026-12-02', '2026-12-03']) expect(cell('e2', d)).toHaveAttribute('data-selected', 'true');
    expect(cell('e2', '2026-12-04')).not.toHaveAttribute('data-selected');
    expect(cell('e1', '2026-11-30')).not.toHaveAttribute('data-selected');
    fireEvent.mouseUp(cell('e2', '2026-12-01'));
    fireEvent.click(cell('e2', '2026-12-01'));

    const drawer = await assignDrawer();
    expect(dateValue(drawer, 'from')).toBe('01/12/2026');
    expect(dateValue(drawer, 'to')).toBe('03/12/2026');
    // Nhân viên khoá: hiện tên + mã, không có ô chọn nhân viên.
    expect(drawer).toHaveTextContent('Trần Thị B');
    expect(drawer).toHaveTextContent('NV002');
    expect(drawer.querySelector('#ta-leave-form-employee')).toBeNull();
    // Không mở ngăn chi tiết ngày; vùng tô đã xoá.
    expect(screen.queryByTestId('ta-roster-day-drawer')).toBeNull();
    expect(cell('e2', '2026-12-02')).not.toHaveAttribute('data-selected');
  });

  it('escape_cancels_a_drag', async () => {
    wrap();
    await ready();
    fireEvent.mouseDown(cell('e2', '2026-12-01'), { button: 0 });
    fireEvent.mouseOver(cell('e2', '2026-12-02'));
    expect(cell('e2', '2026-12-02')).toHaveAttribute('data-selected', 'true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(cell('e2', '2026-12-02')).not.toHaveAttribute('data-selected');
    fireEvent.mouseUp(cell('e2', '2026-12-02'));
    expect(screen.queryByRole('dialog', { name: /Gán phép/ })).toBeNull();
  });

  it('click_empty_cell_opens_assign_drawer_for_that_day_with_employee_locked_and_no_draft', async () => {
    wrap();
    await ready();
    // Ô chỉ có OT là ô phép trống.
    fireEvent.click(cell('e1', '2026-12-02'));
    const drawer = await assignDrawer();
    expect(dateValue(drawer, 'from')).toBe('02/12/2026');
    expect(dateValue(drawer, 'to')).toBe('02/12/2026');
    expect(drawer).toHaveTextContent('Nguyễn Văn A');
    expect(drawer).toHaveTextContent('NV001');
    expect(drawer.querySelector('#ta-leave-form-employee')).toBeNull();
    expect(within(drawer).queryByRole('button', { name: 'Lưu nháp' })).toBeNull();
    // Có quyền duyệt (quản trị) → nút chính "Gán phép".
    expect(within(drawer).getByRole('button', { name: 'Gán phép' })).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Gửi duyệt' })).toBeNull();
    expect(screen.queryByTestId('ta-roster-day-drawer')).toBeNull();
    // Loại nghỉ tải theo nhân viên đã khoá.
    await waitFor(() => expect(taLeaveRequestService.leaveTypeOptions).toHaveBeenCalledWith('e1'));
  });

  it('keyboard_enter_on_empty_cell_assigns_that_day', async () => {
    vi.useRealTimers();
    const user = userEvent.setup();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TODAY);
    wrap();
    await ready();
    cell('e2', '2026-12-04').focus();
    await user.keyboard('{Enter}');
    const drawer = await assignDrawer();
    expect(dateValue(drawer, 'from')).toBe('04/12/2026');
  });

  it('click_cell_with_leave_opens_day_drawer_with_assign_button', async () => {
    wrap();
    await ready();
    fireEvent.click(cell('e1', '2026-12-01'));
    const dayDrawer = await screen.findByTestId('ta-roster-day-drawer');
    expect(within(dayDrawer).getByTestId('ta-roster-request-Leave-l1')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /Gán phép/ })).toBeNull();

    fireEvent.click(within(dayDrawer).getByRole('button', { name: /Gán phép/ }));
    const drawer = await assignDrawer();
    expect(dateValue(drawer, 'from')).toBe('01/12/2026');
    expect(dateValue(drawer, 'to')).toBe('01/12/2026');
    expect(drawer).toHaveTextContent('NV001');
    await waitFor(() => expect(screen.queryByTestId('ta-roster-day-drawer')).toBeNull());
  });

  it('without_create_permission_click_opens_day_drawer_and_no_drag', async () => {
    signIn(['ta.schedule.view', 'ta.leave_request.view']);
    wrap();
    await ready();
    fireEvent.mouseDown(cell('e2', '2026-12-01'), { button: 0 });
    fireEvent.mouseOver(cell('e2', '2026-12-02'));
    expect(cell('e2', '2026-12-02')).not.toHaveAttribute('data-selected');
    fireEvent.mouseUp(cell('e2', '2026-12-02'));

    fireEvent.click(cell('e2', '2026-12-01'));
    const dayDrawer = await screen.findByTestId('ta-roster-day-drawer');
    expect(within(dayDrawer).queryByRole('button', { name: /Gán phép/ })).toBeNull();
    expect(screen.queryByRole('dialog', { name: /Gán phép/ })).toBeNull();
  });

  it('other_modes_keep_click_to_day_drawer', async () => {
    wrap('/ta/schedule');
    await ready();
    fireEvent.mouseDown(cell('e2', '2026-12-01'), { button: 0 });
    fireEvent.mouseOver(cell('e2', '2026-12-02'));
    expect(cell('e2', '2026-12-02')).not.toHaveAttribute('data-selected');
    fireEvent.mouseUp(cell('e2', '2026-12-02'));
    fireEvent.click(cell('e2', '2026-12-01'));
    const dayDrawer = await screen.findByTestId('ta-roster-day-drawer');
    // Nút "Gán phép" chỉ có ở chế độ Nghỉ phép.
    expect(within(dayDrawer).queryByRole('button', { name: /Gán phép/ })).toBeNull();
  });

  it('assign_with_approve_permission_sends_approve_now_toasts_and_refreshes_roster', async () => {
    const success = vi.spyOn(toast, 'success');
    wrap();
    await ready();
    fireEvent.click(cell('e2', '2026-12-02'));
    const drawer = await assignDrawer();
    fireEvent.click(drawer.querySelector('#ta-leave-form-leaveType') as HTMLElement);
    fireEvent.mouseUp(await screen.findByRole('option', { name: /PN — Phép năm/ }));
    const rosterCalls = getRoster.mock.calls.length;
    const requestCalls = getRosterRequests.mock.calls.length;
    fireEvent.click(within(drawer).getByRole('button', { name: 'Gán phép' }));

    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ employeeId: 'e2', leaveTypeId: 'lt1', fromDate: '2026-12-02', toDate: '2026-12-02', unit: 'Day', submit: true, approveNow: true })
      )
    );
    await waitFor(() => expect(success).toHaveBeenCalledWith('Đã gán phép và duyệt đơn nghỉ.'));
    // Làm mới bảng, đơn của trang (và dòng tổng) để ô hiện phép ngay.
    await waitFor(() => expect(getRoster.mock.calls.length).toBeGreaterThan(rosterCalls));
    await waitFor(() => expect(getRosterRequests.mock.calls.length).toBeGreaterThan(requestCalls));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Gán phép/ })).toBeNull());
  });

  it('approve_now_failure_warns_that_request_was_sent_for_approval', async () => {
    const warning = vi.spyOn(toast, 'warning');
    create.mockResolvedValue({
      id: 'new', status: 'Submitted', totalMinutes: 480, totalDays: 1, approverUserId: 'u-manager', approveNowFailedReason: 'Kỳ công tháng 12/2026 đã khoá.',
    });
    wrap();
    await ready();
    fireEvent.click(cell('e2', '2026-12-02'));
    const drawer = await assignDrawer();
    fireEvent.click(drawer.querySelector('#ta-leave-form-leaveType') as HTMLElement);
    fireEvent.mouseUp(await screen.findByRole('option', { name: /PN — Phép năm/ }));
    fireEvent.click(within(drawer).getByRole('button', { name: 'Gán phép' }));
    await waitFor(() => expect(warning).toHaveBeenCalled());
    const text = String(warning.mock.calls[0][0]);
    expect(text).toContain('gửi duyệt');
    expect(text).toContain('Kỳ công tháng 12/2026 đã khoá.');
  });

  it('without_approve_permission_primary_is_send_for_approval_and_no_approve_now', async () => {
    signIn(HR_CREATE);
    wrap();
    await ready();
    fireEvent.click(cell('e2', '2026-12-02'));
    const drawer = await assignDrawer();
    expect(within(drawer).queryByRole('button', { name: 'Gán phép' })).toBeNull();
    expect(within(drawer).queryByRole('button', { name: 'Lưu nháp' })).toBeNull();
    fireEvent.click(drawer.querySelector('#ta-leave-form-leaveType') as HTMLElement);
    fireEvent.mouseUp(await screen.findByRole('option', { name: /PN — Phép năm/ }));
    fireEvent.click(within(drawer).getByRole('button', { name: 'Gửi duyệt' }));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0][0]).toMatchObject({ employeeId: 'e2', submit: true });
    expect(create.mock.calls[0][0]).not.toHaveProperty('approveNow');
  });

  // ---- QA 07/12/2026 (Rule 30: tái hiện trước khi sửa) ----

  it('drag_that_returns_to_the_start_cell_is_a_click', async () => {
    wrap();
    await ready();
    // Ô 01/12 của A có phép: kéo sang 02/12 rồi quay về 01/12 và thả = bấm ô → ngăn chi tiết ngày, không phải "Gán phép".
    fireEvent.mouseDown(cell('e1', '2026-12-01'), { button: 0 });
    fireEvent.mouseOver(cell('e1', '2026-12-02'));
    fireEvent.mouseOver(cell('e1', '2026-12-01'));
    fireEvent.mouseUp(cell('e1', '2026-12-01'));
    fireEvent.click(cell('e1', '2026-12-01'));
    await screen.findByTestId('ta-roster-day-drawer');
    expect(screen.queryByRole('dialog', { name: /Gán phép/ })).toBeNull();
  });

  it('drag_never_starts_on_or_extends_into_days_without_employment', async () => {
    // B vào làm từ 02/12: 30/11 và 01/12 chưa có quá trình công tác.
    const b = row('e2', 'NV002', 'Trần Thị B');
    b.days = WEEK.map((d) => (d < '2026-12-02' ? day(d, { hasEmployment: false, source: 'None' }) : day(d)));
    getRoster.mockResolvedValue(paged([row('e1', 'NV001', 'Nguyễn Văn A'), b]));
    wrap();
    await ready();
    await waitFor(() => expect(cell('e2', '2026-11-30')).toHaveAttribute('data-kind', 'NotEmployed'));

    fireEvent.mouseDown(cell('e2', '2026-11-30'), { button: 0 });
    fireEvent.mouseOver(cell('e2', '2026-12-02'));
    expect(cell('e2', '2026-12-02')).not.toHaveAttribute('data-selected');
    fireEvent.mouseUp(cell('e2', '2026-12-02'));
    expect(screen.queryByRole('dialog', { name: /Gán phép/ })).toBeNull();

    fireEvent.mouseDown(cell('e2', '2026-12-03'), { button: 0 });
    fireEvent.mouseOver(cell('e2', '2026-12-02'));
    fireEvent.mouseOver(cell('e2', '2026-12-01'));
    fireEvent.mouseOver(cell('e2', '2026-11-30'));
    expect(cell('e2', '2026-12-01')).not.toHaveAttribute('data-selected');
    expect(cell('e2', '2026-12-02')).toHaveAttribute('data-selected', 'true');
    fireEvent.mouseUp(cell('e2', '2026-11-30'));
    const drawer = await assignDrawer();
    expect(dateValue(drawer, 'from')).toBe('02/12/2026');
    expect(dateValue(drawer, 'to')).toBe('03/12/2026');
  });

  it('leave_mode_cell_tooltip_and_label_speak_of_leave_not_shift', async () => {
    wrap();
    await ready();
    const empty = cell('e2', '2026-12-02');
    expect(empty.title).toContain('Giá trị: Không có phép');
    expect(empty.title).toContain('Bấm để gán phép');
    expect(empty.title).not.toContain('HC');
    expect(empty.title).not.toContain('Nguồn lịch');
    expect(empty.getAttribute('aria-label')).not.toContain('Hành chính');
    const withLeave = cell('e1', '2026-12-01');
    expect(withLeave.title).toContain('Phép năm');
    expect(withLeave.title).toContain('Bấm để xem chi tiết');
    expect(withLeave.getAttribute('aria-label')).toContain('Phép năm');
    expect(cell('e2', '2026-12-05').title).toContain('Ngày nghỉ theo lịch (không tính phép)');
  });

  it('zero_leave_total_is_dimmed_and_legend_keeps_status_labels', async () => {
    wrap();
    await ready();
    expect(screen.getByTestId('ta-roster-total-main-e2')).toHaveAttribute('data-empty', 'true');
    expect(screen.getByTestId('ta-roster-total-main-e1')).not.toHaveAttribute('data-empty');
    // Hai ký hiệu "Đã duyệt" / "Chờ duyệt" cùng chữ, chỉ khác nét viền: nhãn không được ẩn ở màn thấp.
    for (const key of ['approved', 'pending']) {
      const mark = document.querySelector(`[data-legend-mark="${key}"]`) as HTMLElement;
      const label = within(mark).getByText(key === 'approved' ? 'Đã duyệt' : 'Chờ duyệt');
      expect(label.className).not.toContain('short:hidden');
    }
  });
});
