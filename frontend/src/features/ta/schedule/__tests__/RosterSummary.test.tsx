import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuthStore } from '@/stores/authStore';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { employeeService } from '@/services/employeeService';
import { orgUnitService } from '@/services/orgUnitService';
import { taScheduleService } from '../services/taScheduleService';
import { taSetupService } from '../../setup';
import type { TaRosterDay, TaRosterRequest, TaRosterRow, TaRosterSummary, TaRosterSummaryDay } from '../types';
import { isoDayOfWeek } from '../../shared';
import { rosterDates } from '../utils/roster';
import { ROSTER_SUMMARY_COLLAPSED_KEY } from '../utils/rosterOverlay';
import { TaSchedulePage } from '../pages/TaSchedulePage';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

/** "Hôm nay" cố định: Thứ 7, 05/12/2026 → tuần hiện tại là 30/11 – 06/12/2026. */
const TODAY = new Date(2026, 11, 5, 10, 0, 0);
const WEEK = rosterDates('2026-11-30', '2026-12-06');

const day = (workDate: string): TaRosterDay => {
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
  };
};

/** Trang đang xem: 25 nhân viên (tập lọc có 30). */
const pageRows = (): TaRosterRow[] =>
  Array.from({ length: 25 }, (_, i) => ({
    employeeId: `e${i + 1}`,
    employeeCode: `NV${String(i + 1).padStart(3, '0')}`,
    employeeName: `Nhân viên ${i + 1}`,
    legalEntityId: 'le1',
    legalEntityName: 'SHD Việt Nam',
    orgUnitName: 'Phòng Kế toán',
    days: WEEK.map(day),
  }));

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

const summaryDay = (date: string): TaRosterSummaryDay => {
  const weekend = isoDayOfWeek(date) >= 6;
  return {
    workDate: `${date}T00:00:00`,
    scheduledCount: weekend ? 0 : 30,
    workingCount: weekend ? 0 : 27,
    onLeaveSureCount: weekend ? 0 : 3,
    missionCount: weekend ? 0 : 1,
    maybeAbsentCount: weekend ? 0 : 2,
    otApprovedMinutes: weekend ? 0 : 360,
    otPendingMinutes: weekend ? 0 : 120,
    plannedMinutes: weekend ? 0 : 27 * 480,
    plannedMinutesAtRisk: weekend ? 0 : 960,
  };
};

const summary = (over: Partial<TaRosterSummary> = {}): TaRosterSummary => ({
  employeeCount: 30,
  tooLarge: false,
  maxEmployees: 500,
  days: WEEK.map(summaryDay),
  shiftCounts: WEEK.filter((d) => isoDayOfWeek(d) < 6).map((d) => ({ workDate: `${d}T00:00:00`, shiftCode: 'HC', count: 30 })),
  ...over,
});

const paged = <T,>(items: T[], over: Partial<{ page: number; pageSize: number; totalItems: number; totalPages: number }> = {}) => ({
  items,
  page: 1,
  pageSize: 25,
  totalItems: 30,
  totalPages: 2,
  ...over,
});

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

const lastQuery = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls[spy.mock.calls.length - 1][0] as Record<string, unknown>;
const summaryRow = () => screen.getByTestId('ta-roster-summary');
const summaryCell = (date: string) => screen.getByTestId(`ta-roster-summary-${date}`);
const toggle = () => within(summaryRow()).getByRole('button', { name: /dòng tổng/ });

