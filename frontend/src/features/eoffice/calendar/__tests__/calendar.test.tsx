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
import { isoDay, NO_REPEAT, toRecurrence } from '../components/RecurrenceFields';
import type { CalendarEvent, CalendarEventListItem, CalendarWeek, CalendarWeeklyItem } from '../types';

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
  onBehalfOfUserId: null,
  onBehalfOfName: null,
  delegatorUserId: null,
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
  logs: [],
  attendanceOpenMinutes: 30,
  seriesId: null,
  seriesRuleText: null,
  seriesFollowingCount: 0,
  attendances: [],
  canCheckIn: false,
  canMarkAttendance: false,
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
  vi.spyOn(calendarService, 'getDelegations').mockResolvedValue({ canDelegate: false, myDelegates: [], principals: [] });
});

const principal = {
  id: 'd1', principalUserId: 'u-boss', userId: 'u-boss', fullName: 'Giám đốc A', employeeCode: 'GD01', orgUnitName: null, jobTitle: null,
  isActive: true, createdAtUtc: '2027-01-01T00:00:00Z', rowVersionBase64: 'drv',
};

const week = (over: Partial<CalendarWeek> = {}): CalendarWeek => ({
  legalEntityId: 'le1',
  weekStart: '2027-01-04',
  status: 'Draft',
  note: null,
  publishCount: 0,
  publishedAtUtc: null,
  publishedByName: null,
  rowVersionBase64: null,
  canPublish: false,
  members: [{ userId: 'u-boss', fullName: 'Giám đốc A', employeeCode: 'GD01', jobTitle: null, displayTitle: 'Giám đốc', sortOrder: 10, isActive: true }],
  published: [],
  draft: null,
  hasChangesSincePublish: false,
  ...over,
});

const weeklyItem = (over: Partial<CalendarWeeklyItem> = {}): CalendarWeeklyItem => ({
  memberUserId: 'u-boss', memberName: 'Giám đốc A', memberTitle: 'Giám đốc', memberSortOrder: 10, eventId: 'e1',
  itemDate: '2027-01-05T00:00:00', session: 'Morning', startUtc: '2027-01-05T02:00:00Z', endUtc: '2027-01-05T03:30:00Z', isAllDay: false,
  title: 'Tiếp đoàn đối tác', locationText: 'Phòng A', hostName: 'Giám đốc A', eventTypeName: 'Tiếp khách', eventTypeColor: 'info', isMasked: false,
  ...over,
});

