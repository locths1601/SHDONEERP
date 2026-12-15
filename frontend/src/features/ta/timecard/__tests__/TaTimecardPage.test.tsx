import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuthStore } from '@/stores/authStore';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { orgUnitService } from '@/services/orgUnitService';
import { taTimecardService } from '../services/taTimecardService';
import type { TaCalcRun, TaTimecardDayDetail, TaTimecardGridDay, TaTimecardGridRow } from '../types';
import { TaTimecardPage } from '../pages/TaTimecardPage';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

/** "Hôm nay" cố định: Thứ 7, 05/12/2026 → tháng đang xem mặc định là 12/2026. */
const TODAY = new Date(2026, 11, 5, 10, 0, 0);

const day = (workDate: string, over: Partial<TaTimecardGridDay> = {}): TaTimecardGridDay => ({
  id: `d-${workDate}`,
  workDate,
  dayType: 'Workday',
  shiftName: 'Hành chính',
  firstIn: `${workDate}T07:55:00`,
  lastOut: `${workDate}T17:05:00`,
  hasOverride: false,
  hasOverlapConflict: false,
  hasOutOfZoneLog: false,
  workingMinutes: 480,
  lateMinutes: 0,
  earlyMinutes: 0,
  otMinutes: 0,
  workingCardCount: 1,
  leavePaidCardCount: 0,
  leaveUnpaidCardCount: 0,
  leaveSocialInsuranceCardCount: 0,
  missionCardCount: 0,
  absentCardCount: 0,
  holidayCardCount: 0,
  recognizedCardCount: 1,
  ...over,
});

const gridRow = (over: Partial<TaTimecardGridRow> = {}): TaTimecardGridRow => ({
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  orgUnitId: 'ou1',
  orgUnitName: 'Phòng Kế toán',
  jobTitle: 'Kế toán viên',
  dayCount: 0,
  totalWorkingCardCount: 0,
  totalLeavePaidCardCount: 0,
  totalLeaveUnpaidCardCount: 0,
  totalLeaveSocialInsuranceCardCount: 0,
  totalMissionCardCount: 0,
  totalAbsentCardCount: 0,
  totalHolidayCardCount: 0,
  totalRecognizedCardCount: 0,
  totalLateMinutes: 0,
  totalEarlyMinutes: 0,
  totalOtMinutes: 0,
  totalOtCompOffMinutes: 0,
  totalNightMinutes: 0,
  issueDayCount: 0,
  days: [],
  ...over,
});

/**
 * A: 01/12 đủ công; 02/12 thiếu giờ ra + trễ + có sửa tay; 03/12 có OT; 04/12 công lễ; 05/12 chưa tính.
 * B: chưa có ngày nào được tính.
 */
const ROWS: TaTimecardGridRow[] = [
  gridRow({
    dayCount: 4,
    totalWorkingCardCount: 2.5,
    totalHolidayCardCount: 1,
    totalAbsentCardCount: 0.5,
    totalRecognizedCardCount: 3.5,
    totalLateMinutes: 15,
    totalOtMinutes: 90,
    issueDayCount: 1,
    days: [
      day('2026-12-01'),
      day('2026-12-02', {
        firstIn: '2026-12-02T08:12:00',
        lastOut: null,
        workingMinutes: 215,
        lateMinutes: 15,
        workingCardCount: 0.5,
        absentCardCount: 0.5,
        recognizedCardCount: 0.5,
        calculationStatus: 'MissingOut',
        hasOverride: true,
      }),
      day('2026-12-03', { otMinutes: 90 }),
      day('2026-12-04', {
        dayType: 'Holiday',
        holidayName: 'Nghỉ lễ công ty',
        firstIn: null,
        lastOut: null,
        workingMinutes: 0,
        workingCardCount: 0,
        holidayCardCount: 1,
      }),
    ],
  }),
  gridRow({ employeeId: 'e2', employeeCode: 'NV002', employeeName: 'Trần Thị B', orgUnitName: 'Phòng Nhân sự' }),
];

const paged = <T,>(items: T[], over: Partial<{ page: number; pageSize: number; totalItems: number; totalPages: number }> = {}) => ({
  items,
  page: 1,
  pageSize: 25,
  totalItems: items.length,
  totalPages: 1,
  ...over,
});

