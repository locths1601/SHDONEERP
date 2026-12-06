import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
import type { TaRosterDay, TaRosterRow } from '../types';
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
  const iso = isoDayOfWeek(workDate);
  const weekend = iso >= 6;
  return {
    workDate: `${workDate}T00:00:00`,
    isoDayOfWeek: iso,
    hasEmployment: true,
    source: 'OrgUnit',
    requiredOneShift: true,
    weeklyPatternCode: 'W_T2T6',
    weeklyPatternName: 'Thứ 2 – Thứ 6',
    dailyPatternId: weekend ? 'dOff' : 'dHc',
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

const rosterRow = (dates: string[], over: Partial<TaRosterRow> = {}, dayOver: Record<string, Partial<TaRosterDay>> = {}): TaRosterRow => ({
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  orgUnitId: 'ou1',
  orgUnitName: 'Phòng Kế toán',
  branchId: 'b1',
  branchName: 'CN Hà Nội',
  jobTitle: 'Kế toán viên',
  days: dates.map((d) => day(d, dayOver[d])),
  ...over,
});

/** Tuần mẫu: A có đổi ca đêm (02/12), nghỉ lễ (03/12); B chưa gán lịch (01/12), chưa vào làm (30/11). */
const weekRows = (): TaRosterRow[] => [
  rosterRow(WEEK, {}, {
    '2026-12-02': {
      source: 'DailyOverride',
      overrideId: 'o1',
      overrideSource: 'Import',
      overrideReason: 'Hỗ trợ kho',
      shiftCode: 'CD',
      shiftName: 'Ca đêm',
      startOffsetMinutes: 1320,
      endOffsetMinutes: 1800,
    },
    '2026-12-03': { dayType: 'Holiday', holidayName: 'Nghỉ lễ công ty' },
  }),
  rosterRow(WEEK, { employeeId: 'e2', employeeCode: 'NV002', employeeName: 'Trần Thị B', orgUnitName: 'Phòng Nhân sự' }, {
    '2026-11-30': { hasEmployment: false, source: 'None', shiftCode: null, dayType: null },
    '2026-12-01': { source: 'None', shiftCode: null, shiftName: null, shiftCardCount: null, startOffsetMinutes: null, endOffsetMinutes: null, dayType: null, dailyPatternCode: null },
    '2026-12-03': { dayType: 'Holiday', holidayName: 'Nghỉ lễ công ty' },
    '2026-12-05': { isCompensatoryWorkingDay: true, dayType: 'Workday', shiftCode: 'HC', shiftName: 'Hành chính', shiftCardCount: 0.5, startOffsetMinutes: 480, endOffsetMinutes: 720 },
  }),
];

const paged = <T,>(items: T[], over: Partial<{ page: number; pageSize: number; totalItems: number; totalPages: number }> = {}) => ({
  items,
  page: 1,
  pageSize: 25,
  totalItems: items.length,
  totalPages: 1,
  ...over,
});

const wrap = (url: string) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      {/* MainLayout bọc TooltipProvider cho toàn ứng dụng — nút phân trang (IconButton) cần nó. */}
      <TooltipProvider>
        <MemoryRouter initialEntries={[url]}>
          <TaSchedulePage />
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

const lastQuery = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls[spy.mock.calls.length - 1][0];

/** Nút phân trang bị khoá trong lúc đang tải → chờ mở khoá rồi mới bấm. */
const clickWhenEnabled = async (name: string) => {
  await waitFor(() => expect(screen.getByRole('button', { name })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name }));
};

