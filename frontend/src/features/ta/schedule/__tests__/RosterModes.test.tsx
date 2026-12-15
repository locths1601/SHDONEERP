import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuthStore } from '@/stores/authStore';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { employeeService } from '@/services/employeeService';
import { orgUnitService } from '@/services/orgUnitService';
import { taScheduleService } from '../services/taScheduleService';
import { taSetupService } from '../../setup';
import type { TaRosterDay, TaRosterRequest, TaRosterRow } from '../types';
import { isoDayOfWeek } from '../../shared';
import { rosterDates } from '../utils/roster';
import { ROSTER_MODE_STORAGE_KEY } from '../utils/rosterOverlay';
import { OT_COMPENSATION_LABELS } from '../../requests';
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

const row = (employeeId: string, code: string, name: string, dayOver: Record<string, Partial<TaRosterDay>> = {}): TaRosterRow => ({
  employeeId,
  employeeCode: code,
  employeeName: name,
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  orgUnitId: 'ou1',
  orgUnitName: 'Phòng Kế toán',
  days: WEEK.map((d) => day(d, dayOver[d])),
});

const rows = (): TaRosterRow[] => [
  row('e1', 'NV001', 'Nguyễn Văn A', { '2026-12-03': { dayType: 'Holiday', holidayName: 'Nghỉ lễ công ty' } }),
  row('e2', 'NV002', 'Trần Thị B'),
];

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
 * 01/12 (A): phép chiều đã duyệt + công tác + OT 2h chờ duyệt (nghỉ bù) + trễ → 3 dấu hiệu + "+1".
 * 02/12 (A): phép theo giờ 2h chờ duyệt. 04/12 (A): OT 18:00–20:00 đã duyệt (trả lương).
 */
const requests = (): TaRosterRequest[] => [
  req({ requestId: 'l1', unit: 'HalfDay', halfDaySession: 'PM', minutes: 240, leaveTypeName: 'Phép năm', startAt: '2026-12-01T13:00:00', endAt: '2026-12-01T17:00:00' }),
  req({ requestId: 'm1', requestType: 'Mission', minutes: 480, missionKind: 'Domestic' }),
  req({ requestId: 'o1', requestType: 'Ot', status: 'Submitted', minutes: 120, mode: 'ByHour', compensation: 'CompOff' }),
  req({ requestId: 'le1', requestType: 'LateEarly', lateInMinutes: 15, minutes: 15 }),
  req({ requestId: 'l2', workDate: '2026-12-02T00:00:00', status: 'Submitted', unit: 'Hour', minutes: 120, startAt: '2026-12-02T08:00:00', endAt: '2026-12-02T10:00:00' }),
  req({ requestId: 'o2', requestType: 'Ot', workDate: '2026-12-04T00:00:00', minutes: 120, mode: 'TimeRange', compensation: 'Pay', startAt: '2026-12-04T18:00:00', endAt: '2026-12-04T20:00:00' }),
];

const paged = <T,>(items: T[]) => ({ items, page: 1, pageSize: 25, totalItems: items.length, totalPages: 1 });

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="location-search">{location.search}</span>;
}

const wrap = (url: string) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[url]}>
          <TaSchedulePage />
          <LocationProbe />
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

const modeGroup = () => screen.getByRole('radiogroup', { name: 'Chế độ bảng phân ca' });
const cell = (emp: string, date: string) => screen.getByTestId(`ta-roster-cell-${emp}-${date}`);
const markersIn = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLElement>('[data-roster-marker]'));