const DETAIL: TaTimecardDayDetail = {
  day: {
    id: 'd-2026-12-02',
    employeeId: 'e1',
    workDate: '2026-12-02T00:00:00',
    legalEntityId: 'le1',
    orgUnitId: 'ou1',
    branchId: null,
    periodId: null,
    dailyPatternId: 'dp1',
    shiftId: 's1',
    shiftName: 'Hành chính',
    dayType: 'Workday',
    holidayName: null,
    firstIn: '2026-12-02T08:12:00',
    lastOut: null,
    logPairsJson: '[{"in":"2026-12-02T08:12:00","out":null}]',
    requiredMinutes: 480,
    rawLogMinutes: 0,
    workingMinutes: 215,
    nonOtMinutes: 215,
    leaveMinutes: 0,
    paidLeaveMinutes: 0,
    unpaidLeaveMinutes: 0,
    socialInsuranceLeaveMinutes: 0,
    missionMinutes: 0,
    absentMinutes: 265,
    totalMinutesForCardCount: 215,
    nightMinutes: 0,
    nightNonOtMinutes: 0,
    realLateMinutes: 12,
    calculatedLateMinutes: 15,
    realEarlyMinutes: 0,
    calculatedEarlyMinutes: 0,
    otRealMinutes: 0,
    otApprovedMinutes: 0,
    ot1Minutes: 0,
    ot2Minutes: 0,
    ot3Minutes: 0,
    ot4Minutes: 0,
    ot5Minutes: 0,
    ot6Minutes: 0,
    ot7Minutes: 0,
    ot8Minutes: 0,
    ot9Minutes: 0,
    ot10Minutes: 0,
    otCompOffMinutes: 0,
    shiftCardCount: 1,
    workingCardCount: 0.45,
    leavePaidCardCount: 0,
    leaveUnpaidCardCount: 0,
    leaveSocialInsuranceCardCount: 0,
    missionCardCount: 0,
    absentCardCount: 0.5,
    holidayCardCount: 0,
    recognizedCardCount: 0.5,
    calculationStatus: 'MissingOut',
    debugNote: null,
    hasOverlapConflict: false,
    hasOutOfZoneLog: true,
    hasOverride: true,
    calculatedAtUtc: '2026-12-05T02:00:00Z',
    rowVersionBase64: 'rv',
    employeeCode: 'NV001',
    employeeName: 'Nguyễn Văn A',
    legalEntityName: 'SHD Việt Nam',
    orgUnitName: 'Phòng Kế toán',
  },
  effective: {
    workingMinutes: 215,
    nonOtMinutes: 215,
    leaveMinutes: 0,
    paidLeaveMinutes: 0,
    unpaidLeaveMinutes: 0,
    socialInsuranceLeaveMinutes: 0,
    missionMinutes: 0,
    absentMinutes: 265,
    nightMinutes: 0,
    nightNonOtMinutes: 0,
    calculatedLateMinutes: 15,
    calculatedEarlyMinutes: 0,
    ot1Minutes: 0,
    ot2Minutes: 0,
    ot3Minutes: 0,
    ot4Minutes: 0,
    ot5Minutes: 0,
    ot6Minutes: 0,
    ot7Minutes: 0,
    ot8Minutes: 0,
    ot9Minutes: 0,
    ot10Minutes: 0,
    totalOtMinutes: 0,
    otCompOffMinutes: 0,
    workingCardCount: 0.5,
    leavePaidCardCount: 0,
    leaveUnpaidCardCount: 0,
    leaveSocialInsuranceCardCount: 0,
    missionCardCount: 0,
    absentCardCount: 0.5,
    holidayCardCount: 0,
    recognizedCardCount: 0.5,
  },
  overrides: [
    { id: 'o1', fieldName: 'WorkingCardCount', overrideValue: 0.5, reason: 'HR xác nhận làm nửa ngày', createdByUserId: 'u1', createdByName: 'Trần HR', createdAtUtc: '2026-12-05T02:00:00Z' },
  ],
  debug: null,
};

const DEBUG_DETAIL: TaTimecardDayDetail = {
  ...DETAIL,
  debug: {
    debugNote: 'DefaultLogRule; thiếu log ra',
    run: {
      id: 'run-1',
      trigger: 'Manual',
      status: 'Succeeded',
      fromDate: '2026-12-01T00:00:00',
      toDate: '2026-12-05T00:00:00',
      employeeCount: 1,
      dayRowCount: 5,
      startedAtUtc: '2026-12-05T02:00:00Z',
      finishedAtUtc: '2026-12-05T02:00:01Z',
      durationMs: 900,
      requestedByUserId: 'u1',
      requestedByName: 'Trần HR',
    },
  },
};

const calcRun = (over: Partial<TaCalcRun> = {}): TaCalcRun => ({
  id: 'run2',
  trigger: 'Manual',
  legalEntityId: 'le1',
  fromDate: '2026-12-02T00:00:00',
  toDate: '2026-12-02T00:00:00',
  employeeCount: 1,
  dayRowCount: 1,
  status: 'Succeeded',
  startedAtUtc: '2026-12-05T02:00:00Z',
  finishedAtUtc: '2026-12-05T02:00:01Z',
  durationMs: 900,
  ...over,
});

const signIn = (permissions: string[]) =>
  useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions, roles: [] } as never });

const wrap = (url = '/ta/timecards') =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {/* MainLayout bọc TooltipProvider cho toàn ứng dụng — nút phân trang (IconButton) cần nó. */}
      <TooltipProvider>
        <MemoryRouter initialEntries={[url]}>
          <TaTimecardPage />
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );

const lastQuery = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls[spy.mock.calls.length - 1][0];
const cell = (employeeId: string, date: string) => screen.getByTestId(`ta-timecard-cell-${employeeId}-${date}`);
const OPEN_DAY_URL = '/ta/timecards?emp=e1&day=2026-12-02';