describe('TaSchedulePage — Bảng phân ca', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    // Chỉ giả lập đồng hồ ngày (Date); setTimeout / waitFor vẫn chạy thật.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TODAY);
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: true, permissions: [], roles: [] } as any });
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as any);
    vi.spyOn(employeeService, 'getLookup').mockResolvedValue([
      { id: 'e1', employeeCode: 'NV001', fullName: 'Nguyễn Văn A', department: 'Kế toán' },
      { id: 'e2', employeeCode: 'NV002', fullName: 'Trần Thị B', department: 'Nhân sự' },
    ] as any);
    vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([
      { id: 'ou1', legalEntityId: 'le1', legalEntityName: 'SHD Việt Nam', code: 'KT', name: 'Phòng Kế toán', orgUnitType: 'Department', activeEmployeeCount: 3, children: [] },
    ] as any);
    vi.spyOn(taSetupService, 'list').mockResolvedValue([
      { id: 'dHc', legalEntityId: null, code: 'D_HC', name: 'Ngày hành chính', isActive: true, shiftId: 's1', shiftCode: 'HC', startOffsetMinutes: 480, endOffsetMinutes: 1050, requiredOneShift: true },
    ] as any);
    // Roster tổng hợp (chế độ mặc định): đơn của trang + dòng tổng — trống, ô hiện như bảng phân ca.
    vi.spyOn(taScheduleService, 'getRosterRequests').mockResolvedValue([]);
    vi.spyOn(taScheduleService, 'getRosterSummary').mockResolvedValue({ employeeCount: 0, tooLarge: false, maxEmployees: 500, days: [], shiftCounts: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('là tab mặc định của /ta/schedule và tải tuần hiện tại (Thứ 2 → Chủ nhật), 25 nhân viên / trang', async () => {
    const getRoster = vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue(paged(weekRows()));
    wrap('/ta/schedule');

    await waitFor(() =>
      expect(getRoster).toHaveBeenCalledWith(
        expect.objectContaining({ fromDate: '2026-11-30', toDate: '2026-12-06', pageNumber: 1, pageSize: 25, sortBy: undefined, legalEntityId: undefined, orgUnitId: undefined, searchTerm: undefined })
      )
    );
    const tabs = screen.getAllByRole('tab');
    expect(tabs[0]).toHaveTextContent('Bảng phân ca');
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    const views = screen.getByRole('radiogroup', { name: 'Kiểu xem bảng phân ca' });
    expect(within(views).getByRole('radio', { name: 'Tuần' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('ta-roster-period')).toHaveTextContent('30/11 – 06/12/2026');
    // Đang ở kỳ chứa hôm nay → nút "Hôm nay" khoá.
    expect(screen.getByRole('button', { name: 'Hôm nay' })).toBeDisabled();

    // Tiêu đề cột: thứ + dd/MM, đủ 7 ngày; hôm nay, cuối tuần và ngày lễ được đánh dấu.
    expect(await screen.findByTestId('ta-roster-table')).toHaveAttribute('data-view', 'week');
    const monday = screen.getByTestId('ta-roster-head-2026-11-30');
    expect(monday).toHaveTextContent('T2');
    expect(monday).toHaveTextContent('30/11');
    expect(screen.getByTestId('ta-roster-head-2026-12-06')).toHaveTextContent('CN');
    expect(document.querySelectorAll('[data-testid^="ta-roster-head-"]')).toHaveLength(7);
    const todayHead = screen.getByTestId('ta-roster-head-2026-12-05');
    expect(todayHead).toHaveAttribute('data-today', 'true');
    expect(todayHead.getAttribute('title')).toContain('(hôm nay)');
    const holidayHead = screen.getByTestId('ta-roster-head-2026-12-03');
    expect(holidayHead).toHaveAttribute('data-holiday', 'true');
    // Tooltip kiểu Excel như DataGrid: "chữ cột: ngày" / dòng phụ / "Chỉ xem"
    expect(holidayHead.getAttribute('title')?.split(String.fromCharCode(10))).toEqual(['E: Thứ 5, 03/12/2026', 'Ngày lễ: Nghỉ lễ công ty', 'Chỉ xem']);
    expect(holidayHead.getAttribute('aria-label')).toBe('Thứ 5, 03/12/2026 · Ngày lễ: Nghỉ lễ công ty');
    expect(screen.getByTestId('ta-roster-head-2026-12-01')).not.toHaveAttribute('data-holiday');
  });

  it('ô ngày: mã ca có màu + giờ + công, nghỉ, lễ, chưa gán, không công tác, làm bù, dấu đổi ca; tổng theo dòng', async () => {
    vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue(paged(weekRows()));
    // Cột tổng "ngày · công" là cột tổng của chế độ Bảng phân ca (các chế độ khác đo thứ khác — RosterSummary.test).
    wrap('/ta/schedule?mode=shifts');

    // Cột nhân viên dùng EmployeeNameTag (tên · mã · liên hệ nhanh) + đơn vị.
    expect(await screen.findByText('Nguyễn Văn A')).toBeInTheDocument();
    expect(screen.getByText('NV001')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Liên hệ nhanh với Nguyễn Văn A' })).toBeInTheDocument();
    expect(screen.getByText('Phòng Nhân sự')).toBeInTheDocument();

    const work = screen.getByTestId('ta-roster-cell-e1-2026-12-01');
    expect(work).toHaveAttribute('data-kind', 'Work');
    expect(work).toHaveTextContent('HC');
    expect(work).toHaveTextContent('08:00 – 17:30');
    expect(work).toHaveTextContent('1 công');
    expect(work.getAttribute('aria-label')).toContain('Nguyễn Văn A (NV001)');
    expect(work.getAttribute('aria-label')).toContain('Thứ 3, 01/12/2026');
    expect(work.getAttribute('aria-label')).toContain('Ca HC (Hành chính) 08:00 – 17:30, 1 công');
    expect(work.getAttribute('aria-label')).toContain('Nguồn: Gán theo đơn vị (Phòng Kế toán)');
    // Chip mã ca có màu theo bảng màu (không phải chữ trơn).
    expect(within(work).getByText('HC').parentElement?.className).toMatch(/bg-sky-100/);

    // Ca đêm sang hôm sau + dấu đổi ca kèm nguồn và lý do.
    const night = screen.getByTestId('ta-roster-cell-e1-2026-12-02');
    expect(night).toHaveTextContent('CD');
    expect(night).toHaveTextContent('22:00 – 06:00 (+1)');
    expect(screen.getByTestId('ta-roster-override-e1-2026-12-02')).toHaveAttribute('title', 'Đổi ca theo ngày · Nhập Excel · lý do: Hỗ trợ kho');
    expect(screen.queryByTestId('ta-roster-override-e1-2026-12-01')).toBeNull();

    // Ngày lễ vẫn hiện ca đã xếp; nhãn đọc được có tên ngày lễ.
    const holiday = screen.getByTestId('ta-roster-cell-e1-2026-12-03');
    expect(holiday).toHaveAttribute('data-kind', 'Holiday');
    expect(holiday).toHaveTextContent('Lễ');
    expect(holiday).toHaveTextContent('HC');
    expect(holiday.getAttribute('aria-label')).toContain('Ngày lễ: Nghỉ lễ công ty');

    expect(screen.getByTestId('ta-roster-cell-e1-2026-12-06')).toHaveTextContent('Nghỉ');
    const unassigned = screen.getByTestId('ta-roster-cell-e2-2026-12-01');
    expect(unassigned).toHaveAttribute('data-kind', 'Unassigned');
    expect(unassigned).toHaveTextContent('Chưa gán');
    expect(unassigned.className).toMatch(/border-dashed/);
    const notEmployed = screen.getByTestId('ta-roster-cell-e2-2026-11-30');
    expect(notEmployed).toHaveAttribute('data-kind', 'NotEmployed');
    expect(notEmployed).toHaveTextContent('—');
    expect(screen.getByTestId('ta-roster-cell-e2-2026-12-05')).toHaveTextContent('Bù');

    // Tổng: A có 4 ngày ca thường (30/11, 01, 02, 04/12) + ngày lễ 03/12 có ca → tính công lễ (PO chốt 2026-12-05).
    expect(screen.getByTestId('ta-roster-total-e1')).toHaveAttribute('aria-label', '5 ngày · 5 công · lễ 1');
    // Ô hiện nhãn gọn: "5 ngày" + một dòng phụ "5 công · lễ 1" (kiểu tuần còn đủ chỗ cho công lễ).
    expect(screen.getByTestId('ta-roster-total-main-e1')).toHaveTextContent('5 ngày');
    expect(screen.getByTestId('ta-roster-total-sub-e1')).toHaveTextContent('5 công · lễ 1');
    expect(screen.getByTestId('ta-roster-total-e1').getAttribute('title')).toContain('Trong đó công lễ: 1 công (1 ngày lễ có ca)');
    // B: 02, 04/12 + làm bù 05/12 (0,5 công) + lễ 03/12 có ca; 30/11 chưa vào làm, 01/12 chưa gán.
    expect(screen.getByTestId('ta-roster-total-e2')).toHaveAttribute('aria-label', '4 ngày · 3,5 công · lễ 1');

    // Chú giải liệt kê các ca có trên trang.
    const legend = screen.getByTestId('ta-roster-legend');
    expect(legend).toHaveTextContent('Hành chính');
    expect(legend).toHaveTextContent('Ca đêm');
    expect(legend.getAttribute('title')).toContain('CD — Ca đêm — 22:00 – 06:00 (+1)');
    // Phân trang server theo nhân viên.
    expect(screen.getByRole('navigation', { name: 'Phân trang' })).toHaveTextContent('nhân viên');
  });

  it('bấm ô mở ngăn chi tiết ngày dùng chung; "Đổi ca ngày này" mở ngăn kéo điền sẵn nhân viên + ngày, lưu xong tải lại bảng', async () => {
    const getRoster = vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue(paged(weekRows()));
    const bulk = vi.spyOn(taScheduleService, 'bulkUpsertDailyOverrides').mockResolvedValue({ created: 0, updated: 1 });
    wrap('/ta/schedule');

    const cell = await screen.findByTestId('ta-roster-cell-e1-2026-12-02');
    expect(screen.queryByTestId('ta-day-detail')).toBeNull();
    fireEvent.click(cell);
    const detail = await screen.findByTestId('ta-day-detail');
    expect(detail).toHaveTextContent('Thứ 4, 02/12/2026');
    expect(detail).toHaveTextContent('Ca đêm');
    expect(detail).toHaveTextContent('22:00 – 06:00 (+1)');
    expect(detail).toHaveTextContent('Đổi ca theo ngày');
    expect(detail).toHaveTextContent('Nhập Excel');
    expect(detail).toHaveTextContent('Hỗ trợ kho');
    expect(cell).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('heading', { name: /02\/12/ })).toHaveTextContent('Nguyễn Văn A');

    // Đóng rồi bấm ô khác: vẫn chỉ MỘT ngăn, nội dung đổi theo ô mới.
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('ta-roster-day-drawer')).toBeNull());
    expect(cell).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(screen.getByTestId('ta-roster-cell-e2-2026-12-01'));
    await waitFor(() => expect(screen.getByTestId('ta-day-detail')).toHaveTextContent('Thứ 3, 01/12/2026'));
    expect(screen.getAllByTestId('ta-day-detail')).toHaveLength(1);
    expect(screen.getByRole('heading', { name: /01\/12/ })).toHaveTextContent('Trần Thị B');

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('ta-roster-day-drawer')).toBeNull());
    fireEvent.click(screen.getByTestId('ta-roster-cell-e1-2026-12-02'));
    await waitFor(() => expect(screen.getByTestId('ta-day-detail')).toHaveTextContent('Thứ 4, 02/12/2026'));
    fireEvent.click(within(screen.getByTestId('ta-roster-day-drawer')).getByRole('button', { name: /Đổi ca ngày này/ }));

    // Ngăn kéo đổi ca: đúng 1 nhân viên × 1 ngày, đã điền sẵn.
    const drawer = await screen.findByRole('dialog', { name: /Đổi ca hàng loạt/ });
    expect(drawer).toHaveTextContent('Đổi ca hàng loạt');
    await waitFor(() => expect(within(drawer).getByRole('button', { name: 'Bỏ chọn Nguyễn Văn A (NV001)' })).toBeInTheDocument());
    expect((drawer.querySelector('#ta-bulk-override-from') as HTMLInputElement).value).toBe('02/12/2026');
    expect((drawer.querySelector('#ta-bulk-override-to') as HTMLInputElement).value).toBe('02/12/2026');
    expect(drawer).toHaveTextContent(/1\s*nhân viên ×\s*1\s*ngày/);
    expect(screen.queryByTestId('ta-day-detail')).toBeNull();

    // Chọn mẫu ngày rồi lưu → gọi API đổi ca đúng nhân viên + ngày, sau đó bảng phân ca được tải lại.
    fireEvent.click(drawer.querySelector('#ta-bulk-override-dailyPattern') as HTMLElement);
    fireEvent.mouseUp(await screen.findByRole('option', { name: /D_HC — Ngày hành chính/ }));
    const callsBefore = getRoster.mock.calls.length;
    fireEvent.click(within(drawer).getByRole('button', { name: 'Đổi ca' }));
    await waitFor(() =>
      expect(bulk).toHaveBeenCalledWith({
        employeeIds: ['e1'],
        fromDate: '2026-12-02',
        toDate: '2026-12-02',
        dailyPatternId: 'dHc',
        source: 'Manual',
        reason: null,
        isoDaysOfWeek: null,
      })
    );
    await waitFor(() => expect(getRoster.mock.calls.length).toBeGreaterThan(callsBefore));
  });

  it('không có quyền ta.schedule.edit: vẫn xem được chi tiết nhưng không có nút đổi ca', async () => {
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions: ['ta.schedule.view'], roles: [] } as any });
    vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue(paged(weekRows()));
    wrap('/ta/schedule');

    fireEvent.click(await screen.findByTestId('ta-roster-cell-e1-2026-12-01'));
    expect(await screen.findByTestId('ta-day-detail')).toHaveTextContent('Hành chính');
    expect(screen.queryByRole('button', { name: /Đổi ca ngày này/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Đổi ca hàng loạt' })).toBeNull();
  });

  it('đổi kiểu xem / kỳ: tháng gửi trọn tháng, 2 tuần gửi 14 ngày, nút trước / sau và "Hôm nay"', async () => {
    const getRoster = vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue(paged(weekRows()));
    wrap('/ta/schedule');
    await screen.findByTestId('ta-roster-table');

    const views = screen.getByRole('radiogroup', { name: 'Kiểu xem bảng phân ca' });
    fireEvent.click(within(views).getByRole('radio', { name: 'Tháng' }));
    await waitFor(() => expect(lastQuery(getRoster)).toMatchObject({ fromDate: '2026-12-01', toDate: '2026-12-31' }));
    expect(screen.getByTestId('ta-roster-period')).toHaveTextContent('Tháng 12/2026');

    fireEvent.click(screen.getByRole('button', { name: 'Tháng sau' }));
    await waitFor(() => expect(lastQuery(getRoster)).toMatchObject({ fromDate: '2027-01-01', toDate: '2027-01-31' }));
    expect(screen.getByTestId('ta-roster-period')).toHaveTextContent('Tháng 1/2027');

    fireEvent.click(screen.getByRole('button', { name: 'Hôm nay' }));
    await waitFor(() => expect(lastQuery(getRoster)).toMatchObject({ fromDate: '2026-12-01', toDate: '2026-12-31' }));

    fireEvent.click(within(views).getByRole('radio', { name: '2 tuần' }));
    await waitFor(() => expect(lastQuery(getRoster)).toMatchObject({ fromDate: '2026-11-30', toDate: '2026-12-13' }));
    fireEvent.click(screen.getByRole('button', { name: 'Kỳ 2 tuần trước' }));
    await waitFor(() => expect(lastQuery(getRoster)).toMatchObject({ fromDate: '2026-11-16', toDate: '2026-11-29' }));
    expect(screen.getByTestId('ta-roster-period')).toHaveTextContent('16/11 – 29/11/2026');

    fireEvent.click(within(views).getByRole('radio', { name: 'Tuần' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tuần sau' }));
    await waitFor(() => expect(lastQuery(getRoster)).toMatchObject({ fromDate: '2026-11-23', toDate: '2026-11-29' }));
  });

  it('xem tháng từ URL: cột gọn (số ngày + thứ), ô chỉ còn chip mã ca', async () => {
    const dates = rosterDates('2026-12-01', '2026-12-31');
    const getRoster = vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue(
      paged([rosterRow(dates, {}, { '2026-12-02': { source: 'DailyOverride', overrideSource: 'Manual', overrideReason: null } })])
    );
    wrap('/ta/schedule?view=month&from=2026-12-18&mode=shifts');

    await waitFor(() => expect(getRoster).toHaveBeenCalledWith(expect.objectContaining({ fromDate: '2026-12-01', toDate: '2026-12-31' })));
    expect(await screen.findByTestId('ta-roster-table')).toHaveAttribute('data-view', 'month');
    expect(document.querySelectorAll('[data-testid^="ta-roster-head-"]')).toHaveLength(31);
    const head = screen.getByTestId('ta-roster-head-2026-12-01');
    expect(head).toHaveTextContent('1');
    expect(head).toHaveTextContent('T3');
    const cell = screen.getByTestId('ta-roster-cell-e1-2026-12-01');
    expect(cell).toHaveTextContent('HC');
    expect(cell).not.toHaveTextContent('08:00');
    expect(screen.getByTestId('ta-roster-override-e1-2026-12-02')).toHaveAttribute('title', 'Đổi ca theo ngày · Thủ công · không ghi lý do');
    // Cột tổng hẹp ở kiểu tháng: hai dòng "23 ngày" / "23 công", nhãn đọc được vẫn đủ một câu.
    const total = screen.getByTestId('ta-roster-total-e1');
    expect(total).toHaveAttribute('aria-label', '23 ngày · 23 công');
    expect(screen.getByTestId('ta-roster-total-main-e1')).toHaveTextContent('23 ngày');
    expect(screen.getByTestId('ta-roster-total-sub-e1')).toHaveTextContent('23 công');
  });

  it('phân trang, bộ lọc, tìm kiếm và sắp xếp gửi đúng tham số; đổi bộ lọc thì về trang 1', async () => {
    const getRoster = vi
      .spyOn(taScheduleService, 'getRoster')
      .mockResolvedValue(paged(weekRows(), { page: 2, pageSize: 50, totalItems: 180, totalPages: 4 }));
    wrap('/ta/schedule?le=le1&ou=ou1&q=an&page=2&size=50&sort=code&dir=desc');

    await waitFor(() =>
      expect(getRoster).toHaveBeenCalledWith(
        expect.objectContaining({ legalEntityId: 'le1', orgUnitId: 'ou1', searchTerm: 'an', pageNumber: 2, pageSize: 50, sortBy: 'EmployeeCode', sortOrder: 'DESC' })
      )
    );
    await screen.findByTestId('ta-roster-table');
    // Chip bộ lọc nằm ngay trên thanh công cụ.
    expect(screen.getByText('Pháp nhân: SHD Việt Nam')).toBeInTheDocument();
    expect(await screen.findByText('Đơn vị: Phòng Kế toán')).toBeInTheDocument();
    expect(screen.getByText('Từ khoá: an')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sắp xếp theo mã nhân viên (đang giảm dần)' })).toHaveAttribute('aria-pressed', 'true');

    // Sang trang sau: giữ nguyên bộ lọc.
    await clickWhenEnabled('Trang sau');
    await waitFor(() => expect(lastQuery(getRoster)).toMatchObject({ pageNumber: 3, pageSize: 50, legalEntityId: 'le1', searchTerm: 'an' }));

    // Đổi cỡ trang → về trang 1.
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '100' } });
    await waitFor(() => expect(lastQuery(getRoster)).toMatchObject({ pageNumber: 1, pageSize: 100 }));

    await clickWhenEnabled('Trang sau');
    await waitFor(() => expect(lastQuery(getRoster)).toMatchObject({ pageNumber: 2 }));

    // Gõ tìm kiếm (trễ một nhịp) → gửi từ khoá mới và về trang 1.
    fireEvent.change(screen.getByRole('textbox', { name: 'Tìm theo mã hoặc tên nhân viên' }), { target: { value: 'NV002' } });
    await waitFor(() => expect(lastQuery(getRoster)).toMatchObject({ searchTerm: 'NV002', pageNumber: 1 }));
    expect(await screen.findByText('Từ khoá: NV002')).toBeInTheDocument();

    // Sắp xếp theo tên → cột server EmployeeName, tăng dần.
    fireEvent.click(screen.getByRole('button', { name: /Sắp xếp theo tên nhân viên/ }));
    await waitFor(() => expect(lastQuery(getRoster)).toMatchObject({ sortBy: 'EmployeeName', sortOrder: 'ASC', pageNumber: 1 }));

    // Gỡ chip đơn vị, rồi xoá tất cả bộ lọc.
    const ouChip = screen.getByText('Đơn vị: Phòng Kế toán');
    fireEvent.click(within(ouChip.parentElement as HTMLElement).getByRole('button', { name: 'Bỏ bộ lọc này' }));
    await waitFor(() => expect(lastQuery(getRoster)).toMatchObject({ orgUnitId: undefined, legalEntityId: 'le1', searchTerm: 'NV002' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xoá tất cả bộ lọc' }));
    await waitFor(() => expect(lastQuery(getRoster)).toMatchObject({ legalEntityId: undefined, orgUnitId: undefined, searchTerm: undefined, pageNumber: 1 }));
    expect(screen.getByRole('textbox', { name: 'Tìm theo mã hoặc tên nhân viên' })).toHaveValue('');
    expect(screen.queryByText(/^Pháp nhân: /)).toBeNull();
  });

  it('đang tải hiện khung xương cùng cấu trúc cột; 403 báo rõ không có quyền xem bảng phân ca', async () => {
    let reject: (e: unknown) => void = () => {};
    vi.spyOn(taScheduleService, 'getRoster').mockImplementation(() => new Promise((_res, rej) => (reject = rej)));
    wrap('/ta/schedule');

    const skeleton = await screen.findByTestId('ta-roster-skeleton');
    expect(skeleton).toHaveAttribute('aria-busy', 'true');
    expect(within(skeleton).getAllByRole('columnheader')).toHaveLength(10); // # + nhân viên + 7 ngày + tổng
    expect(screen.getByTestId('ta-roster-head-2026-11-30')).toHaveTextContent('T2');

    reject(Object.assign(new Error('Forbidden'), { status: 403, traceId: 'trace-403' }));
    expect(await screen.findByText('Bạn không có quyền xem bảng phân ca')).toBeInTheDocument();
    expect(screen.getByText('trace-403')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thử lại/ })).toBeNull();
    expect(screen.queryByTestId('ta-roster-skeleton')).toBeNull();
  });

  it('lỗi tải: thông điệp + mã tra cứu + thử lại', async () => {
    const getRoster = vi
      .spyOn(taScheduleService, 'getRoster')
      .mockRejectedValueOnce(Object.assign(new Error('Khoảng ngày tối đa 31 ngày.'), { status: 400, code: 'VALIDATION_ERROR', traceId: 'trace-400' }))
      .mockResolvedValue(paged(weekRows()));
    wrap('/ta/schedule');

    expect(await screen.findByText('Không tải được bảng phân ca')).toBeInTheDocument();
    expect(screen.getByText('Khoảng ngày tối đa 31 ngày.')).toBeInTheDocument();
    expect(screen.getByText('trace-400')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/ }));
    expect(await screen.findByTestId('ta-roster-table')).toBeInTheDocument();
    expect(getRoster).toHaveBeenCalledTimes(2);
  });

  it('trạng thái trống: có bộ lọc thì mời xoá bộ lọc, không có thì nêu rõ kỳ đang xem', async () => {
    const getRoster = vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue(paged([]));
    const first = wrap('/ta/schedule?q=khong-co');

    expect(await screen.findByText('Không có nhân viên khớp bộ lọc')).toBeInTheDocument();
    expect(screen.queryByTestId('ta-roster-table')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Xoá bộ lọc' }));
    await waitFor(() => expect(lastQuery(getRoster)).toMatchObject({ searchTerm: undefined }));
    expect(await screen.findByText('Không có nhân viên nào trong kỳ này')).toBeInTheDocument();
    expect(screen.getByText(/tuần 30\/11 – 06\/12\/2026/)).toBeInTheDocument();
    first.unmount();

    // Kỳ khác hôm nay và không có bộ lọc → mời quay về kỳ hiện tại.
    wrap('/ta/schedule?from=2026-10-05');
    expect(await screen.findByText('Không có nhân viên nào trong kỳ này')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Về kỳ hiện tại/ }));
    await waitFor(() => expect(lastQuery(getRoster)).toMatchObject({ fromDate: '2026-11-30', toDate: '2026-12-06' }));
  });

  it('các tab cũ giữ nguyên id: ?tab=assignments vẫn mở "Gán lịch" và không gọi API bảng phân ca', async () => {
    const getRoster = vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue(paged(weekRows()));
    const listAssignments = vi.spyOn(taScheduleService, 'listAssignments').mockResolvedValue(paged([]) as any);
    vi.spyOn(taSetupService, 'list').mockResolvedValue([]);
    wrap('/ta/schedule?tab=assignments');

    await waitFor(() => expect(listAssignments).toHaveBeenCalled());
    expect(getRoster).not.toHaveBeenCalled();
    expect(screen.getByRole('tab', { name: 'Gán lịch' })).toHaveAttribute('aria-selected', 'true');

    // Quay lại tab mặc định: URL sạch, bảng phân ca được tải.
    fireEvent.click(screen.getByRole('tab', { name: 'Bảng phân ca' }));
    await waitFor(() => expect(getRoster).toHaveBeenCalledWith(expect.objectContaining({ fromDate: '2026-11-30', toDate: '2026-12-06' })));
  });
});