describe('calendarUi — giờ Việt Nam không phụ thuộc múi giờ máy', () => {
  it('đổi qua lại UTC ↔ ngày / phút giờ Việt Nam', () => {
    expect(vnParts('2027-01-04T02:00:00Z')).toMatchObject({ day: '2027-01-04', minutes: 9 * 60 });
    expect(vnParts('2027-01-03T18:30:00Z')).toMatchObject({ day: '2027-01-04', minutes: 90 });
    expect(vnToUtc('2027-01-04', 9 * 60)).toBe('2027-01-04T02:00:00.000Z');
    expect(vnToUtc('2027-01-04', 0)).toBe('2027-01-03T17:00:00.000Z');
  });

  it('giờ API không kèm múi giờ (SP trả DateTime không có Z) vẫn hiểu là UTC', () => {
    expect(vnParts('2026-12-14T02:00:00')).toMatchObject({ day: '2026-12-14', minutes: 9 * 60 });
    expect(formatRange('2026-12-14T02:00:00', '2026-12-14T03:00:00', false)).toBe(formatRange('2026-12-14T02:00:00Z', '2026-12-14T03:00:00Z', false));
    expect(formatRange('2026-12-13T17:00:00', '2026-12-15T17:00:00', true)).toBe(formatRange('2026-12-13T17:00:00Z', '2026-12-15T17:00:00Z', true));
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

  it('lọc theo loại giữ trên URL và chỉ hiện sự kiện đúng loại', async () => {
    login(['eoffice.meeting.view']);
    vi.spyOn(calendarService, 'getRange').mockResolvedValue([
      item({ id: 'e1', title: 'Họp giao ban', eventTypeId: 't-meet' }),
      item({ id: 'e2', title: 'Đi công tác Hà Nội', eventTypeId: 't-trip', startUtc: '2027-01-05T02:00:00Z', endUtc: '2027-01-05T03:00:00Z' }),
    ]);
    renderAt('/eoffice/calendar?date=2027-01-06&type=t-trip');

    expect(await screen.findByRole('button', { name: /Đi công tác Hà Nội/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Họp giao ban/ })).not.toBeInTheDocument();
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
    await waitFor(() => expect(cancel).toHaveBeenCalledWith('e1', 'Đổi kế hoạch', 'rv', null));
  });

  it('lịch phòng chưa chọn phòng thì không tải và nhắc chọn phòng', async () => {
    login(['eoffice.meeting.view']);
    const getRange = vi.spyOn(calendarService, 'getRange').mockResolvedValue([]);
    renderAt('/eoffice/calendar?view=Room');

    expect(await screen.findByText('Chọn phòng để xem lịch đặt phòng.')).toBeInTheDocument();
    expect(getRange).not.toHaveBeenCalled();
  });
});

describe('Lịch công tác tuần (LCT-13)', () => {
  beforeEach(() => {
    vi.spyOn(calendarService, 'getWeeklyLegalEntities').mockResolvedValue([{ id: 'le1', name: 'SHD Việt Nam', isHome: true, canPublish: false }]);
  });

  it('người xem chỉ thấy bản đã công bố, theo Thứ × Buổi; tuần chưa công bố thì báo chưa công bố', async () => {
    login(['eoffice.meeting.view']);
    const getWeek = vi.spyOn(calendarService, 'getWeek').mockResolvedValue(week());
    renderAt('/eoffice/calendar?tab=weekly&week=2027-01-06');

    expect(await screen.findByText('Lịch tuần này chưa được công bố.')).toBeInTheDocument();
    expect(getWeek).toHaveBeenCalledWith('le1', '2027-01-04');
    expect(screen.queryByRole('button', { name: /Công bố/ })).not.toBeInTheDocument();
  });

  it('hiện mục đã công bố kèm giờ và chức danh hiển thị', async () => {
    login(['eoffice.meeting.view']);
    vi.spyOn(calendarService, 'getWeek').mockResolvedValue(week({ status: 'Published', publishCount: 1, published: [weeklyItem()] }));
    renderAt('/eoffice/calendar?tab=weekly&week=2027-01-04');

    expect(await screen.findByRole('button', { name: 'Tiếp đoàn đối tác' })).toBeInTheDocument();
    const row = screen.getByRole('button', { name: 'Tiếp đoàn đối tác' }).closest('li')!;
    expect(row).toHaveTextContent('09:00–10:30');
    expect(row).toHaveTextContent('Giám đốc:');
  });

  it('người có quyền công bố xem bản nháp và công bố kèm ghi chú', async () => {
    login(['eoffice.meeting.view', 'eoffice.meeting.publish']);
    vi.spyOn(calendarService, 'getWeek').mockResolvedValue(week({ canPublish: true, draft: [weeklyItem({ title: 'Họp HĐQT' })] }));
    const publish = vi.spyOn(calendarService, 'publishWeek').mockResolvedValue(undefined);
    renderAt('/eoffice/calendar?tab=weekly&week=2027-01-04');

    expect(await screen.findByRole('button', { name: 'Họp HĐQT' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Công bố$/ }));
    const dialog = await screen.findByRole('dialog', { name: /Công bố lịch tuần/ });
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Lưu ý: thứ Sáu nghỉ chiều' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Công bố' }));
    await waitFor(() => expect(publish).toHaveBeenCalledWith('le1', '2027-01-04', 'Lưu ý: thứ Sáu nghỉ chiều', null));
  });

  it('lịch riêng tư trong bản nháp chỉ hiện chữ do máy chủ che, không mở được chi tiết', async () => {
    login(['eoffice.meeting.view', 'eoffice.meeting.publish']);
    vi.spyOn(calendarService, 'getWeek').mockResolvedValue(week({
      canPublish: true,
      draft: [weeklyItem({ title: 'Bận', isMasked: true, locationText: null, hostName: null, eventTypeName: null })],
    }));
    renderAt('/eoffice/calendar?tab=weekly&week=2027-01-04');

    expect(await screen.findByText('Bận')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bận' })).not.toBeInTheDocument();
  });
});