describe('TaTimecardPage — lưới bảng công tháng', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    // Chỉ giả lập đồng hồ ngày (Date); setTimeout / waitFor vẫn chạy thật.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TODAY);
    signIn(['ta.timecard.view', 'ta.timecard.manage']);
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as never);
    vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([] as never);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('mặc định xem tháng hiện tại, trang 1, 25 nhân viên, chưa sắp xếp', async () => {
    const getGrid = vi.spyOn(taTimecardService, 'getGrid').mockResolvedValue(paged(ROWS));
    wrap();

    expect(screen.getByRole('heading', { level: 1, name: 'Bảng công' })).toBeInTheDocument();
    await waitFor(() =>
      expect(getGrid).toHaveBeenCalledWith({
        legalEntityId: undefined,
        orgUnitId: undefined,
        searchTerm: undefined,
        fromDate: '2026-12-01',
        toDate: '2026-12-31',
        sortBy: undefined,
        sortOrder: undefined,
        pageNumber: 1,
        pageSize: 25,
      })
    );
    expect(screen.getByTestId('ta-timecard-period')).toHaveTextContent('Tháng 12/2026');
    expect(screen.getByRole('button', { name: 'Tháng này' })).toBeDisabled();
  });

  it('đang tải lần đầu: khung xương cùng cấu trúc cột', async () => {
    vi.spyOn(taTimecardService, 'getGrid').mockImplementation(() => new Promise(() => {}));
    wrap();
    expect(await screen.findByTestId('ta-timecard-skeleton')).toBeInTheDocument();
    expect(screen.getByTestId('ta-timecard-head-2026-12-31')).toBeInTheDocument();
  });

  it('mỗi nhân viên một dòng có thẻ tên chuẩn, mỗi ngày một cột, ô hiện ký hiệu theo giá trị hiệu lực', async () => {
    vi.spyOn(taTimecardService, 'getGrid').mockResolvedValue(paged(ROWS));
    wrap();

    const table = await screen.findByTestId('ta-timecard-table');
    expect(table).toHaveAttribute('aria-label', 'Bảng công tháng 12/2026');
    // 31 cột ngày của tháng 12
    expect(screen.getByTestId('ta-timecard-head-2026-12-01')).toBeInTheDocument();
    expect(screen.getByTestId('ta-timecard-head-2026-12-31')).toBeInTheDocument();
    expect(screen.getByTestId('ta-timecard-head-2026-12-05')).toHaveAttribute('data-today', 'true');
    expect(screen.getByTestId('ta-timecard-head-2026-12-04')).toHaveAttribute('data-holiday', 'true');
    // Nhân viên hiện bằng EmployeeNameTag: tên + mã + nút liên hệ nhanh
    const rowA = screen.getByTestId('ta-timecard-row-e1');
    expect(within(rowA).getByText('Nguyễn Văn A')).toBeInTheDocument();
    expect(within(rowA).getByText('NV001')).toBeInTheDocument();
    expect(within(rowA).getByRole('button', { name: 'Liên hệ nhanh với Nguyễn Văn A' })).toBeInTheDocument();
    expect(within(rowA).getByText('Phòng Kế toán')).toBeInTheDocument();
    // Ký hiệu trong ô
    expect(cell('e1', '2026-12-01')).toHaveTextContent('1');
    expect(cell('e1', '2026-12-01')).toHaveAttribute('data-kind', 'Work');
    expect(cell('e1', '2026-12-02')).toHaveTextContent('TR');
    expect(cell('e1', '2026-12-02')).toHaveAttribute('data-kind', 'Issue');
    expect(cell('e1', '2026-12-04')).toHaveTextContent('L');
    expect(cell('e1', '2026-12-04')).toHaveAttribute('data-kind', 'Holiday');
    expect(cell('e1', '2026-12-05')).toHaveAttribute('data-kind', 'NotCalculated');
    expect(cell('e2', '2026-12-01')).toHaveAttribute('data-kind', 'NotCalculated');
    // Dấu sửa tay, trễ / sớm, OT
    expect(screen.getByTestId('ta-timecard-override-e1-2026-12-02')).toBeInTheDocument();
    expect(screen.queryByTestId('ta-timecard-override-e1-2026-12-01')).toBeNull();
    expect(cell('e1', '2026-12-02').querySelector('[data-mark="late-early"]')).not.toBeNull();
    expect(cell('e1', '2026-12-03').querySelector('[data-mark="ot"]')).not.toBeNull();
    expect(cell('e1', '2026-12-01').querySelector('[data-mark]')).toBeNull();
  });

  it('kiểu Excel: chữ cột, số dòng và tooltip "D2: tiêu đề / Giá trị: …" như lưới dùng chung', async () => {
    vi.spyOn(taTimecardService, 'getGrid').mockResolvedValue(paged(ROWS));
    wrap();
    await screen.findByTestId('ta-timecard-table');

    // Tiêu đề: A = nhân viên, B = ngày 01, AF = ngày 31, AG… = các cột tổng
    expect(screen.getByTestId('ta-timecard-head-2026-12-01')).toHaveAttribute('title', 'B: Thứ 3, 01/12/2026\nChỉ xem');
    expect(screen.getByTestId('ta-timecard-head-2026-12-04').getAttribute('title')).toBe('E: Thứ 6, 04/12/2026\nNgày lễ: Nghỉ lễ công ty\nChỉ xem');
    expect(within(screen.getByTestId('ta-timecard-head-2026-12-31')).getByText('AF')).toBeInTheDocument();
    expect(screen.getByTestId('ta-timecard-total-head-working').getAttribute('title')).toContain('AG: Công làm việc');
    expect(screen.getByTestId('ta-timecard-total-head-recognized').getAttribute('title')).toContain('AP: Công được hưởng');
    // Số dòng
    expect(within(screen.getByTestId('ta-timecard-row-e1')).getByTitle('Dòng 1')).toHaveTextContent('1');
    expect(within(screen.getByTestId('ta-timecard-row-e2')).getByTitle('Dòng 2')).toHaveTextContent('2');
    // Ô dữ liệu
    expect(cell('e1', '2026-12-02').getAttribute('title')).toBe(
      [
        'C1: Thứ 4, 02/12/2026',
        'Giá trị: Công hưởng 0,5 · làm 0,5 · vắng 0,5 · trễ 0:15',
        'Ca Hành chính · vào 08:12',
        'Trạng thái: Thiếu giờ ra',
        'Có giá trị sửa tay',
        'Bấm để xem chi tiết',
      ].join('\n')
    );
    expect(cell('e2', '2026-12-01').getAttribute('title')).toBe('B2: Thứ 3, 01/12/2026\nGiá trị: Chưa tính công\nBấm để xem chi tiết');
    expect(screen.getByTestId('ta-timecard-total-recognized-e1').getAttribute('title')).toBe(
      'AP1: Công được hưởng\nGiá trị: 3,5\nCông làm + phép có lương + công tác + công lễ'
    );
  });

  it('tổng theo nhân viên: công lễ có cột riêng, OT theo giờ:phút, công được hưởng ở cột cuối', async () => {
    vi.spyOn(taTimecardService, 'getGrid').mockResolvedValue(paged(ROWS));
    wrap();
    await screen.findByTestId('ta-timecard-table');

    expect(screen.getByTestId('ta-timecard-total-head-holiday')).toHaveTextContent('Lễ');
    expect(screen.getByTestId('ta-timecard-total-working-e1')).toHaveTextContent('2,5');
    expect(screen.getByTestId('ta-timecard-total-holiday-e1')).toHaveTextContent('1');
    expect(screen.getByTestId('ta-timecard-total-absent-e1')).toHaveTextContent('0,5');
    expect(screen.getByTestId('ta-timecard-total-lateEarly-e1')).toHaveTextContent('0:15');
    expect(screen.getByTestId('ta-timecard-total-ot-e1')).toHaveTextContent('1:30');
    expect(screen.getByTestId('ta-timecard-total-recognized-e1')).toHaveTextContent('3,5');
    expect(screen.getByTestId('ta-timecard-total-recognized-e2')).toHaveTextContent('0');
    expect(screen.getByTestId('ta-timecard-total-ot-e2')).toHaveTextContent('—');
  });

  it('bộ lọc, trang và sắp xếp trên URL được gửi lên server; chip đang lọc nằm cùng hàng thanh công cụ', async () => {
    const getGrid = vi.spyOn(taTimecardService, 'getGrid').mockResolvedValue(paged(ROWS, { page: 2, pageSize: 50, totalItems: 120, totalPages: 3 }));
    wrap('/ta/timecards?month=2026-11&le=le1&ou=ou1&q=nguyen&page=2&size=50&sort=code&dir=desc');

    await waitFor(() =>
      expect(getGrid).toHaveBeenCalledWith({
        legalEntityId: 'le1',
        orgUnitId: 'ou1',
        searchTerm: 'nguyen',
        fromDate: '2026-11-01',
        toDate: '2026-11-30',
        sortBy: 'EmployeeCode',
        sortOrder: 'DESC',
        pageNumber: 2,
        pageSize: 50,
      })
    );
    expect(screen.getByTestId('ta-timecard-period')).toHaveTextContent('Tháng 11/2026');
    const toolbar = screen.getByRole('toolbar', { name: 'Điều khiển bảng công' });
    expect(await within(toolbar).findByText('Pháp nhân: SHD Việt Nam')).toBeInTheDocument();
    expect(within(toolbar).getByText('Từ khoá: nguyen')).toBeInTheDocument();
    expect(await screen.findByTestId('ta-timecard-head-2026-11-30')).toBeInTheDocument();
    expect(screen.queryByTestId('ta-timecard-head-2026-12-01')).toBeNull();
  });

  it('giá trị sắp xếp lạ trên URL không được gửi lên server', async () => {
    const getGrid = vi.spyOn(taTimecardService, 'getGrid').mockResolvedValue(paged(ROWS));
    wrap('/ta/timecards?sort=totalRecognized&dir=desc');
    await screen.findByTestId('ta-timecard-table');
    expect(lastQuery(getGrid)).toMatchObject({ sortBy: undefined, sortOrder: undefined });
  });

  it('bấm tiêu đề để sắp xếp phía server: tăng dần → giảm dần → bỏ sắp xếp', async () => {
    const getGrid = vi.spyOn(taTimecardService, 'getGrid').mockResolvedValue(paged(ROWS));
    wrap();
    await screen.findByTestId('ta-timecard-table');

    fireEvent.click(screen.getByRole('button', { name: 'Sắp xếp theo tên nhân viên (chưa sắp xếp)' }));
    await waitFor(() => expect(lastQuery(getGrid)).toMatchObject({ sortBy: 'EmployeeName', sortOrder: 'ASC' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sắp xếp theo tên nhân viên (đang tăng dần)' }));
    await waitFor(() => expect(lastQuery(getGrid)).toMatchObject({ sortBy: 'EmployeeName', sortOrder: 'DESC' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sắp xếp theo tên nhân viên (đang giảm dần)' }));
    await waitFor(() => expect(lastQuery(getGrid)).toMatchObject({ sortBy: undefined, sortOrder: undefined }));
  });

  it('đổi tháng: gọi lại API với khoảng ngày của tháng mới', async () => {
    const getGrid = vi.spyOn(taTimecardService, 'getGrid').mockResolvedValue(paged(ROWS));
    wrap();
    await screen.findByTestId('ta-timecard-table');

    fireEvent.click(screen.getByRole('button', { name: 'Tháng trước' }));
    await waitFor(() => expect(lastQuery(getGrid)).toMatchObject({ fromDate: '2026-11-01', toDate: '2026-11-30', pageNumber: 1 }));
    expect(screen.getByTestId('ta-timecard-period')).toHaveTextContent('Tháng 11/2026');
    fireEvent.click(screen.getByRole('button', { name: 'Tháng này' }));
    await waitFor(() => expect(lastQuery(getGrid)).toMatchObject({ fromDate: '2026-12-01', toDate: '2026-12-31' }));
  });

  it('không có nhân viên: trạng thái trống; đang lọc thì có nút "Xoá bộ lọc"', async () => {
    const getGrid = vi.spyOn(taTimecardService, 'getGrid').mockResolvedValue(paged([]));
    wrap('/ta/timecards?q=khongco');

    expect(await screen.findByText('Không có nhân viên khớp bộ lọc')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xoá bộ lọc' }));
    expect(await screen.findByText('Không có nhân viên nào trong tháng này')).toBeInTheDocument();
    expect(lastQuery(getGrid)).toMatchObject({ searchTerm: undefined });
    expect(screen.getByRole('button', { name: /Tải lại/ })).toBeInTheDocument();
  });

  it('lỗi tải: hiện thông điệp, mã tra cứu và "Thử lại" gọi lại API', async () => {
    const getGrid = vi
      .spyOn(taTimecardService, 'getGrid')
      .mockRejectedValueOnce(Object.assign(new Error('Máy chủ đang bận'), { status: 500, traceId: 'trace-abc' }))
      .mockResolvedValue(paged(ROWS));
    wrap();

    expect(await screen.findByText('Không tải được bảng công')).toBeInTheDocument();
    expect(screen.getByText('Máy chủ đang bận')).toBeInTheDocument();
    expect(screen.getByText('trace-abc')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/ }));
    expect(await screen.findByTestId('ta-timecard-table')).toBeInTheDocument();
    expect(getGrid).toHaveBeenCalledTimes(2);
  });

  it('403 khi tải: báo rõ không có quyền, không có nút thử lại', async () => {
    vi.spyOn(taTimecardService, 'getGrid').mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403 }));
    wrap();

    expect(await screen.findByText('Bạn không có quyền xem nội dung này')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thử lại/ })).toBeNull();
  });
});

