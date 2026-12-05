import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { myTaRequestService } from '../../requests';
import { myTaAttendanceService } from '../services/taLogService';
import { MyAttendancePage } from '../pages/MyAttendancePage';
import type { MyTaAttendance, MyTaAttendanceDay } from '../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

/** T28b — liên kết "Giải trình" trên tab "Chấm công" của "Công của tôi". */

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
  isCalculated: true,
  calculationStatus: 'Normal',
  firstIn: `${date}T08:00:00`,
  lastOut: `${date}T17:30:00`,
  recognizedCardCount: 1,
  lateMinutes: 0,
  earlyMinutes: 0,
  ...over,
});

/** Hôm nay 04/12: 01 thiếu giờ vào, 02 bình thường, 03 cần giải trình, 04 (hôm nay) thiếu giờ ra vì chưa về, 05 chưa tới. */
const attendance = (): MyTaAttendance => ({
  today: '2026-12-04',
  now: '2026-12-04T10:15:00',
  fromDate: '2026-12-01',
  toDate: '2026-12-31',
  employee: {
    employeeId: 'e1', employeeCode: 'NV001', employeeName: 'Nguyễn Văn An', legalEntityId: 'le1', legalEntityName: 'SHD Việt Nam',
    hasProfile: true, webCheckInAllowed: true, isAttendanceExempt: false,
  },
  days: [
    day('2026-12-01', { calculationStatus: 'MissingIn', firstIn: null, recognizedCardCount: 0.5 }),
    day('2026-12-02'),
    day('2026-12-03', { calculationStatus: 'NeedsExplanation', lateMinutes: 20 }),
    day('2026-12-04', { calculationStatus: 'MissingOut', lastOut: null, recognizedCardCount: 0 }),
    day('2026-12-05', { isCalculated: false, calculationStatus: null, firstIn: null, lastOut: null, recognizedCardCount: null }),
  ],
  logs: [],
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

const explainLink = (date: string) => within(screen.getByTestId(`ta-my-status-${date}`)).queryByRole('link', { name: /Giải trình công ngày/ });

describe('MyAttendanceTab — liên kết "Giải trình" cho ngày của chính mình (T28b)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    // Tự phục vụ: không cần quyền ta.* nào — máy chủ lấy nhân viên từ tài khoản đăng nhập.
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions: [], roles: [] } as never });
    vi.spyOn(myTaAttendanceService, 'getMine').mockResolvedValue(attendance());
  });

  it('ngày đã qua cần giải trình: liên kết tới tab "Đơn từ" điền sẵn ngày và phía thiếu, không kèm mã nhân viên', async () => {
    wrap();
    await screen.findByTestId('ta-my-day-2026-12-01');

    expect(explainLink('2026-12-01')).toHaveAttribute('href', '/me/attendance?tab=requests&lrExplain=2026-12-01&lrMissing=In');
    expect(explainLink('2026-12-03')).toHaveAttribute('href', '/me/attendance?tab=requests&lrExplain=2026-12-03&lrMissing=Both');
  });

  it('không hiện ở ngày không cần giải trình, ở hôm nay (ngày chưa kết thúc) và ở ngày chưa tới / chưa tính', async () => {
    wrap();
    await screen.findByTestId('ta-my-day-2026-12-01');

    expect(explainLink('2026-12-02')).toBeNull();
    expect(explainLink('2026-12-04')).toBeNull();
    expect(explainLink('2026-12-05')).toBeNull();
  });

  it('bấm liên kết: chuyển sang tab "Đơn từ" và mở form giải trình đã điền sẵn ngày, phía thiếu', async () => {
    vi.spyOn(myTaRequestService, 'listMine').mockResolvedValue({ items: [], page: 1, pageSize: 20, totalItems: 0, totalPages: 0 } as never);
    wrap();
    await screen.findByTestId('ta-my-day-2026-12-01');

    fireEvent.click(explainLink('2026-12-01')!);

    await waitFor(() => expect(currentSearch).toBe('?tab=requests&lrExplain=2026-12-01&lrMissing=In'));
    const drawer = await screen.findByRole('dialog');
    // Ngăn kéo đang mở che phần còn lại của trang (aria-hidden) nên tìm tab kể cả phần bị ẩn.
    expect(screen.getByRole('tab', { name: /Đơn từ/, hidden: true })).toHaveAttribute('aria-selected', 'true');
    expect((within(drawer).getByLabelText(/Ngày giải trình/, { selector: 'input' }) as HTMLInputElement).value).toBe('01/12/2026');
    expect(within(drawer).getByRole('radio', { name: 'Thiếu giờ vào' })).toHaveAttribute('aria-checked', 'true');
  });
});