describe('Bảng phân ca — chế độ xem và dấu hiệu đơn', () => {
  let getRosterRequests: MockInstance<typeof taScheduleService.getRosterRequests>;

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
    vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue(paged(rows()));
    getRosterRequests = vi.spyOn(taScheduleService, 'getRosterRequests').mockResolvedValue(requests());
    vi.spyOn(taScheduleService, 'getRosterSummary').mockResolvedValue({ employeeCount: 2, tooLarge: false, maxEmployees: 500, days: [], shiftCounts: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
    window.localStorage.clear();
  });

  it('default_mode_is_overview_and_cells_show_markers', async () => {
    wrap('/ta/schedule');
    await screen.findByTestId('ta-roster-table');
    expect(within(modeGroup()).getByRole('radio', { name: 'Tổng hợp' })).toHaveAttribute('aria-checked', 'true');

    const c = cell('e1', '2026-12-01');
    await waitFor(() => expect(markersIn(c)).toHaveLength(3));
    // Ca vẫn hiện, kèm dấu hiệu Phép · Công tác · OT và "+1" cho trễ / sớm.
    expect(c).toHaveTextContent('HC');
    expect(markersIn(c).map((m) => m.textContent)).toEqual(['Phép PM', 'CT', 'OT 2h']);
    expect(c).toHaveTextContent('+1');
    // QA #6: giờ ca không bị dấu hiệu thay mất — giờ gọn nằm cùng dòng với chip ca, dấu hiệu ở dòng dưới (ô vẫn 2 dòng).
    const range = within(c).getByTestId('ta-roster-cell-range');
    expect(range).toHaveTextContent(/^08–17:30$/);
    expect(range.parentElement).toHaveTextContent('HC');
    expect(range.parentElement!.querySelector('[data-roster-marker]')).toBeNull();
    expect(markersIn(c)[0].parentElement).not.toBe(range.parentElement);
    // Tên loại phép chỉ trong tooltip; nhãn đọc được của ô có đủ các đơn.
    expect(c).not.toHaveTextContent('Phép năm');
    expect(markersIn(c)[0].getAttribute('title')).toContain('Phép năm');
    expect(c.getAttribute('aria-label')).toContain('Phép năm');
    expect(c.getAttribute('aria-label')).toContain('Vào trễ 15 phút');
    // Ô không có đơn: như hôm nay.
    expect(markersIn(cell('e2', '2026-12-01'))).toHaveLength(0);
    expect(cell('e2', '2026-12-01')).toHaveTextContent('08:00 – 17:30');
  });

  it('mode_from_url_wins_over_storage', async () => {
    window.localStorage.setItem(ROSTER_MODE_STORAGE_KEY, 'ot');
    wrap('/ta/schedule?mode=hours');
    await screen.findByTestId('ta-roster-table');
    expect(within(modeGroup()).getByRole('radio', { name: 'Giờ làm' })).toHaveAttribute('aria-checked', 'true');
  });

  it('mode_from_storage_when_url_has_none', async () => {
    window.localStorage.setItem(ROSTER_MODE_STORAGE_KEY, 'leave');
    wrap('/ta/schedule');
    await screen.findByTestId('ta-roster-table');
    expect(within(modeGroup()).getByRole('radio', { name: 'Nghỉ phép' })).toHaveAttribute('aria-checked', 'true');
  });

  it('choosing_a_mode_writes_url_and_storage', async () => {
    wrap('/ta/schedule?view=week');
    await screen.findByTestId('ta-roster-table');

    fireEvent.click(within(modeGroup()).getByRole('radio', { name: 'Tăng ca' }));
    await waitFor(() => expect(screen.getByTestId('location-search')).toHaveTextContent('mode=ot'));
    expect(window.localStorage.getItem(ROSTER_MODE_STORAGE_KEY)).toBe('ot');
    expect(within(modeGroup()).getByRole('radio', { name: 'Tăng ca' })).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(within(modeGroup()).getByRole('radio', { name: 'Tổng hợp' }));
    await waitFor(() => expect(screen.getByTestId('location-search').textContent).not.toContain('mode='));
    expect(window.localStorage.getItem(ROSTER_MODE_STORAGE_KEY)).toBe('overview');
    expect(within(modeGroup()).getByRole('radio', { name: 'Tổng hợp' })).toHaveAttribute('aria-checked', 'true');
  });

  it('mode_falls_back_to_overview_on_bad_storage', async () => {
    window.localStorage.setItem(ROSTER_MODE_STORAGE_KEY, 'không-có');
    const first = wrap('/ta/schedule?mode=rác');
    await screen.findByTestId('ta-roster-table');
    expect(within(modeGroup()).getByRole('radio', { name: 'Tổng hợp' })).toHaveAttribute('aria-checked', 'true');
    first.unmount();

    // Trình duyệt chặn localStorage: vẫn mở được, chế độ mặc định.
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    wrap('/ta/schedule');
    await screen.findByTestId('ta-roster-table');
    expect(within(modeGroup()).getByRole('radio', { name: 'Tổng hợp' })).toHaveAttribute('aria-checked', 'true');
  });

  it('pending_marker_is_dashed_approved_is_solid', async () => {
    wrap('/ta/schedule');
    await screen.findByTestId('ta-roster-table');
    const c = cell('e1', '2026-12-01');
    await waitFor(() => expect(markersIn(c)).toHaveLength(3));
    const [leave, , ot] = markersIn(c);
    expect(leave).toHaveAttribute('data-pending', 'false');
    expect(leave.className).toMatch(/border-solid/);
    expect(leave.className).not.toMatch(/border-dashed/);
    expect(ot).toHaveAttribute('data-pending', 'true');
    expect(ot.className).toMatch(/border-dashed/);
  });

  it('month_cells_use_one_dot_per_kind', async () => {
    const dates = rosterDates('2026-12-01', '2026-12-31');
    vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue(
      paged([{ ...rows()[0], days: dates.map((d) => day(d)) }])
    );
    wrap('/ta/schedule?view=month');
    await screen.findByTestId('ta-roster-table');
    const c = cell('e1', '2026-12-01');
    await waitFor(() => expect(markersIn(c)).toHaveLength(3));
    // Ô tháng: chấm màu không chữ, chữ nằm ở tooltip / nhãn đọc được.
    expect(markersIn(c).every((m) => m.textContent === '')).toBe(true);
    expect(markersIn(c).every((m) => Boolean(m.getAttribute('title')))).toBe(true);
    expect(markersIn(c)[2]).toHaveAttribute('data-pending', 'true');
  });

  it('shifts_mode_renders_today_cells', async () => {
    wrap('/ta/schedule?mode=shifts');
    await screen.findByTestId('ta-roster-table');
    const c = cell('e1', '2026-12-01');
    expect(c).toHaveTextContent('HC');
    expect(c).toHaveTextContent('08:00 – 17:30');
    expect(c).toHaveTextContent('1 công');
    expect(markersIn(c)).toHaveLength(0);
    expect(c).not.toHaveTextContent('Phép');
    // Ô của "Bảng phân ca" không vẽ đơn, nhưng đơn vẫn được tải (ngăn chi tiết ngày liệt kê đơn và cho duyệt).
    await waitFor(() => expect(getRosterRequests).toHaveBeenCalled());
    expect(markersIn(c)).toHaveLength(0);
    // Bấm ô vẫn mở chi tiết ngày + "Đổi ca ngày này" như hôm nay; đóng ngăn thì nút đổi ca hàng loạt ở header vẫn còn.
    fireEvent.click(c);
    expect(await screen.findByTestId('ta-day-detail')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Đổi ca ngày này/ })).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('ta-roster-day-drawer')).toBeNull());
    expect(screen.getByRole('button', { name: 'Đổi ca hàng loạt' })).toBeInTheDocument();
  });

  it('header_buttons_stay_in_every_mode', async () => {
    wrap('/ta/schedule?mode=hours');
    await screen.findByTestId('ta-roster-table');
    expect(screen.getByRole('button', { name: 'Đổi ca hàng loạt' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nhập đổi ca từ Excel' })).toBeInTheDocument();
  });

  it('leave_mode_shows_only_leave', async () => {
    // §9: tab "Nghỉ phép" — không ca, không giờ ca, không công tác / OT / trễ sớm; chỉ đơn nghỉ.
    wrap('/ta/schedule?mode=leave');
    await screen.findByTestId('ta-roster-table');
    expect(within(modeGroup()).getByRole('radio', { name: 'Nghỉ phép' })).toHaveAttribute('aria-checked', 'true');
    const c = cell('e1', '2026-12-01');
    await waitFor(() => expect(markersIn(c)).toHaveLength(1));
    expect(markersIn(c)[0].dataset.kind).toBe('Leave');
    // Loại phép (người xem được xem) + buổi; đã duyệt nét liền.
    expect(markersIn(c)[0]).toHaveTextContent('Phép năm');
    expect(c).toHaveTextContent('Buổi chiều');
    expect(markersIn(c)[0]).toHaveAttribute('data-pending', 'false');
    expect(c).not.toHaveTextContent('HC');
    expect(within(c).queryByTestId('ta-roster-cell-range')).toBeNull();
    expect(c).not.toHaveTextContent('08');
    expect(c).not.toHaveTextContent('CT');
    expect(c).not.toHaveTextContent('OT');
    expect(c).not.toHaveTextContent('Trễ');
    expect(c).not.toHaveTextContent('+1');
    // Phép theo giờ chờ duyệt: nét đứt, số giờ + khung giờ; loại bị che → "Nghỉ phép".
    const pending = cell('e1', '2026-12-02');
    expect(markersIn(pending)[0]).toHaveAttribute('data-pending', 'true');
    expect(markersIn(pending)[0]).toHaveTextContent('Nghỉ phép');
    expect(pending).toHaveTextContent('2h · 08:00–10:00');
    // Ô không có phép để trống (kể cả ô chỉ có OT); ngày lễ / cuối tuần giữ nền, không chữ.
    expect(cell('e1', '2026-12-04').textContent).toBe('');
    expect(cell('e2', '2026-12-01').textContent).toBe('');
    expect(cell('e1', '2026-12-03').textContent).toBe('');
    expect(cell('e1', '2026-12-03')).toHaveAttribute('data-kind', 'Holiday');
    expect(cell('e1', '2026-12-06').textContent).toBe('');
  });

  it('leave_mode_narrow_cells_show_compact_leave_only', async () => {
    const dates = rosterDates('2026-12-01', '2026-12-31');
    vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue(paged([{ ...rows()[0], days: dates.map((d) => day(d)) }]));
    wrap('/ta/schedule?mode=leave&view=month');
    await screen.findByTestId('ta-roster-table');
    const c = cell('e1', '2026-12-01');
    await waitFor(() => expect(markersIn(c)).toHaveLength(1));
    expect(markersIn(c)[0]).toHaveTextContent(/^PM$/);
    expect(c).not.toHaveTextContent('HC');
    expect(cell('e1', '2026-12-04').textContent).toBe('');
  });

  /** 04/12 có ba đơn OT: 18–20 trả lương (đã duyệt, sẵn có) + 1h nghỉ bù (chờ duyệt) + 06:00–07:30 trả lương (đã duyệt). */
  const threeOts = () => [
    ...requests(),
    req({ requestId: 'o3', requestType: 'Ot', workDate: '2026-12-04T00:00:00', status: 'Submitted', minutes: 60, mode: 'ByHour', compensation: 'CompOff' }),
    req({ requestId: 'o4', requestType: 'Ot', workDate: '2026-12-04T00:00:00', minutes: 90, mode: 'TimeRange', compensation: 'Pay', startAt: '2026-12-04T06:00:00', endAt: '2026-12-04T07:30:00' }),
  ];

  it('ot_mode_shows_each_request_compensation_by_tint_status_by_border', async () => {
    getRosterRequests.mockResolvedValue(threeOts());
    wrap('/ta/schedule?mode=ot');
    await screen.findByTestId('ta-roster-table');
    const pending = cell('e1', '2026-12-01');
    await waitFor(() => expect(markersIn(pending)).toHaveLength(1));
    // Chip chỉ có số giờ; nghỉ bù = tông riêng; chờ duyệt = nét đứt.
    expect(markersIn(pending)[0]).toHaveTextContent(/^2h$/);
    expect(markersIn(pending)[0]).toHaveAttribute('data-variant', 'compOff');
    expect(markersIn(pending)[0].className).toMatch(/purple/);
    expect(markersIn(pending)[0].className).not.toMatch(/orange/);
    expect(markersIn(pending)[0]).toHaveAttribute('data-pending', 'true');
    expect(markersIn(pending)[0].className).toMatch(/border-dashed/);
    // QA #1: không còn badge trạng thái lặp lại nét viền; toàn văn ở tooltip / nhãn đọc được.
    expect(pending).not.toHaveTextContent('Chờ duyệt');
    expect(pending).not.toHaveTextContent('Bù');
    expect(markersIn(pending)[0].getAttribute('title')).toContain('Chờ duyệt');
    expect(markersIn(pending)[0].getAttribute('title')).toContain(OT_COMPENSATION_LABELS.CompOff);
    expect(pending.getAttribute('aria-label')).toContain('Chờ duyệt');
    expect(pending).not.toHaveTextContent('Phép');
    // Ca + giờ ca gọn trên dòng 1, dấu hiệu OT dòng 2.
    expect(within(pending).getByTestId('ta-roster-cell-range')).toHaveTextContent('08–17:30');

    // Mỗi đơn một dấu hiệu — ô tuần vẽ được hai, đơn thứ ba thành "+1" (tooltip liệt kê đủ); trả lương giữ tông OT.
    const many = cell('e1', '2026-12-04');
    expect(markersIn(many).map((m) => m.textContent)).toEqual(['18–20', '1h']);
    expect(markersIn(many).map((m) => m.dataset.variant)).toEqual(['default', 'compOff']);
    expect(markersIn(many)[0].className).toMatch(/orange/);
    expect(markersIn(many).map((m) => m.dataset.pending)).toEqual(['false', 'true']);
    const more = within(many).getByTestId('ta-roster-ot-more');
    expect(more).toHaveTextContent('+1');
    expect(more.getAttribute('title')).toContain('06:00–07:30');
    expect(more.getAttribute('title')).toContain('18:00–20:00');
    expect(many).not.toHaveTextContent('Đã duyệt');
    // Nhiều đơn vẫn giữ chip ca + giờ ca.
    expect(many).toHaveTextContent('HC');
    expect(within(many).getByTestId('ta-roster-cell-range')).toHaveTextContent('08–17:30');
    // I2: cùng nhãn hình thức bù với ngăn chi tiết đơn (hằng chung của phân hệ đơn từ).
    expect(many.getAttribute('aria-label')).toContain(OT_COMPENSATION_LABELS.Pay);
    expect(many.getAttribute('aria-label')).toContain(OT_COMPENSATION_LABELS.CompOff);
  });

  it('ot_mode_narrow_cells_show_hours_per_request', async () => {
    const dates = rosterDates('2026-12-01', '2026-12-31');
    vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue(paged([{ ...rows()[0], days: dates.map((d) => day(d)) }]));
    getRosterRequests.mockResolvedValue(threeOts());
    const first = wrap('/ta/schedule?mode=ot&view=month');
    await screen.findByTestId('ta-roster-table');
    const many = cell('e1', '2026-12-04');
    await waitFor(() => expect(markersIn(many)).toHaveLength(1));
    // Ô tháng (44px): một "2h" + "+2" — không còn mã bù bị cắt; hình thức bù theo màu, toàn văn ở tooltip.
    expect(markersIn(many)[0]).toHaveTextContent(/^2h$/);
    expect(within(many).getByTestId('ta-roster-ot-more')).toHaveTextContent('+2');
    expect(markersIn(cell('e1', '2026-12-01'))[0]).toHaveTextContent(/^2h$/);
    expect(markersIn(cell('e1', '2026-12-01'))[0]).toHaveAttribute('data-variant', 'compOff');
    first.unmount();

    // Ô 2 tuần (76px): hai số giờ + "+1".
    wrap('/ta/schedule?mode=ot&view=2weeks&from=2026-11-30');
    await screen.findByTestId('ta-roster-table');
    const twoWeeks = cell('e1', '2026-12-04');
    await waitFor(() => expect(markersIn(twoWeeks)).toHaveLength(2));
    expect(markersIn(twoWeeks).map((m) => m.textContent)).toEqual(['2h', '1h']);
    expect(within(twoWeeks).getByTestId('ta-roster-ot-more')).toHaveTextContent('+1');
  });

  it('hours_mode_shows_planned_and_at_risk', async () => {
    wrap('/ta/schedule?mode=hours');
    await screen.findByTestId('ta-roster-table');
    // 02/12: 8h chuẩn, phép 2h chờ duyệt → "8h" + "có thể −2h".
    await waitFor(() => expect(cell('e1', '2026-12-02')).toHaveTextContent('có thể −2h'));
    expect(cell('e1', '2026-12-02')).toHaveTextContent('8h');
    // 01/12: phép chiều đã duyệt 4h → còn 4h; công tác / OT không cộng trừ.
    expect(cell('e1', '2026-12-01')).toHaveTextContent('4h');
    expect(cell('e1', '2026-12-01')).not.toHaveTextContent('có thể');
    // Ngày lễ: "Lễ", không có giờ.
    expect(cell('e1', '2026-12-03')).toHaveTextContent('Lễ');
    expect(cell('e1', '2026-12-03')).not.toHaveTextContent('8h');
    // Ngày không bắt buộc: 0h làm mờ.
    const weekend = within(cell('e1', '2026-12-06')).getByText('0h');
    expect(weekend).toHaveAttribute('data-muted', 'true');
    expect(cell('e2', '2026-12-01')).toHaveTextContent('8h');
    expect(markersIn(cell('e1', '2026-12-01'))).toHaveLength(0);
  });

  it('legend_changes_with_mode', async () => {
    wrap('/ta/schedule');
    await screen.findByTestId('ta-roster-table');
    const legend = () => screen.getByTestId('ta-roster-legend');
    expect(legend()).toHaveTextContent('Công tác');
    expect(legend()).toHaveTextContent('Trễ/sớm');
    expect(legend()).toHaveTextContent('Chờ duyệt');
    expect(legend()).toHaveTextContent('Đã duyệt');

    fireEvent.click(within(modeGroup()).getByRole('radio', { name: 'Phân ca' }));
    await waitFor(() => expect(legend()).not.toHaveTextContent('Chờ duyệt'));
    expect(legend()).toHaveTextContent('Đổi ca theo ngày');

    fireEvent.click(within(modeGroup()).getByRole('radio', { name: 'Tăng ca' }));
    await waitFor(() => expect(legend()).toHaveTextContent('Nghỉ bù'));
    expect(legend()).not.toHaveTextContent('Công tác');
    // Hình thức bù bằng màu: mẫu tông OT (cam) = trả lương, mẫu tím = nghỉ bù; nhãn chung với phân hệ đơn từ.
    expect(legend()).toHaveTextContent(OT_COMPENSATION_LABELS.Pay);
    expect(legend()).toHaveTextContent(OT_COMPENSATION_LABELS.CompOff);
    expect(legend().querySelector('[data-legend-mark="ot-compoff"] [data-variant="compOff"]')?.className).toMatch(/purple/);
    expect(legend().querySelector('[data-legend-mark="ot-pay"] [data-variant="default"]')).not.toBeNull();

    // §9: Nghỉ phép — chỉ dấu phép (nét liền / nét đứt), không danh sách ca, không công tác.
    fireEvent.click(within(modeGroup()).getByRole('radio', { name: 'Nghỉ phép' }));
    await waitFor(() => expect(legend()).toHaveAttribute('data-mode', 'leave'));
    expect(legend()).toHaveTextContent('Đã duyệt');
    expect(legend()).toHaveTextContent('Chờ duyệt');
    expect(legend()).not.toHaveTextContent('Công tác');
    expect(legend()).not.toHaveTextContent('Hành chính');
    expect(legend().querySelector('[data-legend-mark="off"]')).toBeNull();
    expect(legend().querySelector('[data-legend-mark="override"]')).toBeNull();

    fireEvent.click(within(modeGroup()).getByRole('radio', { name: 'Giờ làm' }));
    await waitFor(() => expect(legend()).toHaveTextContent('Giờ kế hoạch'));
    expect(legend()).toHaveTextContent('Có thể mất');
    // QA #3: câu giải thích chỉ ở tooltip, không thành chữ trên chú giải.
    expect(legend()).not.toHaveTextContent('phép đã duyệt');
    expect(legend()).not.toHaveTextContent('nếu phép chờ duyệt');
    const planned = legend().querySelector('[data-legend-mark="planned"]')!;
    const risk = legend().querySelector('[data-legend-mark="risk"]')!;
    expect(planned.getAttribute('title')).toContain('trừ phép đã duyệt');
    expect(risk.getAttribute('title')).toContain('nếu phép chờ duyệt được duyệt');
    expect(legend().getAttribute('title')).toContain('nếu phép chờ duyệt được duyệt');
  });

  it('requests_query_uses_page_employee_ids_and_range', async () => {
    wrap('/ta/schedule');
    await screen.findByTestId('ta-roster-table');
    await waitFor(() =>
      expect(getRosterRequests).toHaveBeenCalledWith({ employeeIds: ['e1', 'e2'], fromDate: '2026-11-30', toDate: '2026-12-06' })
    );
  });

  it('hours_mode_marks_stale_while_requests_load', async () => {
    let resolveFirst: (v: TaRosterRequest[]) => void = () => {};
    let resolveNext: (v: TaRosterRequest[]) => void = () => {};
    getRosterRequests
      .mockImplementationOnce(() => new Promise((res) => (resolveFirst = res)))
      .mockImplementationOnce(() => new Promise((res) => (resolveNext = res)));
    wrap('/ta/schedule?mode=hours');
    const table = await screen.findByTestId('ta-roster-table');

    // Đơn chưa về: giờ chưa trừ phép → lưới đánh dấu đang tải (mờ + aria-busy).
    await waitFor(() => expect(getRosterRequests).toHaveBeenCalledTimes(1));
    expect(table).toHaveAttribute('aria-busy', 'true');
    // Chỉ thân lưới mờ (không cả bảng — dòng tổng trong thead tự mờ theo dữ liệu của nó, không mờ chồng).
    expect(screen.getByTestId('ta-roster-body').className).toMatch(/opacity-60/);
    expect(table.className).not.toMatch(/opacity-/);
    resolveFirst(requests());
    await waitFor(() => expect(screen.getByTestId('ta-roster-table')).not.toHaveAttribute('aria-busy'));
    expect(cell('e1', '2026-12-01')).toHaveTextContent('4h');

    // Sang tuần sau: danh sách đơn còn là của tuần trước (keepPreviousData) → vẫn đánh dấu tới khi đơn mới về.
    fireEvent.click(screen.getByRole('button', { name: 'Tuần sau' }));
    await waitFor(() => expect(getRosterRequests).toHaveBeenCalledTimes(2));
    expect(getRosterRequests).toHaveBeenLastCalledWith(expect.objectContaining({ fromDate: '2026-12-07', toDate: '2026-12-13' }));
    expect(screen.getByTestId('ta-roster-table')).toHaveAttribute('aria-busy', 'true');
    resolveNext([]);
    await waitFor(() => expect(screen.getByTestId('ta-roster-table')).not.toHaveAttribute('aria-busy'));
  });

  it('shifts_mode_never_waits_for_requests', async () => {
    getRosterRequests.mockImplementation(() => new Promise(() => {}));
    wrap('/ta/schedule?mode=shifts');
    const table = await screen.findByTestId('ta-roster-table');
    await waitFor(() => expect(table).not.toHaveAttribute('aria-busy'));
    // Đơn đang tải (được gọi ở mọi chế độ) nhưng lưới "Bảng phân ca" không mờ, không có vạch tải.
    await waitFor(() => expect(getRosterRequests).toHaveBeenCalled());
    expect(table).not.toHaveAttribute('aria-busy');
    expect(screen.getByTestId('ta-roster-body').className).not.toMatch(/opacity-60/);
  });

  it('refresh_reloads_roster_requests_and_summary_and_spins_while_any_loads', async () => {
    const getRoster = vi.mocked(taScheduleService.getRoster);
    const getRosterSummary = vi.mocked(taScheduleService.getRosterSummary);
    wrap('/ta/schedule');
    await screen.findByTestId('ta-roster-table');
    await waitFor(() => expect(getRosterRequests).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(getRosterSummary).toHaveBeenCalledTimes(1));
    const icon = screen.getByTestId('ta-roster-refresh-icon');
    await waitFor(() => expect(icon.getAttribute('class')).not.toMatch(/animate-spin/));
    const before = getRoster.mock.calls.length;

    // Bảng về ngay, đơn còn treo → icon vẫn quay tới khi đơn về.
    let resolveRequests: (v: TaRosterRequest[]) => void = () => {};
    getRosterRequests.mockImplementationOnce(() => new Promise((res) => (resolveRequests = res)));
    fireEvent.click(screen.getByRole('button', { name: 'Làm mới bảng phân ca' }));

    await waitFor(() => expect(getRoster.mock.calls.length).toBeGreaterThan(before));
    await waitFor(() => expect(getRosterRequests).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(getRosterSummary).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('ta-roster-refresh-icon').getAttribute('class')).toMatch(/animate-spin/);
    resolveRequests(requests());
    await waitFor(() => expect(screen.getByTestId('ta-roster-refresh-icon').getAttribute('class')).not.toMatch(/animate-spin/));
  });

  it('requests_error_keeps_grid_and_offers_retry', async () => {
    getRosterRequests.mockRejectedValueOnce(Object.assign(new Error('boom'), { status: 500 })).mockResolvedValue(requests());
    wrap('/ta/schedule');
    await screen.findByTestId('ta-roster-table');
    const legend = screen.getByTestId('ta-roster-legend');
    await waitFor(() => expect(legend).toHaveTextContent('Không tải được đơn'));
    // Lưới vẫn hiện ca; thử lại thì dấu hiệu về.
    expect(cell('e1', '2026-12-01')).toHaveTextContent('HC');
    fireEvent.click(within(legend).getByRole('button', { name: 'Thử lại' }));
    await waitFor(() => expect(markersIn(cell('e1', '2026-12-01'))).toHaveLength(3));
    expect(screen.getByTestId('ta-roster-legend')).not.toHaveTextContent('Không tải được đơn');
  });

  it('toolbar_stays_one_row', async () => {
    wrap('/ta/schedule');
    await screen.findByTestId('ta-roster-table');
    const toolbar = screen.getByRole('toolbar', { name: 'Điều khiển bảng phân ca' });
    expect(toolbar.className).not.toMatch(/flex-wrap/);
    const scrollArea = within(toolbar).getByTestId('ta-roster-toolbar-scroll');
    expect(scrollArea.className).toMatch(/overflow-x-auto/);
    // Chế độ đứng đầu vùng cuộn: nút chọn (màn rộng) và ô chọn (màn hẹp) đều nằm trong đó.
    expect(scrollArea.contains(modeGroup())).toBe(true);
    const select = within(scrollArea).getByRole('button', { name: 'Chế độ bảng phân ca' });
    expect(scrollArea.firstElementChild?.contains(modeGroup()) || scrollArea.firstElementChild?.contains(select)).toBe(true);
    // Ô chọn chế độ (dưới 2xl) hẹp, nhãn ngắn.
    expect(select.closest('.w-28')).not.toBeNull();
    expect(select).toHaveTextContent('Tổng hợp');
    expect(select).not.toHaveTextContent('Lịch tổng hợp');
  });

  it('search_input_precedes_legal_entity_and_org_unit_selects', async () => {
    wrap('/ta/schedule');
    await screen.findByTestId('ta-roster-table');
    const scrollArea = screen.getByTestId('ta-roster-toolbar-scroll');
    const search = within(scrollArea).getByRole('textbox', { name: 'Tìm theo mã hoặc tên nhân viên' });
    const legalEntity = within(scrollArea).getByRole('button', { name: 'Lọc theo pháp nhân' });
    const orgUnit = scrollArea.querySelector('#ta-roster-org-unit') ?? within(scrollArea).getByLabelText('Lọc theo đơn vị');
    // Khi thanh hẹp, phần bị cuộn khuất là pháp nhân / đơn vị (giá trị còn ở chip), không phải ô tìm.
    expect(search.compareDocumentPosition(legalEntity) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(search.compareDocumentPosition(orgUnit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Kỳ xem đứng trước ô tìm.
    const period = within(scrollArea).getByTestId('ta-roster-period');
    expect(period.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