describe('Ủy quyền lịch (LCT-14)', () => {
  it('người được ủy quyền không có quyền thêm vẫn thêm lịch thay khi xem lịch người ủy quyền', async () => {
    login(['eoffice.meeting.view']);
    vi.spyOn(calendarService, 'getDelegations').mockResolvedValue({ canDelegate: false, myDelegates: [], principals: [principal] });
    vi.spyOn(calendarService, 'getRange').mockResolvedValue([]);
    const getLe = vi.spyOn(calendarService, 'getLegalEntityOptions');
    renderAt('/eoffice/calendar?date=2027-01-06&view=User&user=u-boss');

    fireEvent.click(await screen.findByRole('button', { name: /Thêm thay/ }));
    await waitFor(() => expect(getLe).toHaveBeenCalledWith('u-boss'));
    const drawer = await screen.findByRole('dialog', { name: /Thêm lịch/ });
    expect(within(drawer).getAllByText('Giám đốc A').length).toBeGreaterThan(0);
  });

  it('người có quyền ủy quyền thu hồi ủy quyền qua hộp xác nhận', async () => {
    login(['eoffice.meeting.view', 'eoffice.meeting.delegate']);
    vi.spyOn(calendarService, 'getRange').mockResolvedValue([]);
    vi.spyOn(calendarService, 'getDelegations').mockResolvedValue({
      canDelegate: true,
      myDelegates: [{ ...principal, id: 'd2', principalUserId: 'u-me', userId: 'u-asst', fullName: 'Trợ lý B', employeeCode: 'TL01' }],
      principals: [],
    });
    const revoke = vi.spyOn(calendarService, 'revokeDelegation').mockResolvedValue(undefined);
    renderAt('/eoffice/calendar?date=2027-01-06');

    fireEvent.click(await screen.findByRole('button', { name: 'Ủy quyền lịch' }));
    fireEvent.click(await screen.findByRole('button', { name: /Thu hồi/ }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Thu hồi' }));
    await waitFor(() => expect(revoke).toHaveBeenCalledWith('d2', 'drv'));
  });

  it('chi tiết sự kiện ghi rõ ai tạo thay ai', async () => {
    login(['eoffice.meeting.view']);
    vi.spyOn(calendarService, 'getRange').mockResolvedValue([item()]);
    vi.spyOn(calendarService, 'getEvent').mockResolvedValue(detail({ createdByName: 'Trợ lý B', onBehalfOfName: 'Giám đốc A' }));
    renderAt('/eoffice/calendar?date=2027-01-06&event=e1');

    expect(await screen.findByText('Trợ lý B tạo thay Giám đốc A')).toBeInTheDocument();
  });
});

describe('Điểm danh (LCT-17)', () => {
  it('người tham gia trong khung điểm danh bấm "Điểm danh"', async () => {
    login(['eoffice.meeting.view']);
    vi.spyOn(calendarService, 'getRange').mockResolvedValue([item()]);
    vi.spyOn(calendarService, 'getEvent').mockResolvedValue(detail({ canCheckIn: true }));
    const set = vi.spyOn(calendarService, 'setAttendance').mockResolvedValue(undefined);
    renderAt('/eoffice/calendar?date=2027-01-06&event=e1');

    fireEvent.click(await screen.findByRole('button', { name: /Điểm danh/ }));
    await waitFor(() => expect(set).toHaveBeenCalledWith('e1', null, true));
  });

  it('chủ trì đánh dấu có mặt hộ người tham gia; người đã có mặt hiện sẵn', async () => {
    login(['eoffice.meeting.view', 'eoffice.meeting.edit']);
    vi.spyOn(calendarService, 'getRange').mockResolvedValue([item({ isHost: true })]);
    vi.spyOn(calendarService, 'getEvent').mockResolvedValue(detail({
      isHost: true, canMarkAttendance: true,
      attendances: [{ userId: 'u-host', checkedInAtUtc: '2027-01-04T01:55:00Z', markedByUserId: 'u-host', markedByName: 'Chủ trì' }],
    }));
    const set = vi.spyOn(calendarService, 'setAttendance').mockResolvedValue(undefined);
    renderAt('/eoffice/calendar?date=2027-01-06&event=e1');

    expect(await screen.findByRole('checkbox', { name: 'Có mặt: Chủ trì' })).toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Có mặt: Tôi' }));
    await waitFor(() => expect(set).toHaveBeenCalledWith('e1', 'u-me', true));
    expect(screen.getByText(/1 có mặt/)).toBeInTheDocument();
  });
});

describe('Lặp lại (LCT-07)', () => {
  it('quy tắc hằng tuần phải gồm thứ của ngày bắt đầu; số lần 2–100; ngày kết thúc sau ngày bắt đầu', () => {
    expect(isoDay('2027-01-04')).toBe(1);
    expect(isoDay('2027-01-10')).toBe(7);
    expect(toRecurrence(NO_REPEAT, '2027-01-04')).toEqual({ value: null, error: null });
    expect(toRecurrence({ ...NO_REPEAT, frequency: 'Weekly', weekDays: [1, 3], count: '8' }, '2027-01-04').value)
      .toEqual({ frequency: 'Weekly', interval: 1, weekDays: [1, 3], untilDate: null, count: 8 });
    expect(toRecurrence({ ...NO_REPEAT, frequency: 'Weekly', weekDays: [2] }, '2027-01-04').error).toMatch(/thứ của ngày bắt đầu/);
    expect(toRecurrence({ ...NO_REPEAT, frequency: 'Daily', count: '1' }, '2027-01-04').error).toMatch(/Số lần/);
    expect(toRecurrence({ ...NO_REPEAT, frequency: 'Monthly', end: 'until', until: '2027-01-04' }, '2027-01-04').error).toMatch(/sau ngày bắt đầu/);
    expect(toRecurrence({ ...NO_REPEAT, frequency: 'Daily', interval: '2', end: 'until', until: '2027-02-01' }, '2027-01-04').value)
      .toEqual({ frequency: 'Daily', interval: 2, weekDays: [], untilDate: '2027-02-01', count: null });
  });

  it('hủy một lần của chuỗi: chọn "lần này và các lần sau" gửi phạm vi Following', async () => {
    login(['eoffice.meeting.view', 'eoffice.meeting.create', 'eoffice.meeting.edit']);
    vi.spyOn(calendarService, 'getRange').mockResolvedValue([item({ isHost: true })]);
    vi.spyOn(calendarService, 'getEvent').mockResolvedValue(detail({
      isHost: true, canEdit: true, myResponse: 'Accepted',
      seriesId: 's1', seriesRuleText: 'Hằng tuần vào T2 · 4 lần từ 04/01/2027', seriesFollowingCount: 2,
    }));
    const cancel = vi.spyOn(calendarService, 'cancelEvent').mockResolvedValue(undefined);
    renderAt('/eoffice/calendar?date=2027-01-06&event=e1');

    expect(await screen.findByText('Hằng tuần vào T2 · 4 lần từ 04/01/2027')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: /Hủy lịch/ }));
    const dialog = await screen.findByRole('dialog', { name: /Hủy lịch/ });
    // Hộp thoại mở trên ngăn kéo chi tiết (Radix Dialog): phải cũng là Radix Dialog để nằm trên và nhận focus; Modal thường bị che hoặc bị khoá focus.
    expect(dialog).toHaveAttribute('data-state', 'open');
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Lần này và 2 lần sau' }));
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Thôi giao ban' } });
    fireEvent.click(within(dialog).getAllByRole('button', { name: 'Hủy lịch' }).slice(-1)[0]);
    await waitFor(() => expect(cancel).toHaveBeenCalledWith('e1', 'Thôi giao ban', 'rv', 'Following'));
  });
});