describe('Bảng phân ca — dòng tổng và cột tổng theo chế độ', () => {
  let getRoster: MockInstance<typeof taScheduleService.getRoster>;
  let getRosterSummary: MockInstance<typeof taScheduleService.getRosterSummary>;

  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TODAY);
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: true, permissions: [], roles: [] } as any });
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as any);
    vi.spyOn(employeeService, 'getLookup').mockResolvedValue([] as any);
    vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([] as any);
    vi.spyOn(taSetupService, 'list').mockResolvedValue([] as any);
    getRoster = vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue(paged(pageRows()));
    vi.spyOn(taScheduleService, 'getRosterRequests').mockResolvedValue([
      req({ requestId: 'l1', unit: 'Day', minutes: 480 }),
      req({ requestId: 'o1', requestType: 'Ot', workDate: '2026-12-02T00:00:00', minutes: 180 }),
      req({ requestId: 'o2', requestType: 'Ot', workDate: '2026-12-03T00:00:00', status: 'Submitted', minutes: 60 }),
    ]);
    getRosterSummary = vi.spyOn(taScheduleService, 'getRosterSummary').mockResolvedValue(summary());
  });

  afterEach(() => {
    vi.useRealTimers();
    window.localStorage.clear();
  });

  it('summary_row_is_sticky_under_header_and_uses_whole_set_counts', async () => {
    wrap();
    await screen.findByTestId('ta-roster-table');
    await waitFor(() => expect(summaryCell('2026-12-01')).toHaveTextContent('27'));

    // Hàng thứ hai của <thead>, dính dưới hàng ngày.
    const row = summaryRow();
    expect(row.closest('thead')).not.toBeNull();
    expect(row.closest('thead')!.querySelectorAll('tr')[1]).toBe(row);
    expect(summaryCell('2026-12-01').className).toContain('sticky');
    expect(summaryCell('2026-12-01').style.top).not.toBe('');

    // Đếm cả tập lọc (30) trong khi trang chỉ có 25 dòng.
    expect(screen.getAllByTestId(/^ta-roster-row-/)).toHaveLength(25);
    // QA #2: số nhân viên của tập lọc đã có ở thanh phân trang — nhãn chỉ còn "Tổng", con số nằm trong tooltip.
    const label = within(row).getByRole('rowheader');
    expect(label).toHaveTextContent(/^Tổng$/);
    expect(row).not.toHaveTextContent('NV');
    expect(label.getAttribute('title')).toContain('30 nhân viên');
    expect(summaryCell('2026-12-01').getAttribute('title')).toBe('Có ca 30 · Đi làm 27 (công tác 1 · có thể vắng 2) · Nghỉ 3');
  });

  it('narrow_views_keep_one_exception_sub_line_for_overview_and_leave', async () => {
    // QA #5: tháng — "Đi làm" + một ngoại lệ quan trọng nhất (nghỉ chắc chắn 3 → "−3"), đủ nhóm ở tooltip.
    const first = wrap('/ta/schedule?view=month');
    await screen.findByTestId('ta-roster-table');
    await waitFor(() => expect(summaryCell('2026-12-01')).toHaveTextContent('27'));
    const sub = within(summaryCell('2026-12-01')).getByTestId('ta-roster-summary-2026-12-01-sub');
    expect(sub).toHaveTextContent(/^−3$/);
    // Ngoại lệ đang xảy ra: không ẩn ở màn thấp / hẹp.
    expect(sub.className).not.toMatch(/short:hidden|max-sm:hidden/);
    // M1: ngoại lệ → tông cảnh báo.
    expect(sub.className).toMatch(/text-amber-700/);
    expect(summaryCell('2026-12-01').getAttribute('title')).toBe('Có ca 30 · Đi làm 27 (công tác 1 · có thể vắng 2) · Nghỉ 3');
    // Ngày không có ngoại lệ: không có dòng phụ.
    expect(within(summaryCell('2026-12-05')).queryByTestId('ta-roster-summary-2026-12-05-sub')).toBeNull();
    first.unmount();

    // §9: Nghỉ phép — nhãn chính là số nghỉ chắc chắn, dòng phụ là số chờ duyệt (cảnh báo); không còn Có ca / Đi làm.
    wrap('/ta/schedule?view=2weeks&mode=leave');
    await screen.findByTestId('ta-roster-table');
    await waitFor(() => expect(within(summaryCell('2026-12-01')).getByTestId('ta-roster-summary-2026-12-01-sub')).toHaveTextContent(/^chờ 2$/));
    expect(summaryCell('2026-12-01').firstElementChild).toHaveTextContent(/^3$/);
    expect(within(summaryCell('2026-12-01')).getByTestId('ta-roster-summary-2026-12-01-sub').className).toMatch(/text-amber-700/);
    expect(summaryCell('2026-12-01').getAttribute('title')).toBe('Nghỉ 3 · Chờ duyệt (có thể vắng) 2');
  });

  it('leave_mode_week_summary_and_total_column_are_leave_only', async () => {
    vi.mocked(taScheduleService.getRosterRequests).mockResolvedValue([
      req({ requestId: 'l1', unit: 'Day', minutes: 480 }),
      req({ requestId: 'l2', workDate: '2026-12-02T00:00:00', unit: 'HalfDay', halfDaySession: 'AM', status: 'Submitted', minutes: 240 }),
      req({ requestId: 'm1', requestType: 'Mission', workDate: '2026-12-03T00:00:00', minutes: 480 }),
    ]);
    wrap('/ta/schedule?mode=leave');
    await screen.findByTestId('ta-roster-table');
    await waitFor(() => expect(summaryCell('2026-12-01').firstElementChild).toHaveTextContent(/^3$/));
    const sub = within(summaryCell('2026-12-01')).getByTestId('ta-roster-summary-2026-12-01-sub');
    expect(sub).toHaveTextContent(/^chờ 2$/);
    expect(summaryCell('2026-12-01')).not.toHaveTextContent(/CT|27/);
    // Ngày không ai nghỉ: "0" làm mờ, không dòng phụ.
    expect(summaryCell('2026-12-05')).toHaveTextContent(/^0$/);
    // Cột tổng: ngày phép đã duyệt + chờ duyệt; bỏ ngày công tác.
    const total = screen.getByTestId('ta-roster-total-e1');
    await waitFor(() => expect(total).toHaveAttribute('aria-label', '1 ngày phép · chờ duyệt 0,5 ngày'));
    expect(screen.getByTestId('ta-roster-total-main-e1')).toHaveTextContent(/^1 phép$/);
    expect(screen.getByTestId('ta-roster-total-sub-e1')).toHaveTextContent(/^chờ 0,5$/);
    expect(total).not.toHaveTextContent('CT');
  });

  it('week_view_shows_full_groups_and_compact_exception_on_short_screens', async () => {
    wrap();
    await screen.findByTestId('ta-roster-table');
    await waitFor(() => expect(summaryCell('2026-12-01')).toHaveTextContent('27'));
    const full = within(summaryCell('2026-12-01')).getByTestId('ta-roster-summary-2026-12-01-sub');
    expect(full).toHaveTextContent('Nghỉ 3 · có thể vắng 2 · CT 1');
    expect(full.className).toMatch(/short:hidden/);
    // Màn thấp / hẹp: dòng dài ẩn, thay bằng ngoại lệ gọn (vẫn một dòng phụ).
    const compact = within(summaryCell('2026-12-01')).getByTestId('ta-roster-summary-2026-12-01-sub-narrow');
    expect(compact).toHaveTextContent(/^−3$/);
    expect(compact.className).toMatch(/\bhidden\b/);
    expect(compact.className).toMatch(/short:block/);
    expect(compact.className).toMatch(/text-amber-700/);
    expect(full.className).not.toMatch(/text-amber-700/);
  });

  it('paging_does_not_refetch_summary', async () => {
    wrap();
    await screen.findByTestId('ta-roster-table');
    await waitFor(() => expect(getRosterSummary).toHaveBeenCalledTimes(1));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Trang sau' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    await waitFor(() => expect(lastQuery(getRoster)).toMatchObject({ pageNumber: 2 }));
    await screen.findByTestId('ta-roster-table');
    expect(getRosterSummary).toHaveBeenCalledTimes(1);
  });

  it('filter_change_refetches_summary_with_same_params_as_roster', async () => {
    wrap('/ta/schedule?le=le1&sort=code&dir=desc');
    await screen.findByTestId('ta-roster-table');

    fireEvent.change(screen.getByRole('textbox', { name: 'Tìm theo mã hoặc tên nhân viên' }), { target: { value: 'NV002' } });
    await waitFor(() => expect(lastQuery(getRosterSummary)).toMatchObject({ searchTerm: 'NV002' }));

    const { sortBy: _s, sortOrder: _o, pageNumber: _p, pageSize: _z, ...rosterFilter } = lastQuery(getRoster);
    expect(lastQuery(getRosterSummary)).toEqual(rosterFilter);
    expect(lastQuery(getRosterSummary)).toMatchObject({ legalEntityId: 'le1', fromDate: '2026-11-30', toDate: '2026-12-06' });
    expect(lastQuery(getRosterSummary)).not.toHaveProperty('pageNumber');
    expect(lastQuery(getRosterSummary)).not.toHaveProperty('sortBy');
  });

  it('too_large_shows_narrow_filter_message', async () => {
    getRosterSummary.mockResolvedValue(summary({ tooLarge: true, employeeCount: 650, days: [], shiftCounts: [] }));
    wrap();
    await screen.findByTestId('ta-roster-table');

    await waitFor(() => expect(summaryRow()).toHaveTextContent('Lọc hẹp hơn để xem tổng'));
    expect(screen.queryAllByTestId(/^ta-roster-summary-\d/)).toHaveLength(0);
    expect(screen.getAllByText('Lọc hẹp hơn để xem tổng')).toHaveLength(1);
    // Tooltip của nhãn "Tổng" nói đúng trạng thái quá lớn, không nói "đã tính trên toàn bộ".
    const label = within(summaryRow()).getByRole('rowheader');
    expect(label.getAttribute('title')).toContain('quá');
    expect(label.getAttribute('title')).not.toContain('tính trên toàn bộ');
  });

  it('collapse_toggle_is_remembered', async () => {
    const first = wrap();
    await screen.findByTestId('ta-roster-table');
    await waitFor(() => expect(summaryCell('2026-12-01')).toHaveTextContent('27'));
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('ta-roster-summary-2026-12-01')).toBeNull();
    expect(window.localStorage.getItem(ROSTER_SUMMARY_COLLAPSED_KEY)).toBe('1');
    first.unmount();

    wrap();
    await screen.findByTestId('ta-roster-table');
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('ta-roster-summary-2026-12-01')).toBeNull();

    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    expect(window.localStorage.getItem(ROSTER_SUMMARY_COLLAPSED_KEY)).toBe('0');
    await waitFor(() => expect(summaryCell('2026-12-01')).toHaveTextContent('27'));
  });

  it('summary_error_shows_retry_and_forbidden_shows_403_without_hiding_the_grid', async () => {
    getRosterSummary.mockRejectedValueOnce(Object.assign(new Error('Boom'), { status: 500 }));
    const first = wrap();
    await screen.findByTestId('ta-roster-table');
    await waitFor(() => expect(summaryRow()).toHaveTextContent('Không tải được dòng tổng'));
    expect(screen.getAllByTestId(/^ta-roster-row-/)).toHaveLength(25);

    fireEvent.click(within(summaryRow()).getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(summaryCell('2026-12-01')).toHaveTextContent('27'));
    expect(getRosterSummary).toHaveBeenCalledTimes(2);
    first.unmount();

    getRosterSummary.mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403, traceId: 'trace-sum' }));
    wrap();
    await screen.findByTestId('ta-roster-table');
    await waitFor(() => expect(summaryRow()).toHaveTextContent('Không có quyền xem dòng tổng'));
    expect(within(summaryRow()).queryByRole('button', { name: 'Thử lại' })).toBeNull();
    expect(screen.getAllByTestId(/^ta-roster-row-/)).toHaveLength(25);
  });

  it('summary_loading_shows_skeleton_cells', async () => {
    getRosterSummary.mockReturnValue(new Promise(() => {}));
    wrap();
    await screen.findByTestId('ta-roster-table');
    expect(within(summaryRow()).getAllByTestId('ta-roster-summary-skeleton')).toHaveLength(WEEK.length);
    expect(summaryRow()).toHaveAttribute('aria-busy', 'true');
  });

  it('total_column_follows_mode', async () => {
    wrap();
    await screen.findByTestId('ta-roster-table');
    const total = () => screen.getByTestId('ta-roster-total-e1');
    // Tổng hợp: 5 ngày có ca, nghỉ phép cả ngày 01/12 → 4 ngày làm · 1 ngày phép.
    await waitFor(() => expect(total()).toHaveAttribute('aria-label', '4 ngày làm · 1 ngày phép'));
    // Ô hiện nhãn gọn (một nhãn chính + một dòng phụ), toàn văn ở nhãn đọc được.
    expect(screen.getByTestId('ta-roster-total-main-e1')).toHaveTextContent(/^4 làm$/);
    expect(screen.getByTestId('ta-roster-total-sub-e1')).toHaveTextContent(/^1 phép$/);
    // Tooltip không lặp dòng giải thích.
    const tip = total().getAttribute('title') ?? '';
    expect(tip.split('Số ngày làm · số ngày nghỉ phép đã duyệt').length).toBe(2);
    expect(screen.getByTestId('ta-roster-total-head').getAttribute('title')).toContain('ngày nghỉ phép');

    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Chế độ bảng phân ca' })).getByRole('radio', { name: 'Tăng ca' }));
    await waitFor(() => expect(total()).toHaveAttribute('aria-label', '3h OT · chờ 1h'));
    expect(screen.getByTestId('ta-roster-total-main-e1')).toHaveTextContent(/^3h OT$/);
    expect(screen.getByTestId('ta-roster-total-sub-e1')).toHaveTextContent(/^chờ 1h$/);
    expect(screen.getByTestId('ta-roster-total-head').getAttribute('title')).toContain('Giờ OT');

    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Chế độ bảng phân ca' })).getByRole('radio', { name: 'Phân ca' }));
    await waitFor(() => expect(total()).toHaveAttribute('aria-label', '5 ngày · 5 công'));
  });
});