describe('TaTimecardPage — ngăn chi tiết ngày', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TODAY);
    signIn(['ta.timecard.view', 'ta.timecard.manage']);
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as never);
    vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([] as never);
    vi.spyOn(taTimecardService, 'getGrid').mockResolvedValue(paged(ROWS));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('bấm một ô đã tính: mở ngăn kéo, gọi API chi tiết (không debug) và hiện giá trị hiệu lực cạnh giá trị bộ tính công', async () => {
    const getDay = vi.spyOn(taTimecardService, 'getDay').mockResolvedValue(DETAIL);
    wrap();
    await screen.findByTestId('ta-timecard-table');

    fireEvent.click(cell('e1', '2026-12-02'));

    const drawer = await screen.findByTestId('ta-timecard-day-drawer');
    await waitFor(() => expect(getDay).toHaveBeenCalledWith('e1', '2026-12-02', false));
    expect(screen.getByText('Thứ 4, 02/12/2026')).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: 'Liên hệ nhanh với Nguyễn Văn A' })).toBeInTheDocument();
    // Trạng thái có màu ngữ nghĩa + cờ cảnh báo
    expect(await within(drawer).findByText('Thiếu giờ ra')).toBeInTheDocument();
    expect(within(drawer).getByText('Có log ngoài vị trí chấm công')).toBeInTheDocument();
    expect(within(drawer).getByText('1 giá trị sửa tay')).toBeInTheDocument();
    expect(within(drawer).getByText('08:12 → ?')).toBeInTheDocument();
    // Dòng có sửa tay: hiệu lực 0,5 — bộ tính công 0,45 — lý do + người sửa
    const working = within(drawer).getByTestId('ta-timecard-value-WorkingCardCount');
    expect(within(working).getByText('0,5')).toBeInTheDocument();
    expect(within(working).getByText('0,45')).toBeInTheDocument();
    expect(within(working).getByText('HR xác nhận làm nửa ngày')).toBeInTheDocument();
    expect(within(working).getByText('Trần HR')).toBeInTheDocument();
    // Dòng không sửa tay: hai cột bằng nhau
    const late = within(drawer).getByTestId('ta-timecard-value-CalculatedLateMinutes');
    expect(within(late).getAllByText('0:15')).toHaveLength(2);
    expect(cell('e1', '2026-12-02')).toHaveAttribute('aria-expanded', 'true');
  });

  it('ngày miễn chấm công (Exempt): ô hiện số công với loại riêng, không tính là ngày cần xử lý; ngăn kéo có nhãn "Miễn chấm công"', async () => {
    const exemptRow = gridRow({
      employeeId: 'e3',
      employeeCode: 'NV003',
      employeeName: 'Lê Văn C',
      dayCount: 1,
      totalWorkingCardCount: 1,
      totalRecognizedCardCount: 1,
      days: [day('2026-12-01', { calculationStatus: 'Exempt', firstIn: null, lastOut: null })],
    });
    vi.mocked(taTimecardService.getGrid).mockResolvedValue(paged([exemptRow]));
    vi.spyOn(taTimecardService, 'getDay').mockResolvedValue({
      ...DETAIL,
      day: { ...DETAIL.day, id: 'd-ex', employeeId: 'e3', workDate: '2026-12-01T00:00:00', calculationStatus: 'Exempt', hasOutOfZoneLog: false, firstIn: null, lastOut: null, logPairsJson: null },
      overrides: [],
    });
    wrap();
    await screen.findByTestId('ta-timecard-table');

    const exemptCell = cell('e3', '2026-12-01');
    expect(exemptCell).toHaveAttribute('data-kind', 'Exempt');
    expect(exemptCell).toHaveTextContent('1');
    expect(exemptCell.getAttribute('title')).toContain('Trạng thái: Miễn chấm công');
    expect(within(screen.getByTestId('ta-timecard-legend')).getByText('Miễn chấm công')).toBeInTheDocument();

    fireEvent.click(exemptCell);
    const drawer = await screen.findByTestId('ta-timecard-day-drawer');
    const badge = await within(drawer).findByText('Miễn chấm công');
    // StatusBadge tông "info" (xanh dương) — không phải đỏ / hổ phách của trạng thái cần xử lý.
    expect(badge.closest('[class*="bg-"]')?.className).toMatch(/blue|sky/);
    expect(within(drawer).queryByText('Thiếu giờ ra')).toBeNull();
  });

  it('ô đang mở nằm trên URL: tải lại trang vẫn mở đúng ngăn kéo', async () => {
    const getDay = vi.spyOn(taTimecardService, 'getDay').mockResolvedValue(DETAIL);
    wrap(OPEN_DAY_URL);

    expect(await screen.findByTestId('ta-timecard-day-drawer')).toBeInTheDocument();
    await waitFor(() => expect(getDay).toHaveBeenCalledWith('e1', '2026-12-02', false));
  });

  it('có ta.timecard.manage: có tab Debug — mở tab mới gọi API debug và hiện ghi chú + lượt tính', async () => {
    const getDay = vi.spyOn(taTimecardService, 'getDay').mockImplementation(async (_e, _d, debug) => (debug ? DEBUG_DETAIL : DETAIL));
    wrap(OPEN_DAY_URL);
    const drawer = await screen.findByTestId('ta-timecard-day-drawer');
    await within(drawer).findByTestId('ta-timecard-day-values');
    expect(getDay).not.toHaveBeenCalledWith('e1', '2026-12-02', true);

    fireEvent.click(within(drawer).getByRole('tab', { name: /Debug/ }));

    const debug = await within(drawer).findByTestId('ta-timecard-debug');
    expect(getDay).toHaveBeenCalledWith('e1', '2026-12-02', true);
    expect(within(debug).getByText('DefaultLogRule; thiếu log ra')).toBeInTheDocument();
    expect(within(debug).getByText('HR bấm tính lại')).toBeInTheDocument();
    expect(within(debug).getByText('Thành công')).toBeInTheDocument();
    expect(within(debug).getByText('run-1')).toBeInTheDocument();
    expect(within(debug).getByText('900 ms')).toBeInTheDocument();
  });

  it('không có ta.timecard.manage: KHÔNG có tab Debug, không có nút tính lại, không gọi API debug', async () => {
    signIn(['ta.timecard.view']);
    const getDay = vi.spyOn(taTimecardService, 'getDay').mockResolvedValue(DETAIL);
    wrap(OPEN_DAY_URL);
    const drawer = await screen.findByTestId('ta-timecard-day-drawer');
    await within(drawer).findByTestId('ta-timecard-day-values');

    expect(within(drawer).getByRole('tab', { name: 'Ngày' })).toBeInTheDocument();
    expect(within(drawer).getByRole('tab', { name: 'Cả kỳ' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Debug/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Tính lại/ })).toBeNull();
    expect(getDay).not.toHaveBeenCalledWith('e1', '2026-12-02', true);
  });

  it('máy chủ từ chối lời gọi debug (403): tab Debug báo không có quyền', async () => {
    vi.spyOn(taTimecardService, 'getDay').mockImplementation(async (_e, _d, debug) => {
      if (debug) throw Object.assign(new Error('Forbidden'), { status: 403, code: 'FORBIDDEN' });
      return DETAIL;
    });
    wrap(OPEN_DAY_URL);
    const drawer = await screen.findByTestId('ta-timecard-day-drawer');
    await within(drawer).findByTestId('ta-timecard-day-values');

    fireEvent.click(within(drawer).getByRole('tab', { name: /Debug/ }));

    expect(await within(drawer).findByText('Bạn không có quyền xem nội dung này')).toBeInTheDocument();
    expect(within(drawer).queryByTestId('ta-timecard-debug')).toBeNull();
  });

  it('ô chưa tính: không gọi API chi tiết, hiện trạng thái trống kèm nút tính công; bấm thì tính đúng ngày đó', async () => {
    const getDay = vi.spyOn(taTimecardService, 'getDay').mockResolvedValue(DETAIL);
    const recalculate = vi.spyOn(taTimecardService, 'recalculate').mockResolvedValue(calcRun({ dayRowCount: 1 }));
    const success = vi.spyOn(toast, 'success');
    wrap();
    await screen.findByTestId('ta-timecard-table');

    fireEvent.click(cell('e2', '2026-12-01'));

    const drawer = await screen.findByTestId('ta-timecard-day-drawer');
    expect(await within(drawer).findByText('Ngày này chưa có kết quả tính công')).toBeInTheDocument();
    expect(getDay).not.toHaveBeenCalled();
    fireEvent.click(within(drawer).getByRole('button', { name: 'Tính công ngày này' }));
    await waitFor(() => expect(recalculate).toHaveBeenCalledWith({ legalEntityId: null, employeeIds: ['e2'], fromDate: '2026-12-01', toDate: '2026-12-01' }));
    await waitFor(() => expect(success).toHaveBeenCalledWith('Đã tính lại 1 ngày công.'));
  });

  it('"Tính lại ngày này" tính lại một ngày rồi tải lại lưới và chi tiết; "Tính lại cả kỳ" dùng khoảng của tháng đang xem', async () => {
    const getGrid = vi.mocked(taTimecardService.getGrid);
    const getDay = vi.spyOn(taTimecardService, 'getDay').mockResolvedValue(DETAIL);
    const recalculate = vi.spyOn(taTimecardService, 'recalculate').mockResolvedValue(calcRun());
    wrap(OPEN_DAY_URL);
    await screen.findByTestId('ta-timecard-day-values');
    const gridCalls = getGrid.mock.calls.length;
    const dayCalls = getDay.mock.calls.length;

    fireEvent.click(screen.getByRole('button', { name: 'Tính lại ngày này' }));
    await waitFor(() => expect(recalculate).toHaveBeenCalledWith({ legalEntityId: null, employeeIds: ['e1'], fromDate: '2026-12-02', toDate: '2026-12-02' }));
    await waitFor(() => expect(getGrid.mock.calls.length).toBeGreaterThan(gridCalls));
    await waitFor(() => expect(getDay.mock.calls.length).toBeGreaterThan(dayCalls));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Tính lại cả kỳ' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Tính lại cả kỳ' }));
    await waitFor(() => expect(recalculate).toHaveBeenLastCalledWith({ legalEntityId: null, employeeIds: ['e1'], fromDate: '2026-12-01', toDate: '2026-12-31' }));
  });

  it('409 khi tính lại: cảnh báo xung đột kèm nút tải lại dữ liệu mới nhất, ngăn kéo vẫn giữ dữ liệu đang xem', async () => {
    const getDay = vi.spyOn(taTimecardService, 'getDay').mockResolvedValue(DETAIL);
    vi.spyOn(taTimecardService, 'recalculate').mockRejectedValue(
      Object.assign(new Error('Bảng công vừa được người khác tính lại.'), { status: 409, code: 'CONCURRENCY_CONFLICT' })
    );
    wrap(OPEN_DAY_URL);
    const drawer = await screen.findByTestId('ta-timecard-day-drawer');
    await within(drawer).findByTestId('ta-timecard-day-values');

    fireEvent.click(screen.getByRole('button', { name: 'Tính lại ngày này' }));
    const banner = await within(drawer).findByRole('alert');
    expect(banner).toHaveTextContent('Bảng công vừa được người khác tính lại.');
    expect(within(drawer).getByTestId('ta-timecard-day-values')).toBeInTheDocument();

    const before = getDay.mock.calls.length;
    fireEvent.click(within(banner).getByRole('button', { name: /Tải lại mới nhất/ }));
    await waitFor(() => expect(getDay.mock.calls.length).toBeGreaterThan(before));
    await waitFor(() => expect(within(drawer).queryByRole('alert')).toBeNull());
  });

  it('lỗi tải chi tiết: báo lỗi kèm "Thử lại"', async () => {
    const getDay = vi
      .spyOn(taTimecardService, 'getDay')
      .mockRejectedValueOnce(Object.assign(new Error('Máy chủ đang bận'), { status: 500, traceId: 'trace-day' }))
      .mockResolvedValue(DETAIL);
    wrap(OPEN_DAY_URL);
    const drawer = await screen.findByTestId('ta-timecard-day-drawer');

    expect(await within(drawer).findByText('Không tải được chi tiết ngày công')).toBeInTheDocument();
    expect(within(drawer).getByText('trace-day')).toBeInTheDocument();
    fireEvent.click(within(drawer).getByRole('button', { name: /Thử lại/ }));
    expect(await within(drawer).findByTestId('ta-timecard-day-values')).toBeInTheDocument();
    expect(getDay).toHaveBeenCalledTimes(2);
  });

  it('tab "Cả kỳ": gọi API ngày công của nhân viên theo khoảng của tháng đang xem', async () => {
    vi.spyOn(taTimecardService, 'getDay').mockResolvedValue(DETAIL);
    const getDays = vi.spyOn(taTimecardService, 'getDays').mockResolvedValue([DETAIL.day]);
    wrap(OPEN_DAY_URL);
    const drawer = await screen.findByTestId('ta-timecard-day-drawer');
    expect(getDays).not.toHaveBeenCalled();

    fireEvent.click(within(drawer).getByRole('tab', { name: 'Cả kỳ' }));

    await waitFor(() => expect(getDays).toHaveBeenCalledWith('e1', '2026-12-01', '2026-12-31'));
    expect(await within(drawer).findByText('02/12/2026')).toBeInTheDocument();
  });
});

