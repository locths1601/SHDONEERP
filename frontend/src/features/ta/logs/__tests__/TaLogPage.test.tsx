import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { CalendarCheck, Fingerprint } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { orgUnitService } from '@/services/orgUnitService';
import { taLogService } from '../services/taLogService';
import { TaLogPage } from '../pages/TaLogPage';
import { MyAttendancePage } from '../pages/MyAttendancePage';
import logsArea from '../area';
import type { TaEmployeeTimeProfileRow } from '../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const row = (over: Partial<TaEmployeeTimeProfileRow> = {}): TaEmployeeTimeProfileRow => ({
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  employeeStatus: 'Active',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  orgUnitId: 'ou1',
  orgUnitName: 'Phòng Kế toán',
  jobTitle: 'Kế toán viên',
  profileId: 'p1',
  attendanceCode: '1001',
  mobileCheckInAllowed: false,
  webCheckInAllowed: true,
  isAttendanceExempt: false,
  updatedAtUtc: '2026-12-01T02:00:00Z',
  rowVersionBase64: 'rv-1',
  ...over,
});

const noProfile = (over: Partial<TaEmployeeTimeProfileRow> = {}) =>
  row({
    employeeId: 'e2', employeeCode: 'NV002', employeeName: 'Trần Thị B', profileId: null, attendanceCode: null,
    webCheckInAllowed: false, updatedAtUtc: null, rowVersionBase64: null, ...over,
  });

const paged = <T,>(items: T[], total = items.length) => ({ items, page: 1, pageSize: 25, totalItems: total, totalPages: Math.max(1, Math.ceil(total / 25)) });

const signIn = (user: { isAdmin?: boolean; permissions?: string[] }) =>
  useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions: [], roles: [], ...user } as any });

const wrap = (url = '/ta/logs') =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <TaLogPage />
      </MemoryRouter>
    </QueryClientProvider>
  );

/** Ô của một nhân viên trong lưới (lưới dùng chung không gắn mốc theo dòng nên ô tự mang mã nhân viên). */
const cell = (column: 'code' | 'web' | 'mobile' | 'exempt', employeeCode: string) => screen.getByTestId(`ta-profile-${column}-${employeeCode}`);

