import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuthStore } from '@/stores/authStore';
import { calendarService } from '../calendarService';
import { addDays, addMonths, allowedLocationKinds, formatRange, startOfWeek, vnParts, vnToUtc } from '../calendarUi';
import { layoutDay, visibleRange } from '../components/CalendarGrid';
import { CalendarPage } from '../pages/CalendarPage';
import type { CalendarEvent, CalendarEventListItem } from '../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const item = (over: Partial<CalendarEventListItem> = {}): CalendarEventListItem => ({
  id: 'e1',
  startUtc: '2027-01-04T02:00:00Z',
  endUtc: '2027-01-04T03:00:00Z',
  isAllDay: false,
  status: 'Scheduled',
  accessLevel: 'Full',
  showAs: 'Busy',
  isPrivate: false,
  title: 'Họp giao ban',
  eventTypeId: 't1',
  eventTypeName: 'Họp nội bộ',
  eventTypeColor: 'info',
  locationKind: 'Room',
  roomId: 'r1',
  roomName: 'Phòng A',
  address: null,
  hostUserId: 'u-host',
  hostName: 'Chủ trì',
  legalEntityId: 'le1',
  myResponse: 'Pending',
  isHost: false,
  participantCount: 3,
  ...over,
});

const detail = (over: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: 'e1',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  accessLevel: 'Full',
  isHost: false,
  isCreator: false,
  isParticipant: true,
  canManage: false,
  canEdit: false,
  startUtc: '2027-01-04T02:00:00Z',
  endUtc: '2027-01-04T03:00:00Z',
  isAllDay: false,
  status: 'Scheduled',
  showAs: 'Busy',
  isPrivate: false,
  title: 'Họp giao ban',
  eventTypeId: 't1',
  eventTypeName: 'Họp nội bộ',
  eventTypeColor: 'info',
  locationKind: 'Room',
  roomId: 'r1',
  roomName: 'Phòng A',
  onlineUrl: null,
  address: null,
  hostUserId: 'u-host',
  hostName: 'Chủ trì',
  createdByUserId: 'u-host',
  createdByName: 'Chủ trì',
  agenda: 'Báo cáo tuần',
  preparationCodes: [],
  preparationNote: null,
  attendanceEnabled: true,
  cancelReason: null,
  cancelledAtUtc: null,
  cancelledByName: null,
  myResponse: 'Pending',
  participants: [
    { userId: 'u-host', fullName: 'Chủ trì', employeeCode: 'NV01', orgUnitName: null, jobTitle: null, response: 'Accepted', respondedAtUtc: null },
    { userId: 'u-me', fullName: 'Tôi', employeeCode: 'NV02', orgUnitName: null, jobTitle: null, response: 'Pending', respondedAtUtc: null },
  ],
  guests: [],
  attachments: [],
  rowVersionBase64: 'rv',
  ...over,
});

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

const renderAt = (url: string) =>
  render(
    <QueryClientProvider client={client()}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[url]}>
          <CalendarPage />
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  );

const login = (permissions: string[]) =>
  useAuthStore.setState({ isAuthenticated: true, user: { id: 'u-me', fullName: 'Tôi', isAdmin: false, permissions, roles: [] } as never });

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(calendarService, 'getRooms').mockResolvedValue([]);
  vi.spyOn(calendarService, 'getLegalEntityOptions').mockResolvedValue([
    { id: 'le1', name: 'SHD Việt Nam', isHome: true, roomBookingStartMinutes: 420, roomBookingEndMinutes: 1200 },
  ]);
  vi.spyOn(calendarService, 'getEventTypes').mockResolvedValue([]);
});

describe('calendarUi — giờ Việt Nam không phụ thuộc múi giờ máy', () => {
  it('đổi qua lại UTC ↔ ngày / phút giờ Việt Nam', () => {
    expect(vnParts('2027-01-04T02:00:00Z')).toMatchObject({ day: '2027-01-04', minutes: 9 * 60 });
    expect(vnParts('2027-01-03T18:30:00Z')).toMatchObject({ day: '2027-01-04', minutes: 90 });
    expect(vnToUtc('2027-01-04', 9 * 60)).toBe('2027-01-04T02:00:00.000Z');
    expect(vnToUtc('2027-01-04', 0)).toBe('2027-01-03T17:00:00.000Z');
  });

  it('tuần bắt đầu thứ Hai, cộng ngày / tháng', () => {
    expect(startOfWeek('2027-01-06')).toBe('2027-01-04');
    expect(startOfWeek('2027-01-10')).toBe('2027-01-04');
    expect(addDays('2027-01-31', 1)).toBe('2027-02-01');
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-01');
    expect(visibleRange('month', '2027-01-15').days).toHaveLength(42);
  });

  it('hiện khoảng giờ và địa điểm cho phép theo loại', () => {
    expect(formatRange('2027-01-04T02:00:00Z', '2027-01-04T03:30:00Z', false)).toBe('Thứ 2, 04/01 · 09:00–10:30');
    expect(formatRange('2027-01-03T17:00:00Z', '2027-01-06T17:00:00Z', true)).toBe('04/01 – 06/01 · Cả ngày');
    expect(allowedLocationKinds('RoomOrOnline')).toEqual(['Room', 'Online', 'External']);
    expect(allowedLocationKinds('None')).toEqual(['None']);
  });

  it('sự kiện chồng giờ chia đều bề ngang cột', () => {
    const placed = layoutDay('2027-01-04', [
      item({ id: 'a' }),
      item({ id: 'b', startUtc: '2027-01-04T02:30:00Z', endUtc: '2027-01-04T04:00:00Z' }),
      item({ id: 'c', startUtc: '2027-01-04T05:00:00Z', endUtc: '2027-01-04T06:00:00Z' }),
    ], 7 * 60);
    const byId = Object.fromEntries(placed.map((p) => [p.event.id, p]));
    expect(byId.a.cols).toBe(2);
    expect(byId.b.col).toBe(1);
    expect(byId.c.cols).toBe(1);
    expect(byId.a.top).toBe(2 * 44);
  });
});