describe('TaTimecardPage — sửa tay ngày công (T32)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TODAY);
    signIn(['ta.timecard.view', 'ta.timecard.edit']);
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as never);
    vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([] as never);
    vi.spyOn(taTimecardService, 'getGrid').mockResolvedValue(paged(ROWS));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const openDay = async () => {
    const drawer = await screen.findByTestId('ta-timecard-day-drawer');
    await within(drawer).findByTestId('ta-timecard-day-values');
    return drawer;
  };

  const overrideForm = () => screen.findByTestId('ta-timecard-override-form');

  it('không có ta.timecard.edit: không có nút sửa tay / gỡ sửa tay, vẫn thấy ai sửa, lúc nào, lý do', async () => {
    signIn(['ta.timecard.view', 'ta.timecard.manage']);
    vi.spyOn(taTimecardService, 'getDay').mockResolvedValue(DETAIL);
    wrap(OPEN_DAY_URL);
    const drawer = await openDay();

    expect(within(drawer).queryByRole('button', { name: /^Sửa tay / })).toBeNull();
    expect(within(drawer).queryByRole('button', { name: /^Gỡ sửa tay / })).toBeNull();
    const working = within(drawer).getByTestId('ta-timecard-value-WorkingCardCount');
    expect(within(working).getByText('HR xác nhận làm nửa ngày')).toBeInTheDocument();
    expect(within(working).getByText('Trần HR')).toBeInTheDocument();
    expect(within(working).getByText('05/12/2026 09:00')).toBeInTheDocument();
  });

  it('có ta.timecard.edit: mỗi chỉ số có nút "Sửa tay", trừ tổng OT; dòng đang sửa tay có thêm "Gỡ sửa tay"', async () => {
    vi.spyOn(taTimecardService, 'getDay').mockResolvedValue(DETAIL);
    wrap(OPEN_DAY_URL);
    const drawer = await openDay();

    expect(within(drawer).getByRole('button', { name: 'Sửa tay Công làm việc' })).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: 'Gỡ sửa tay Công làm việc' })).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: 'Sửa tay Đi trễ (tính công)' })).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Gỡ sửa tay Đi trễ (tính công)' })).toBeNull();
    expect(within(drawer).queryByRole('button', { name: /Sửa tay Tổng OT/ })).toBeNull();
  });

  it('sửa tay: điền sẵn giá trị hiệu lực, bắt buộc lý do, gửi tên cột + giá trị + lý do + phiên bản ngày rồi tải lại chi tiết', async () => {
    const getDay = vi.spyOn(taTimecardService, 'getDay').mockResolvedValue(DETAIL);
    const setOverride = vi.spyOn(taTimecardService, 'setOverride').mockResolvedValue({ timecardDayId: 'd-2026-12-02', overrideId: 'o2' });
    wrap(OPEN_DAY_URL);
    const drawer = await openDay();

    fireEvent.click(within(drawer).getByRole('button', { name: 'Sửa tay Đi trễ (tính công)' }));
    const form = await overrideForm();
    expect(screen.getByText('Sửa tay: Đi trễ (tính công)')).toBeInTheDocument();
    const value = within(form).getByLabelText(/Giá trị mới/);
    expect(value).toHaveValue('0:15');

    fireEvent.change(value, { target: { value: '0:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu sửa tay' }));
    expect(await within(form).findByText('Phải nhập lý do sửa tay.')).toBeInTheDocument();
    expect(setOverride).not.toHaveBeenCalled();

    fireEvent.change(within(form).getByLabelText(/Lý do/), { target: { value: '  Kẹt xe có xác nhận  ' } });
    const before = getDay.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Lưu sửa tay' }));

    await waitFor(() =>
      expect(setOverride).toHaveBeenCalledWith('d-2026-12-02', {
        fieldName: 'CalculatedLateMinutes',
        value: 0,
        reason: 'Kẹt xe có xác nhận',
        rowVersionBase64: 'rv',
      })
    );
    await waitFor(() => expect(getDay.mock.calls.length).toBeGreaterThan(before));
    await waitFor(() => expect(screen.queryByTestId('ta-timecard-override-form')).toBeNull());
  });

  it('giá trị sai định dạng: báo lỗi ngay ở ô nhập, không gọi máy chủ', async () => {
    vi.spyOn(taTimecardService, 'getDay').mockResolvedValue(DETAIL);
    const setOverride = vi.spyOn(taTimecardService, 'setOverride');
    wrap(OPEN_DAY_URL);
    const drawer = await openDay();

    fireEvent.click(within(drawer).getByRole('button', { name: 'Sửa tay Công làm việc' }));
    const form = await overrideForm();
    expect(within(form).getByLabelText(/Giá trị mới/)).toHaveValue('0,5');
    fireEvent.change(within(form).getByLabelText(/Giá trị mới/), { target: { value: '0,1234' } });
    fireEvent.change(within(form).getByLabelText(/Lý do/), { target: { value: 'Sai công' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu sửa tay' }));

    expect(await within(form).findByText(/tối đa 3 chữ số thập phân/)).toBeInTheDocument();
    expect(setOverride).not.toHaveBeenCalled();
  });

  it('409 khi lưu: hộp thoại giữ mở, báo xung đột kèm "Tải lại mới nhất"; tải lại xong lưu với phiên bản mới', async () => {
    const getDay = vi.spyOn(taTimecardService, 'getDay').mockResolvedValue(DETAIL);
    const setOverride = vi
      .spyOn(taTimecardService, 'setOverride')
      .mockRejectedValueOnce(Object.assign(new Error('Ngày công đã bị người khác thay đổi.'), { status: 409, code: 'CONCURRENCY_CONFLICT' }))
      .mockResolvedValue({ timecardDayId: 'd-2026-12-02', overrideId: 'o2' });
    wrap(OPEN_DAY_URL);
    const drawer = await openDay();

    fireEvent.click(within(drawer).getByRole('button', { name: 'Sửa tay Công làm việc' }));
    const form = await overrideForm();
    fireEvent.change(within(form).getByLabelText(/Giá trị mới/), { target: { value: '1' } });
    fireEvent.change(within(form).getByLabelText(/Lý do/), { target: { value: 'Đi làm đủ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu sửa tay' }));

    const banner = await within(form).findByRole('alert');
    expect(banner).toHaveTextContent('Ngày công đã bị người khác thay đổi.');
    getDay.mockResolvedValue({ ...DETAIL, day: { ...DETAIL.day, rowVersionBase64: 'rv2' } });
    fireEvent.click(within(banner).getByRole('button', { name: /Tải lại mới nhất/ }));
    await waitFor(() => expect(within(form).queryByRole('alert')).toBeNull());

    expect(within(form).getByLabelText(/Lý do/)).toHaveValue('Đi làm đủ');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu sửa tay' }));
    await waitFor(() => expect(setOverride).toHaveBeenLastCalledWith('d-2026-12-02', expect.objectContaining({ value: 1, rowVersionBase64: 'rv2' })));
  });

  it('403 khi lưu (không có quyền tại pháp nhân của ngày): báo rõ không có quyền trong hộp thoại', async () => {
    vi.spyOn(taTimecardService, 'getDay').mockResolvedValue(DETAIL);
    vi.spyOn(taTimecardService, 'setOverride').mockRejectedValue(
      Object.assign(new Error('Bạn không có quyền sửa tay bảng công của pháp nhân này.'), { status: 403, code: 'FORBIDDEN' })
    );
    wrap(OPEN_DAY_URL);
    const drawer = await openDay();

    fireEvent.click(within(drawer).getByRole('button', { name: 'Sửa tay Công làm việc' }));
    const form = await overrideForm();
    fireEvent.change(within(form).getByLabelText(/Lý do/), { target: { value: 'Đi làm đủ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu sửa tay' }));

    expect(await within(form).findByText('Bạn không có quyền thực hiện thao tác này')).toBeInTheDocument();
  });

  it('gỡ sửa tay: hộp xác nhận nút đỏ nêu giá trị bộ tính công sẽ dùng lại; xác nhận thì gọi máy chủ với phiên bản ngày', async () => {
    vi.spyOn(taTimecardService, 'getDay').mockResolvedValue(DETAIL);
    const removeOverride = vi.spyOn(taTimecardService, 'removeOverride').mockResolvedValue({ timecardDayId: 'd-2026-12-02', overrideId: null });
    wrap(OPEN_DAY_URL);
    const drawer = await openDay();

    fireEvent.click(within(drawer).getByRole('button', { name: 'Gỡ sửa tay Công làm việc' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('giá trị bộ tính công (0,45)');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Gỡ sửa tay' }));

    await waitFor(() => expect(removeOverride).toHaveBeenCalledWith('d-2026-12-02', 'WorkingCardCount', 'rv'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });
});

describe('TaTimecardPage — liên kết "Giải trình" trong ngăn ngày công (T28b)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TODAY);
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as never);
    vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([] as never);
    vi.spyOn(taTimecardService, 'getGrid').mockResolvedValue(paged(ROWS));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const openDay = async () => {
    const drawer = await screen.findByTestId('ta-timecard-day-drawer');
    await within(drawer).findByTestId('ta-timecard-day-values');
    return drawer;
  };
  const explainLink = (drawer: HTMLElement) => within(drawer).queryByRole('link', { name: /Giải trình công ngày/ });

  it('ngày thiếu giờ ra, người xem lập thay được: liên kết mở màn "Giải trình công" điền sẵn nhân viên, ngày và phía thiếu', async () => {
    signIn(['ta.timecard.view', 'ta.explanation.view', 'ta.explanation.create']);
    vi.spyOn(taTimecardService, 'getDay').mockResolvedValue(DETAIL);
    wrap(OPEN_DAY_URL);
    const drawer = await openDay();

    expect(explainLink(drawer)).toHaveAttribute('href', '/ta/explanations?new=1&newEmp=e1&newDate=2026-12-02&newMissing=Out');
  });

  it('không lập thay được (thiếu ta.explanation.create, hoặc thiếu ta.explanation.view nên không vào được màn giải trình): không có liên kết', async () => {
    vi.spyOn(taTimecardService, 'getDay').mockResolvedValue(DETAIL);

    signIn(['ta.timecard.view', 'ta.explanation.view']);
    const first = wrap(OPEN_DAY_URL);
    expect(explainLink(await openDay())).toBeNull();
    first.unmount();

    signIn(['ta.timecard.view', 'ta.explanation.create']);
    wrap(OPEN_DAY_URL);
    expect(explainLink(await openDay())).toBeNull();
  });

  it('ngày không cần giải trình (bình thường, miễn chấm công): không có liên kết', async () => {
    signIn(['ta.timecard.view', 'ta.explanation.view', 'ta.explanation.create']);
    const getDay = vi.spyOn(taTimecardService, 'getDay').mockResolvedValue({ ...DETAIL, day: { ...DETAIL.day, calculationStatus: 'Normal' } });
    const first = wrap(OPEN_DAY_URL);
    expect(explainLink(await openDay())).toBeNull();
    first.unmount();

    getDay.mockResolvedValue({ ...DETAIL, day: { ...DETAIL.day, calculationStatus: 'Exempt' } });
    wrap(OPEN_DAY_URL);
    expect(explainLink(await openDay())).toBeNull();
  });
});