describe('TaLogPage — tab "Hồ sơ chấm công"', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    signIn({ isAdmin: true });
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as any);
    vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([{ id: 'ou1', code: 'KT', name: 'Phòng Kế toán', children: [] }] as any);
  });

  it('mỗi dòng một nhân viên: thẻ tên chuẩn, mã chấm công, cờ check-in web / điện thoại, miễn chấm công', async () => {
    const listProfiles = vi.spyOn(taLogService, 'listProfiles').mockResolvedValue(
      paged([
        row(),
        noProfile(),
        row({ employeeId: 'e3', employeeCode: 'NV003', employeeName: 'Lê Văn C', employeeStatus: 'Resigned', attendanceCode: '1003', webCheckInAllowed: false, mobileCheckInAllowed: true, isAttendanceExempt: true }),
      ])
    );
    wrap();

    expect(screen.getByRole('heading', { level: 1, name: 'Log chấm công' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Hồ sơ chấm công/ })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('Nguyễn Văn A')).toBeInTheDocument();
    expect(listProfiles).toHaveBeenCalledWith({
      legalEntityId: undefined, orgUnitId: undefined, searchTerm: undefined, sortBy: undefined, sortOrder: undefined, pageNumber: 1, pageSize: 25,
    });

    // Tên nhân viên dùng EmployeeNameTag: tên + mã + nút liên hệ nhanh.
    for (const [name, code] of [['Nguyễn Văn A', 'NV001'], ['Trần Thị B', 'NV002'], ['Lê Văn C', 'NV003']]) {
      expect(screen.getByRole('button', { name: `Liên hệ nhanh với ${name}` })).toBeInTheDocument();
      expect(screen.getByText(code)).toBeInTheDocument();
    }

    expect(cell('code', 'NV001')).toHaveTextContent('1001');
    expect(cell('web', 'NV001')).toHaveTextContent('Cho phép');
    expect(cell('mobile', 'NV001')).toHaveTextContent('Không');
    expect(cell('exempt', 'NV001')).not.toHaveTextContent('Miễn chấm công');

    // Chưa có hồ sơ: không có mã, mọi cờ là "Không".
    expect(cell('code', 'NV002')).toHaveTextContent('Chưa có mã');
    expect(cell('web', 'NV002')).toHaveTextContent('Không');
    expect(cell('mobile', 'NV002')).toHaveTextContent('Không');
    expect(cell('exempt', 'NV002')).not.toHaveTextContent('Miễn chấm công');

    // Nhân viên đã nghỉ còn giữ mã máy được đánh dấu để HR nhận ra.
    expect(screen.getAllByText('Đã nghỉ việc')).toHaveLength(1);
    expect(cell('code', 'NV003')).toHaveTextContent('1003');
    expect(cell('mobile', 'NV003')).toHaveTextContent('Cho phép');
    expect(cell('exempt', 'NV003')).toHaveTextContent('Miễn chấm công');
  });

  it('bộ lọc, sắp xếp và cỡ trang đọc từ URL và gửi đúng tham số của API; chip đang lọc hiện cùng hàng', async () => {
    const listProfiles = vi.spyOn(taLogService, 'listProfiles').mockResolvedValue(paged([row()], 60));
    wrap('/ta/logs?le=le1&ou=ou1&q=an&sort=code&dir=desc&size=50');

    await waitFor(() =>
      expect(listProfiles).toHaveBeenCalledWith({
        legalEntityId: 'le1', orgUnitId: 'ou1', searchTerm: 'an', sortBy: 'AttendanceCode', sortOrder: 'DESC', pageNumber: 1, pageSize: 50,
      })
    );
    expect(await screen.findByText('Pháp nhân: SHD Việt Nam')).toBeInTheDocument();
    expect(await screen.findByText('Đơn vị: Phòng Kế toán')).toBeInTheDocument();
    expect((screen.getByRole('textbox', { name: 'Tìm theo mã, tên nhân viên hoặc mã chấm công' }) as HTMLInputElement).value).toBe('an');

    // Gỡ chip pháp nhân: bỏ luôn đơn vị (đơn vị thuộc pháp nhân) và quay về trang 1.
    fireEvent.click(within(screen.getByText('Pháp nhân: SHD Việt Nam').parentElement as HTMLElement).getByRole('button', { name: 'Bỏ bộ lọc này' }));
    await waitFor(() =>
      expect(listProfiles).toHaveBeenLastCalledWith(expect.objectContaining({ legalEntityId: undefined, orgUnitId: undefined, searchTerm: 'an', pageNumber: 1 }))
    );
  });

  it('phân trang phía server: sang trang sau, đổi cỡ trang thì về trang 1 với cỡ mới', async () => {
    const listProfiles = vi.spyOn(taLogService, 'listProfiles').mockResolvedValue(paged([row()], 60));
    wrap();
    expect(await screen.findByText('Nguyễn Văn A')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    await waitFor(() => expect(listProfiles).toHaveBeenLastCalledWith(expect.objectContaining({ pageNumber: 2, pageSize: 25 })));

    fireEvent.change(screen.getByRole('combobox', { name: 'Số hàng mỗi trang' }), { target: { value: '50' } });
    await waitFor(() => expect(listProfiles).toHaveBeenLastCalledWith(expect.objectContaining({ pageNumber: 1, pageSize: 50 })));
  });

  it('gõ từ khoá: chờ một nhịp rồi mới gọi API một lần với từ khoá đã gõ xong, về trang 1', async () => {
    const listProfiles = vi.spyOn(taLogService, 'listProfiles').mockResolvedValue(paged([row()], 60));
    wrap();
    expect(await screen.findByText('Nguyễn Văn A')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Trang sau' }));
    await waitFor(() => expect(listProfiles).toHaveBeenLastCalledWith(expect.objectContaining({ pageNumber: 2 })));
    const callsBeforeTyping = listProfiles.mock.calls.length;

    const box = screen.getByRole('textbox', { name: 'Tìm theo mã, tên nhân viên hoặc mã chấm công' });
    fireEvent.change(box, { target: { value: '1' } });
    fireEvent.change(box, { target: { value: '10' } });
    fireEvent.change(box, { target: { value: '1001' } });

    await waitFor(() => expect(listProfiles).toHaveBeenLastCalledWith(expect.objectContaining({ searchTerm: '1001', pageNumber: 1 })));
    expect(listProfiles.mock.calls.slice(callsBeforeTyping).map(([q]) => q.searchTerm)).toEqual(['1001']);
  });

  it('cột lạ trên URL không được gửi lên API', async () => {
    const listProfiles = vi.spyOn(taLogService, 'listProfiles').mockResolvedValue(paged([row()]));
    wrap('/ta/logs?sort=rowVersion&dir=desc');

    await waitFor(() => expect(listProfiles).toHaveBeenCalled());
    expect(listProfiles).toHaveBeenCalledWith(expect.objectContaining({ sortBy: undefined, sortOrder: undefined }));
  });

  it('sửa hồ sơ: mở ngăn kéo với giá trị của dòng, lưu xong thì tải lại danh sách', async () => {
    const listProfiles = vi.spyOn(taLogService, 'listProfiles').mockResolvedValue(paged([row(), noProfile()]));
    const saveProfile = vi.spyOn(taLogService, 'saveProfile').mockResolvedValue(undefined);
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: 'Sửa hồ sơ chấm công của Trần Thị B (NV002)' }));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByText(/chưa có hồ sơ chấm công/)).toBeInTheDocument();
    fireEvent.change(within(drawer).getByLabelText(/Mã chấm công/), { target: { value: '1002' } });
    const callsBeforeSave = listProfiles.mock.calls.length;
    fireEvent.click(within(drawer).getByRole('button', { name: 'Lưu hồ sơ' }));

    await waitFor(() => expect(saveProfile).toHaveBeenCalledWith('e2', expect.objectContaining({ attendanceCode: '1002', rowVersionBase64: null })));
    await waitFor(() => expect(listProfiles.mock.calls.length).toBeGreaterThan(callsBeforeSave));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('chỉ có quyền xem (ta.log.view): thấy danh sách nhưng không có nút sửa', async () => {
    signIn({ permissions: ['ta.log.view'] });
    vi.spyOn(taLogService, 'listProfiles').mockResolvedValue(paged([row()]));
    wrap();

    expect(await screen.findByText('Nguyễn Văn A')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sửa hồ sơ chấm công/ })).toBeNull();
  });

  it('có quyền ta.log.create (Q-PERM-1): có nút sửa', async () => {
    signIn({ permissions: ['ta.log.view', 'ta.log.create'] });
    vi.spyOn(taLogService, 'listProfiles').mockResolvedValue(paged([row()]));
    wrap();

    expect(await screen.findByRole('button', { name: 'Sửa hồ sơ chấm công của Nguyễn Văn A (NV001)' })).toBeInTheDocument();
  });

  it('403 khi tải danh sách: báo rõ không có quyền thay vì lưới trống', async () => {
    vi.spyOn(taLogService, 'listProfiles').mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403 }));
    wrap();

    expect(await screen.findByText('Bạn không có quyền xem nội dung này')).toBeInTheDocument();
  });

  it('lỗi khác khi tải: có nút Thử lại và tải lại được', async () => {
    const listProfiles = vi
      .spyOn(taLogService, 'listProfiles')
      .mockRejectedValueOnce(Object.assign(new Error('Lỗi máy chủ'), { status: 500, traceId: 'trace-500' }))
      .mockResolvedValue(paged([row()]));
    wrap();

    expect(await screen.findByText('Không tải được hồ sơ chấm công')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/ }));
    expect(await screen.findByText('Nguyễn Văn A')).toBeInTheDocument();
    expect(listProfiles).toHaveBeenCalledTimes(2);
  });

  it('trống: không lọc thì nói chưa có nhân viên; đang lọc thì có nút xoá bộ lọc', async () => {
    const listProfiles = vi.spyOn(taLogService, 'listProfiles').mockResolvedValue(paged([]));
    const first = wrap();
    expect(await screen.findByText('Chưa có nhân viên nào')).toBeInTheDocument();
    first.unmount();

    wrap('/ta/logs?q=khong-co');
    expect(await screen.findByText('Không có nhân viên khớp bộ lọc')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xoá tìm kiếm và bộ lọc' }));
    await waitFor(() => expect(listProfiles).toHaveBeenLastCalledWith(expect.objectContaining({ searchTerm: undefined })));
    expect(await screen.findByText('Chưa có nhân viên nào')).toBeInTheDocument();
  });
});

describe('khu vực logs đăng ký tuyến và mục menu', () => {
  it('/ta/logs cần ta.log.view, mở TaLogPage, có mục menu "Log chấm công" ở vị trí 40 của nhóm Chấm công', () => {
    expect(logsArea.key).toBe('logs');
    expect(logsArea.screens).toEqual([
      {
        path: 'ta/logs',
        permission: 'ta.log.view',
        page: TaLogPage,
        nav: { group: 'ta', order: 40, label: 'Log chấm công', icon: Fingerprint, keywords: expect.stringContaining('ho so cham cong') },
      },
      {
        // T07 — tự phục vụ: không cần quyền ta.*, đứng đầu nhóm "Của tôi".
        path: 'me/attendance',
        permission: null,
        page: MyAttendancePage,
        nav: { group: 'me', order: 10, label: 'Công của tôi', icon: CalendarCheck, keywords: expect.stringContaining('cham cong web') },
      },
    ]);
  });
});