describe('CalendarPage', () => {
  it('tải lịch của tôi theo tuần đang xem và hiện sự kiện; nút "Thêm lịch" chỉ khi có quyền thêm', async () => {
    login(['eoffice.meeting.view']);
    const getRange = vi.spyOn(calendarService, 'getRange').mockResolvedValue([item()]);
    renderAt('/eoffice/calendar?date=2027-01-06');

    expect(await screen.findByRole('button', { name: /Họp giao ban/ })).toBeInTheDocument();
    expect(getRange).toHaveBeenCalledWith(expect.objectContaining({
      view: 'Mine', fromUtc: '2027-01-03T17:00:00.000Z', toUtc: '2027-01-10T17:00:00.000Z',
    }));
    expect(screen.queryByRole('button', { name: /Thêm lịch/ })).not.toBeInTheDocument();
  });

  it('lịch người khác chỉ hiện chữ Bận / Vắng mặt do máy chủ trả về', async () => {
    login(['eoffice.meeting.view']);
    vi.spyOn(calendarService, 'getRange').mockResolvedValue([
      item({ id: 'b1', accessLevel: 'Busy', title: 'Vắng mặt', eventTypeName: null, roomName: null, hostName: null, myResponse: null, eventTypeColor: 'neutral' }),
    ]);
    renderAt('/eoffice/calendar?date=2027-01-06&view=User&user=u-x');

    const chip = await screen.findByRole('button', { name: /Vắng mặt/ });
    expect(chip).not.toHaveTextContent('Phòng');
  });

  it('người được mời mở chi tiết và trả lời Tham gia', async () => {
    login(['eoffice.meeting.view']);
    vi.spyOn(calendarService, 'getRange').mockResolvedValue([item()]);
    vi.spyOn(calendarService, 'getEvent').mockResolvedValue(detail());
    const respond = vi.spyOn(calendarService, 'respond').mockResolvedValue(undefined);
    renderAt('/eoffice/calendar?date=2027-01-06&event=e1');

    const group = await screen.findByRole('group', { name: 'Trả lời lời mời' });
    expect(screen.getByText('Báo cáo tuần')).toBeInTheDocument();
    fireEvent.click(within(group).getByRole('button', { name: 'Tham gia' }));
    await waitFor(() => expect(respond).toHaveBeenCalledWith('e1', 'Accepted'));
    expect(screen.queryByRole('button', { name: /Hủy lịch/ })).not.toBeInTheDocument();
  });

  it('chủ trì thấy nút Hủy lịch; hủy cần lý do', async () => {
    login(['eoffice.meeting.view', 'eoffice.meeting.create', 'eoffice.meeting.edit']);
    vi.spyOn(calendarService, 'getRange').mockResolvedValue([item({ isHost: true })]);
    vi.spyOn(calendarService, 'getEvent').mockResolvedValue(detail({ isHost: true, canEdit: true, myResponse: 'Accepted' }));
    const cancel = vi.spyOn(calendarService, 'cancelEvent').mockResolvedValue(undefined);
    renderAt('/eoffice/calendar?date=2027-01-06&event=e1');

    fireEvent.click(await screen.findByRole('button', { name: /Hủy lịch/ }));
    const dialog = await screen.findByRole('dialog', { name: /Hủy lịch/ });
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'Hủy lịch' }).slice(-1)[0]);
    expect(cancel).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Đổi kế hoạch' } });
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'Hủy lịch' }).slice(-1)[0]);
    await waitFor(() => expect(cancel).toHaveBeenCalledWith('e1', 'Đổi kế hoạch', 'rv'));
  });

  it('lịch phòng chưa chọn phòng thì không tải và nhắc chọn phòng', async () => {
    login(['eoffice.meeting.view']);
    const getRange = vi.spyOn(calendarService, 'getRange').mockResolvedValue([]);
    renderAt('/eoffice/calendar?view=Room');

    expect(await screen.findByText('Chọn phòng để xem lịch đặt phòng.')).toBeInTheDocument();
    expect(getRange).not.toHaveBeenCalled();
  });
});
