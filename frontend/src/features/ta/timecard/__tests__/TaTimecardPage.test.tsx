import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuthStore } from '@/stores/authStore';
import { employeeService } from '@/services/employeeService';
import { taTimecardService } from '../services/taTimecardService';
import type { TaCalcRun, TaTimecardDay } from '../types';
import { defaultTimecardRange } from '../utils/timecard';
import { TaTimecardPage } from '../pages/TaTimecardPage';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const day = (workDate: string, over: Partial<TaTimecardDay> = {}): TaTimecardDay => ({
  id: `d-${workDate}`,
  employeeId: 'e1',
  workDate: `${workDate}T00:00:00`,
  legalEntityId: 'le1',
  orgUnitId: 'ou1',
  branchId: null,
  periodId: null,
  dailyPatternId: 'dp1',
  shiftId: 's1',
  shiftName: 'Hành chính',
  dayType: 'Workday',
  holidayName: null,
  firstIn: `${workDate}T07:55:00`,
  lastOut: `${workDate}T17:05:00`,
  logPairsJson: null,
  requiredMinutes: 480,
  rawLogMinutes: 550,
  workingMinutes: 480,
  nonOtMinutes: 480,
  leaveMinutes: 0,
  paidLeaveMinutes: 0,
  unpaidLeaveMinutes: 0,
  socialInsuranceLeaveMinutes: 0,
  missionMinutes: 0,
  absentMinutes: 0,
  totalMinutesForCardCount: 480,
  nightMinutes: 0,
  nightNonOtMinutes: 0,
  realLateMinutes: 0,
  calculatedLateMinutes: 0,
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
  workingCardCount: 1,
  leavePaidCardCount: 0,
  leaveUnpaidCardCount: 0,
  leaveSocialInsuranceCardCount: 0,
  missionCardCount: 0,
  absentCardCount: 0,
  recognizedCardCount: 1,
  calculationStatus: null,
  debugNote: null,
  hasOverlapConflict: false,
  hasOutOfZoneLog: false,
  hasOverride: false,
  calculatedAtUtc: '2026-12-05T02:00:00Z',
  rowVersionBase64: 'rv',
  ...over,
});

const calcRun = (over: Partial<TaCalcRun> = {}): TaCalcRun => ({
  id: 'run1',
  trigger: 'Manual',
  legalEntityId: 'le1',
  fromDate: '2026-12-01T00:00:00',
  toDate: '2026-12-05T00:00:00',
  employeeCount: 1,
  dayRowCount: 5,
  status: 'Succeeded',
  startedAtUtc: '2026-12-05T02:00:00Z',
  finishedAtUtc: '2026-12-05T02:00:01Z',
  durationMs: 900,
  ...over,
});

const ROWS: TaTimecardDay[] = [
  day('2026-12-01'),
  day('2026-12-02', {
    firstIn: '2026-12-02T08:12:00',
    lastOut: null,
    workingMinutes: 215,
    absentMinutes: 265,
    realLateMinutes: 12,
    calculatedLateMinutes: 15,
    workingCardCount: 0.5,
    recognizedCardCount: 0.5,
    calculationStatus: 'MissingOut',
  }),
  day('2026-12-03', {
    shiftName: 'Ca đêm',
    firstIn: '2026-12-03T21:58:00',
    lastOut: '2026-12-04T06:02:00',
    workingMinutes: 455,
    otApprovedMinutes: 90,
    otRealMinutes: 100,
  }),
  day('2026-12-04', {
    dayType: 'Holiday',
    holidayName: 'Nghỉ lễ công ty',
    shiftId: null,
    shiftName: null,
    firstIn: null,
    lastOut: null,
    requiredMinutes: 0,
    workingMinutes: 0,
    workingCardCount: 0,
  }),
];

const URL = '/ta/timecards?emp=e1&from=2026-12-01&to=2026-12-05';
const PAYLOAD = { legalEntityId: null, employeeIds: ['e1'], fromDate: '2026-12-01', toDate: '2026-12-05' };

