import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuthStore } from '@/stores/authStore';
import { myTaLeaveBalanceService } from '../../balance';
import { taPeriodConfirmationService } from '../../periods';
import { myTaRequestService } from '../../requests';
import { myTaAttendanceService } from '../services/taLogService';
import { MyAttendancePage } from '../pages/MyAttendancePage';
import type { MyTaAttendance, MyTaAttendanceDay, MyTaAttendanceLog } from '../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const day = (date: string, over: Partial<MyTaAttendanceDay> = {}): MyTaAttendanceDay => ({
  workDate: `${date}T00:00:00`,
  hasEmployment: true,
  dayType: 'Workday',
  shiftCode: 'HC',
  shiftName: 'Hành chính',
  startOffsetMinutes: 480,
  endOffsetMinutes: 1050,
  holidayName: null,
  isCompensatoryWorkingDay: false,
  isCalculated: false,
  calculationStatus: null,
  firstIn: null,
  lastOut: null,
  recognizedCardCount: null,
  lateMinutes: null,
  earlyMinutes: null,
  ...over,
});

const log = (logTime: string, over: Partial<MyTaAttendanceLog> = {}): MyTaAttendanceLog => ({
  id: logTime, logTime, source: 'Web', status: 'Active', isOutOfZone: false, deviceName: null, voidReason: null, ...over,
});

const attendance = (over: Partial<MyTaAttendance> = {}): MyTaAttendance => ({
  today: '2026-12-02',
  now: '2026-12-02T08:15:00',
  fromDate: '2026-12-01',
  toDate: '2026-12-31',
  employee: {
    employeeId: 'e1', employeeCode: 'NV001', employeeName: 'Nguyễn Văn An', legalEntityId: 'le1', legalEntityName: 'SHD Việt Nam',
    hasProfile: true, webCheckInAllowed: true, isAttendanceExempt: false,
  },
  days: [
    day('2026-12-01', {
      isCalculated: true, firstIn: '2026-12-01T08:20:00', lastOut: '2026-12-01T17:31:00', recognizedCardCount: 0.95, lateMinutes: 20,
      calculationStatus: 'NeedsExplanation',
    }),
    day('2026-12-02'),
    day('2026-12-06', { dayType: 'Weekend', shiftCode: null, shiftName: null, startOffsetMinutes: null, endOffsetMinutes: null }),
    day('2026-12-12', { dayType: 'Holiday', holidayName: 'Lễ thử', shiftCode: null, shiftName: null, startOffsetMinutes: null, endOffsetMinutes: null }),
  ],
  logs: [
    log('2026-12-01T08:20:00', { source: 'Device', deviceName: 'Cổng chính' }),
    log('2026-12-01T17:31:00'),
    log('2026-12-02T07:58:00'),
    log('2026-12-02T07:59:00', { status: 'Voided', voidReason: 'Chấm nhầm', source: 'Manual' }),
  ],
  ...over,
});

let currentSearch = '';
const LocationProbe = () => {
  currentSearch = useLocation().search;
  return null;
};

const wrap = (url = '/me/attendance') =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <MyAttendancePage />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>
  );

const apiError = (status: number, code: string, message: string) => Object.assign(new Error(message), { status, code });