const signIn = (permissions: string[]) =>
  useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions, roles: [] } as never });

const wrap = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <TaTimecardPage />
      </MemoryRouter>
    </QueryClientProvider>
  );

const recalcButton = () => screen.getByRole('button', { name: 'Tính lại bảng công' });

describe('TaTimecardPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    signIn(['ta.timecard.view', 'ta.timecard.manage']);
    vi.spyOn(employeeService, 'getLookup').mockResolvedValue([
      { id: 'e1', employeeCode: 'NV001', fullName: 'Nguyễn Văn A', department: 'Kế toán' },
    ] as never);
  });

  it('chưa chọn nhân viên: trạng thái trống thứ nhất, không gọi API, "Tính lại" bị khoá và nói rõ lý do', async () => {
    const getDays = vi.spyOn(taTimecardService, 'getDays').mockResolvedValue([]);
    wrap('/ta/timecards');

    expect(screen.getByRole('heading', { level: 1, name: 'Bảng công' })).toBeInTheDocument();
    expect(await screen.findByText('Chọn nhân viên để xem bảng công')).toBeInTheDocument();
    expect(recalcButton()).toBeDisabled();
    expect(recalcButton().closest('[title]')).toHaveAttribute('title', 'Chọn nhân viên trước khi tính lại.');
    expect(getDays).not.toHaveBeenCalled();
  });

  it('khoảng ngày mặc định: từ mùng 1 tháng này tới hôm nay', async () => {
    const getDays = vi.spyOn(taTimecardService, 'getDays').mockResolvedValue([]);
    const { from, to } = defaultTimecardRange();
    wrap('/ta/timecards?emp=e1');
    await waitFor(() => expect(getDays).toHaveBeenCalledWith('e1', from, to));
  });

  it('có nhân viên và dữ liệu: mỗi ngày một dòng với giá trị đã định dạng và nhãn trạng thái', async () => {
    const getDays = vi.spyOn(taTimecardService, 'getDays').mockResolvedValue(ROWS);
    wrap(URL);

    await waitFor(() => expect(getDays).toHaveBeenCalledWith('e1', '2026-12-01', '2026-12-05'));
    // Ngày: thứ + dd/MM/yyyy
    expect(await screen.findByText('02/12/2026')).toBeInTheDocument();
    expect(screen.getByTitle('Thứ 4, 02/12/2026')).toHaveTextContent('T4');
    // Giờ vào / ra: HH:mm, ra hôm sau có dấu (+1)
    expect(screen.getByText('08:12')).toBeInTheDocument();
    expect(screen.getByText('06:02 (+1)')).toBeInTheDocument();
    // Số phút → giờ:phút; công → số thập phân kiểu Việt Nam
    expect(screen.getByText('3:35')).toBeInTheDocument();
    expect(screen.getByText('4:25')).toBeInTheDocument();
    expect(screen.getByText('7:35')).toBeInTheDocument();
    expect(screen.getAllByText('0,5').length).toBe(2);
    // Trễ: hiện số đã tính, tooltip có số thực tế
    expect(screen.getByText('0:15').closest('[title]')).toHaveAttribute('title', 'Trễ tính công 0:15 · thực tế 0:12');
    // OT duyệt, tooltip có OT thực tế
    expect(screen.getByText('1:30').closest('[title]')).toHaveAttribute('title', 'OT được duyệt 1:30 · thực tế 1:40');
    // Trạng thái: nhãn tiếng Việt có màu ngữ nghĩa
    expect(screen.getByText('Thiếu giờ ra')).toBeInTheDocument();
    expect(screen.getAllByText('Bình thường').length).toBe(3);
    // Loại ngày + tên ngày lễ
    expect(screen.getByText('Ngày lễ')).toBeInTheDocument();
    expect(screen.getByText('Nghỉ lễ công ty')).toBeInTheDocument();
    expect(screen.getByText('Ca đêm')).toBeInTheDocument();
    // Nhân viên hiện bằng EmployeeNameTag: tên + mã + nút liên hệ nhanh
    expect(screen.getByRole('button', { name: 'Liên hệ nhanh với Nguyễn Văn A' })).toBeInTheDocument();
    expect(screen.getByText('NV001')).toBeInTheDocument();
    expect(recalcButton()).toBeEnabled();
  });

  it('không có dòng nào: trạng thái trống thứ hai kèm nút "Tính lại"', async () => {
    vi.spyOn(taTimecardService, 'getDays').mockResolvedValue([]);
    const recalculate = vi.spyOn(taTimecardService, 'recalculate').mockResolvedValue(calcRun());
    wrap(URL);

    expect(await screen.findByText('Chưa có dữ liệu công trong khoảng này')).toBeInTheDocument();
    expect(screen.queryByText('Chọn nhân viên để xem bảng công')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Tính lại' }));
    await waitFor(() => expect(recalculate).toHaveBeenCalledWith(PAYLOAD));
  });

  it('lỗi tải: hiện thông điệp, mã tra cứu và "Thử lại" gọi lại API', async () => {
    const getDays = vi
      .spyOn(taTimecardService, 'getDays')
      .mockRejectedValueOnce(Object.assign(new Error('Máy chủ đang bận'), { status: 500, traceId: 'trace-abc' }))
      .mockResolvedValue(ROWS);
    wrap(URL);

    expect(await screen.findByText('Không tải được bảng công')).toBeInTheDocument();
    expect(screen.getByText('Máy chủ đang bận')).toBeInTheDocument();
    expect(screen.getByText('trace-abc')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/ }));
    expect(await screen.findByText('Thiếu giờ ra')).toBeInTheDocument();
    expect(getDays).toHaveBeenCalledTimes(2);
  });

  it('403 khi tải: báo rõ không có quyền, không có nút thử lại', async () => {
    vi.spyOn(taTimecardService, 'getDays').mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403 }));
    wrap(URL);

    expect(await screen.findByText('Bạn không có quyền xem nội dung này')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thử lại/ })).toBeNull();
  });

  it('bấm "Tính lại": gọi API với một nhân viên + khoảng ngày, khoá nút khi đang chạy, xong thì tải lại dòng và báo số ngày', async () => {
    const getDays = vi.spyOn(taTimecardService, 'getDays').mockResolvedValue(ROWS);
    let finish: (run: TaCalcRun) => void = () => {};
    const recalculate = vi.spyOn(taTimecardService, 'recalculate').mockImplementation(() => new Promise<TaCalcRun>((res) => (finish = res)));
    const success = vi.spyOn(toast, 'success');
    wrap(URL);
    expect(await screen.findByText('Thiếu giờ ra')).toBeInTheDocument();

    fireEvent.click(recalcButton());
    await waitFor(() => expect(recalculate).toHaveBeenCalledWith(PAYLOAD));
    await waitFor(() => expect(recalcButton()).toBeDisabled());
    expect(recalcButton()).toHaveAttribute('aria-busy', 'true');

    getDays.mockResolvedValue(ROWS.map((r) => (r.calculationStatus === 'MissingOut' ? { ...r, calculationStatus: 'NeedsExplanation' } : r)));
    finish(calcRun({ dayRowCount: 5 }));

    expect(await screen.findByText('Cần giải trình')).toBeInTheDocument();
    expect(screen.queryByText('Thiếu giờ ra')).toBeNull();
    expect(getDays).toHaveBeenCalledTimes(2);
    expect(success).toHaveBeenCalledWith('Đã tính lại 5 ngày công.');
    expect(recalcButton()).toBeEnabled();
  });

  it('không có ta.timecard.manage: ẩn nút "Tính lại" ở cả thanh công cụ lẫn trạng thái trống', async () => {
    signIn(['ta.timecard.view']);
    vi.spyOn(taTimecardService, 'getDays').mockResolvedValue([]);
    wrap(URL);

    expect(await screen.findByText('Chưa có dữ liệu công trong khoảng này')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tính lại bảng công' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tính lại' })).toBeNull();
  });

  it('khoảng ngày quá 62 ngày: không gọi API, khoá "Tính lại" và nêu lý do', async () => {
    const getDays = vi.spyOn(taTimecardService, 'getDays').mockResolvedValue(ROWS);
    wrap('/ta/timecards?emp=e1&from=2026-10-01&to=2026-12-05');

    expect(await screen.findByText('Khoảng ngày chưa hợp lệ')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Khoảng ngày tối đa 62 ngày.');
    expect(recalcButton()).toBeDisabled();
    expect(recalcButton().closest('[title]')).toHaveAttribute('title', 'Khoảng ngày tối đa 62 ngày.');
    expect(getDays).not.toHaveBeenCalled();
  });

  it('ngày kết thúc trước ngày bắt đầu: báo lỗi khoảng ngày', async () => {
    const getDays = vi.spyOn(taTimecardService, 'getDays').mockResolvedValue(ROWS);
    wrap('/ta/timecards?emp=e1&from=2026-12-05&to=2026-12-01');

    expect(await screen.findByText('Khoảng ngày chưa hợp lệ')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.');
    expect(recalcButton()).toBeDisabled();
    expect(getDays).not.toHaveBeenCalled();
  });

  it('409 khi tính lại: cảnh báo xung đột kèm nút tải lại dữ liệu mới nhất', async () => {
    const getDays = vi.spyOn(taTimecardService, 'getDays').mockResolvedValue(ROWS);
    vi.spyOn(taTimecardService, 'recalculate').mockRejectedValue(
      Object.assign(new Error('Bảng công vừa được người khác tính lại.'), { status: 409, code: 'CONCURRENCY_CONFLICT' })
    );
    wrap(URL);
    expect(await screen.findByText('Thiếu giờ ra')).toBeInTheDocument();

    fireEvent.click(recalcButton());
    const banner = await screen.findByRole('alert');
    expect(banner).toHaveTextContent('Bảng công vừa được người khác tính lại.');
    // Dòng vẫn còn trên màn hình trong lúc báo xung đột.
    expect(screen.getByText('Thiếu giờ ra')).toBeInTheDocument();

    const before = getDays.mock.calls.length;
    fireEvent.click(within(banner).getByRole('button', { name: /Tải lại mới nhất/ }));
    await waitFor(() => expect(getDays.mock.calls.length).toBeGreaterThan(before));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('403 khi tính lại: báo không có quyền, vẫn giữ bảng công đang xem', async () => {
    vi.spyOn(taTimecardService, 'getDays').mockResolvedValue(ROWS);
    vi.spyOn(taTimecardService, 'recalculate').mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403, code: 'FORBIDDEN' }));
    wrap(URL);
    expect(await screen.findByText('Thiếu giờ ra')).toBeInTheDocument();

    fireEvent.click(recalcButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('Bạn không có quyền thực hiện thao tác này');
    expect(screen.getByText('Thiếu giờ ra')).toBeInTheDocument();
  });

  it('lỗi bộ tính công (TA_CALC_FAILED): hiện thông điệp của máy chủ trong banner đóng được, không bật thêm toast', async () => {
    vi.spyOn(taTimecardService, 'getDays').mockResolvedValue(ROWS);
    vi.spyOn(taTimecardService, 'recalculate').mockRejectedValue(
      Object.assign(new Error('Ca HC thiếu định nghĩa giờ công.'), { status: 400, code: 'TA_CALC_FAILED', traceId: 'trace-calc' })
    );
    const error = vi.spyOn(toast, 'error');
    wrap(URL);
    expect(await screen.findByText('Thiếu giờ ra')).toBeInTheDocument();

    fireEvent.click(recalcButton());
    const banner = await screen.findByRole('alert');
    expect(banner).toHaveTextContent('Ca HC thiếu định nghĩa giờ công.');
    expect(banner).toHaveTextContent('trace-calc');
    expect(error).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Đóng thông báo' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
});