describe('MyAttendancePage — "Công của tôi"', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    // Tự phục vụ: người dùng không có quyền ta.* nào vẫn dùng được màn này.
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions: [], roles: [] } as any });
  });

  it('mở tab "Chấm công": hỏi máy chủ tháng hiện tại không kèm mã nhân viên, hiện lịch, log và công từng ngày', async () => {
    const getMine = vi.spyOn(myTaAttendanceService, 'getMine').mockResolvedValue(attendance());
    wrap();

    expect(await screen.findByTestId('ta-my-day-2026-12-01')).toBeInTheDocument();
    expect(getMine).toHaveBeenCalledWith({});
    expect(screen.getByRole('tab', { name: /Chấm công/ })).toHaveAttribute('aria-selected', 'true');

    const dec1 = within(screen.getByTestId('ta-my-day-2026-12-01'));
    expect(dec1.getByText('HC · 08:00 – 17:30')).toBeInTheDocument();
    expect(within(screen.getByTestId('ta-my-logs-2026-12-01')).getAllByText(/08:20|17:31/)).toHaveLength(2);
    expect(screen.getByTestId('ta-my-card-2026-12-01')).toHaveTextContent('0,95');
    expect(screen.getByTestId('ta-my-late-2026-12-01')).toHaveTextContent('20');
    expect(screen.getByTestId('ta-my-status-2026-12-01')).toHaveTextContent('Cần giải trình');
    // Ngày chưa tính công nói rõ, không hiện số 0 giả.
    expect(screen.getByTestId('ta-my-status-2026-12-02')).toHaveTextContent('Chưa tính');
    // Log đã hủy vẫn hiện, gạch ngang, có lý do trong tooltip.
    expect(within(screen.getByTestId('ta-my-logs-2026-12-02')).getByText('07:59')).toHaveAttribute('title', expect.stringContaining('Chấm nhầm'));
    // Ngày nghỉ và ngày lễ.
    expect(within(screen.getByTestId('ta-my-day-2026-12-06')).getByText('Ngày nghỉ tuần')).toBeInTheDocument();
    expect(within(screen.getByTestId('ta-my-day-2026-12-12')).getByText(/Lễ thử/)).toBeInTheDocument();
  });

  it('dòng hôm nay được đánh dấu và thanh công cụ tóm tắt hôm nay: ca và lần chấm gần nhất', async () => {
    vi.spyOn(myTaAttendanceService, 'getMine').mockResolvedValue(attendance());
    wrap();

    const summary = await screen.findByTestId('ta-my-today');
    expect(summary).toHaveTextContent('Hôm nay');
    expect(summary).toHaveTextContent('HC · 08:00 – 17:30');
    expect(summary).toHaveTextContent('07:58');
    expect(within(screen.getByTestId('ta-my-day-2026-12-02')).getByText('Hôm nay')).toBeInTheDocument();
  });

  it('bấm "Chấm công": gọi máy chủ KHÔNG kèm dữ liệu nào, báo giờ đã ghi và tải lại', async () => {
    const getMine = vi.spyOn(myTaAttendanceService, 'getMine').mockResolvedValue(attendance());
    const checkIn = vi.spyOn(myTaAttendanceService, 'checkIn').mockResolvedValue({ logId: 'new', logTime: '2026-12-02T08:15:00' });
    const success = vi.spyOn(toast, 'success');
    wrap();

    await screen.findByTestId('ta-my-day-2026-12-01');
    const button = screen.getByRole('button', { name: 'Chấm công ngay' });
    expect(button).toBeEnabled();
    fireEvent.click(button);

    await waitFor(() => expect(checkIn).toHaveBeenCalledTimes(1));
    expect(checkIn).toHaveBeenCalledWith();
    await waitFor(() => expect(success).toHaveBeenCalledWith('Đã chấm công lúc 08:15 ngày 02/12/2026.'));
    await waitFor(() => expect(getMine).toHaveBeenCalledTimes(2));
  });

  it('bấm hai lần trong cùng phút (409 DUPLICATE_LOG): báo bằng thông điệp của máy chủ và tải lại', async () => {
    const getMine = vi.spyOn(myTaAttendanceService, 'getMine').mockResolvedValue(attendance());
    vi.spyOn(myTaAttendanceService, 'checkIn').mockRejectedValue(
      apiError(409, 'DUPLICATE_LOG', 'Bạn đã chấm công lúc 08:15 ngày 02/12/2026. Mỗi phút chỉ nhận một lần chấm công.')
    );
    const error = vi.spyOn(toast, 'error');
    wrap();

    await screen.findByTestId('ta-my-day-2026-12-01');
    const button = screen.getByRole('button', { name: 'Chấm công ngay' });
    expect(button).toBeEnabled();
    fireEvent.click(button);

    await waitFor(() => expect(error).toHaveBeenCalledWith('Bạn đã chấm công lúc 08:15 ngày 02/12/2026. Mỗi phút chỉ nhận một lần chấm công.'));
    await waitFor(() => expect(getMine).toHaveBeenCalledTimes(2));
  });

  it('hồ sơ chưa bật chấm web: nút tắt và lý do hiện rõ', async () => {
    const data = attendance();
    vi.spyOn(myTaAttendanceService, 'getMine').mockResolvedValue({ ...data, employee: { ...data.employee!, webCheckInAllowed: false } });
    const checkIn = vi.spyOn(myTaAttendanceService, 'checkIn');
    const warning = vi.spyOn(toast, 'warning');
    wrap();

    await screen.findByTestId('ta-my-day-2026-12-01');
    const button = screen.getByRole('button', { name: 'Chấm công ngay' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('title', expect.stringContaining('chưa được phép chấm công trên web'));
    expect(screen.getByTestId('ta-my-today')).toHaveTextContent('chưa được phép chấm công trên web');
    // Bấm vẫn báo lý do (điện thoại không có tooltip) nhưng không gọi máy chủ.
    fireEvent.click(button);
    expect(warning).toHaveBeenCalledWith(expect.stringContaining('chưa được phép chấm công trên web'));
    expect(checkIn).not.toHaveBeenCalled();
  });

  it('tài khoản chưa gắn hồ sơ nhân sự: trạng thái trống giải thích phải làm gì', async () => {
    vi.spyOn(myTaAttendanceService, 'getMine').mockResolvedValue(attendance({ employee: null, days: [], logs: [] }));
    wrap();

    expect(await screen.findByText('Tài khoản chưa gắn với hồ sơ nhân sự')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Chấm công ngay' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('lỗi máy chủ: thông báo thân thiện kèm mã tra cứu và nút Thử lại', async () => {
    const getMine = vi
      .spyOn(myTaAttendanceService, 'getMine')
      .mockRejectedValueOnce(Object.assign(new Error('Lỗi máy chủ'), { status: 500, traceId: 'trace-500' }))
      .mockResolvedValue(attendance());
    wrap();

    expect(await screen.findByText('Không tải được công của bạn')).toBeInTheDocument();
    expect(screen.getByText('trace-500')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/ }));
    expect(await screen.findByTestId('ta-my-day-2026-12-01')).toBeInTheDocument();
    expect(getMine).toHaveBeenCalledTimes(2);
  });

  it('403: báo không có quyền thay vì màn trắng', async () => {
    vi.spyOn(myTaAttendanceService, 'getMine').mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403 }));
    wrap();

    expect(await screen.findByText('Bạn không có quyền xem nội dung này')).toBeInTheDocument();
  });

  it('đổi tháng: tháng nằm trên URL và máy chủ được hỏi đúng khoảng ngày của tháng đó', async () => {
    const getMine = vi.spyOn(myTaAttendanceService, 'getMine').mockResolvedValue(attendance());
    wrap();
    await screen.findByTestId('ta-my-day-2026-12-01');

    fireEvent.click(screen.getByRole('button', { name: 'Tháng trước' }));

    await waitFor(() => expect(getMine).toHaveBeenLastCalledWith({ fromDate: '2026-11-01', toDate: '2026-11-30' }));
    expect(currentSearch).toContain('month=2026-11');
  });

  it('tab "Đơn từ" và "Quỹ phép" đặt đúng panel của khu vực đơn từ và quỹ phép', async () => {
    vi.spyOn(myTaAttendanceService, 'getMine').mockResolvedValue(attendance());
    const listMine = vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue({ items: [], page: 1, pageSize: 20, totalItems: 0, totalPages: 0 } as any);
    const balance = vi.spyOn(myTaLeaveBalanceService, 'list').mockResolvedValue([]);
    wrap('/me/attendance?tab=requests');

    await waitFor(() => expect(listMine).toHaveBeenCalled());
    expect(screen.getByRole('tab', { name: /Đơn từ/ })).toHaveAttribute('aria-selected', 'true');

    fireEvent.click(screen.getByRole('tab', { name: /Quỹ phép/ }));
    await waitFor(() => expect(balance).toHaveBeenCalled());
    expect(currentSearch).toBe('?tab=leave-balance');
  });

  it('tab "Xác nhận công" đặt panel xác nhận công của khu vực kỳ công (T34), không cần quyền ta.*', async () => {
    const mine = vi.spyOn(taPeriodConfirmationService, 'mine').mockResolvedValue([]);
    wrap('/me/attendance?tab=confirmation');

    await waitFor(() => expect(mine).toHaveBeenCalled());
    expect(screen.getByRole('tab', { name: /Xác nhận/ })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('Chưa có kỳ công nào cần bạn xác nhận')).toBeInTheDocument();
  });
});
