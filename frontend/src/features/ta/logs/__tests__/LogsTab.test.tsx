import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuthStore } from '@/stores/authStore';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { employeeService } from '@/services/employeeService';
import { taLogService } from '../services/taLogService';
import { TaLogPage } from '../pages/TaLogPage';
import type { TaAttendanceLogRow } from '../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const log = (over: Partial<TaAttendanceLogRow> = {}): TaAttendanceLogRow => ({
  id: 'l1',
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  logTime: '2026-12-01T08:03:00',
  source: 'Manual',
  deviceId: null,
  deviceName: null,
  isOutOfZone: false,
  status: 'Active',
  voidReason: null,
  voidedAtUtc: null,
  voidedByUserId: null,
  voidedByName: null,
  createdByUserId: 'u1',
  createdByName: 'Trần HR',
  createdAtUtc: '2026-12-01T02:00:00Z',
  ...over,
});

const voided = (over: Partial<TaAttendanceLogRow> = {}) =>
  log({
    id: 'l2', logTime: '2026-12-01T17:30:00', source: 'Device', deviceId: 'd1', deviceName: 'Cổng chính', status: 'Voided',
    voidReason: 'Máy ghi nhầm người', voidedAtUtc: '2026-12-02T03:00:00Z', voidedByUserId: 'u1', voidedByName: 'Trần HR',
    createdByUserId: null, createdByName: null, ...over,
  });

const paged = <T,>(items: T[], total = items.length) => ({ items, page: 1, pageSize: 25, totalItems: total, totalPages: Math.max(1, Math.ceil(total / 25)) });

const signIn = (user: { isAdmin?: boolean; permissions?: string[] }) =>
  useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions: [], roles: [], ...user } as any });

const wrap = (url = '/ta/logs?tab=logs') =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <TaLogPage />
      </MemoryRouter>
    </QueryClientProvider>
  );

const cell = (column: 'time' | 'source' | 'status' | 'zone' | 'void', id: string) => screen.getByTestId(`ta-log-${column}-${id}`);

const DEFAULT_QUERY = {
  legalEntityId: undefined, employeeId: undefined, fromDate: undefined, toDate: undefined, source: undefined, status: undefined,
  isOutOfZone: undefined, sortBy: undefined, sortOrder: undefined, pageNumber: 1, pageSize: 25,
};

describe('TaLogPage — tab "Log chấm công"', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    signIn({ isAdmin: true });
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as any);
    vi.spyOn(employeeService, 'getLookup').mockResolvedValue([
      { id: 'e1', employeeCode: 'NV001', fullName: 'Nguyễn Văn A', department: 'Phòng Kế toán', legalEntityName: 'SHD Việt Nam' },
    ] as any);
  });

  it('mỗi dòng một log: thẻ tên chuẩn, giờ theo dd/MM/yyyy HH:mm, nguồn, trạng thái; log đã hủy vẫn hiện kèm lý do', async () => {
    const listLogs = vi.spyOn(taLogService, 'listLogs').mockResolvedValue(
      paged([log(), voided(), log({ id: 'l3', logTime: '2026-12-02T07:58:00', source: 'Mobile', isOutOfZone: true, createdByName: null })])
    );
    wrap();

    expect(screen.getByRole('tab', { name: /Log chấm công/ })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('01/12/2026 08:03')).toBeInTheDocument();
    expect(listLogs).toHaveBeenCalledWith(DEFAULT_QUERY);

    // Tên nhân viên dùng EmployeeNameTag: tên + mã + nút liên hệ nhanh.
    expect(screen.getAllByRole('button', { name: 'Liên hệ nhanh với Nguyễn Văn A' })).toHaveLength(3);
    expect(screen.getAllByText('NV001')).toHaveLength(3);

    // Q-LOGSRC: log HR nhập tay có nguồn riêng, hiện "HR nhập tay".
    expect(cell('source', 'l1')).toHaveTextContent('HR nhập tay');
    expect(cell('status', 'l1')).toHaveTextContent('Hiệu lực');
    expect(cell('zone', 'l1')).not.toHaveTextContent('Ngoài vị trí');

    // Log đã hủy không biến mất: còn dòng, có trạng thái và lý do.
    expect(cell('time', 'l2')).toHaveTextContent('01/12/2026 17:30');
    expect(cell('source', 'l2')).toHaveTextContent('Máy chấm công');
    expect(cell('source', 'l2')).toHaveTextContent('Cổng chính');
    expect(cell('status', 'l2')).toHaveTextContent('Đã hủy');
    expect(cell('void', 'l2')).toHaveTextContent('Máy ghi nhầm người');
    expect(cell('void', 'l2')).toHaveTextContent('Trần HR');

    expect(cell('source', 'l3')).toHaveTextContent('Điện thoại');
    expect(cell('zone', 'l3')).toHaveTextContent('Ngoài vị trí');
  });

  it('bộ lọc, sắp xếp và cỡ trang đọc từ URL và gửi đúng tham số của API; chip đang lọc hiện cùng hàng', async () => {
    const listLogs = vi.spyOn(taLogService, 'listLogs').mockResolvedValue(paged([log()]));
    wrap('/ta/logs?tab=logs&le=le1&emp=e1&from=2026-12-01&to=2026-12-31&src=Manual&st=Voided&oz=1&sort=time&dir=desc&page=2&size=50');

    await waitFor(() =>
      expect(listLogs).toHaveBeenCalledWith({
        legalEntityId: 'le1', employeeId: 'e1', fromDate: '2026-12-01', toDate: '2026-12-31', source: 'Manual', status: 'Voided',
        isOutOfZone: true, sortBy: 'LogTime', sortOrder: 'DESC', pageNumber: 2, pageSize: 50,
      })
    );
    expect(await screen.findByText('Pháp nhân: SHD Việt Nam')).toBeInTheDocument();
    expect(await screen.findByText('Nhân viên: Nguyễn Văn A (NV001)')).toBeInTheDocument();
    expect(screen.getByText('Nguồn: HR nhập tay')).toBeInTheDocument();
    expect(screen.getByText('Trạng thái: Đã hủy')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Chỉ hiện log ngoài vị trí' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('giá trị lạ trên URL (nguồn, trạng thái, cột sắp xếp) không được gửi lên API', async () => {
    const listLogs = vi.spyOn(taLogService, 'listLogs').mockResolvedValue(paged([log()]));
    wrap('/ta/logs?tab=logs&src=Typed&st=Deleted&sort=void&from=khong-phai-ngay');

    await waitFor(() => expect(listLogs).toHaveBeenCalledWith(DEFAULT_QUERY));
  });

  it('bật "ngoài vị trí" thì lọc log ngoài vị trí và về trang 1', async () => {
    const listLogs = vi.spyOn(taLogService, 'listLogs').mockResolvedValue(paged([log()], 80));
    wrap('/ta/logs?tab=logs&page=2');
    await screen.findByText('01/12/2026 08:03');

    fireEvent.click(screen.getByRole('button', { name: 'Chỉ hiện log ngoài vị trí' }));

    await waitFor(() => expect(listLogs).toHaveBeenLastCalledWith({ ...DEFAULT_QUERY, isOutOfZone: true }));
  });

  it('chỉ có quyền xem (ta.log.view): thấy danh sách nhưng không có nút thêm log, không có nút hủy', async () => {
    signIn({ permissions: ['ta.log.view'] });
    vi.spyOn(taLogService, 'listLogs').mockResolvedValue(paged([log()]));
    wrap();

    expect(await screen.findByText('01/12/2026 08:03')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thêm log/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Hủy log/ })).toBeNull();
  });

  it('quyền thêm và quyền hủy tách riêng: ta.log.create chỉ có nút thêm, ta.log.delete chỉ có nút hủy', async () => {
    vi.spyOn(taLogService, 'listLogs').mockResolvedValue(paged([log()]));
    signIn({ permissions: ['ta.log.view', 'ta.log.create'] });
    const first = wrap();
    expect(await screen.findByRole('button', { name: /Thêm log/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Hủy log/ })).toBeNull();
    first.unmount();

    signIn({ permissions: ['ta.log.view', 'ta.log.delete'] });
    wrap();
    expect(await screen.findByRole('button', { name: 'Hủy log 01/12/2026 08:03 của Nguyễn Văn A (NV001)' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thêm log/ })).toBeNull();
  });

  it('log đã hủy không có nút hủy nữa', async () => {
    vi.spyOn(taLogService, 'listLogs').mockResolvedValue(paged([voided()]));
    wrap();

    expect(await screen.findByText('01/12/2026 17:30')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Hủy log/ })).toBeNull();
  });

  it('hủy log: phải nhập lý do; có lý do thì gọi API với lý do đã bỏ khoảng trắng thừa rồi tải lại danh sách', async () => {
    const listLogs = vi.spyOn(taLogService, 'listLogs').mockResolvedValue(paged([log()]));
    const voidLog = vi.spyOn(taLogService, 'voidLog').mockResolvedValue(undefined as any);
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: 'Hủy log 01/12/2026 08:03 của Nguyễn Văn A (NV001)' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Hủy log chấm công?')).toBeInTheDocument();
    expect(within(dialog).getByText('01/12/2026 08:03')).toBeInTheDocument();
    expect(within(dialog).getByText(/không xóa/i)).toBeInTheDocument();

    // Chưa có lý do: không gọi API, báo ngay tại ô lý do.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy log' }));
    expect(await within(dialog).findByText('Phải nhập lý do hủy log.')).toBeInTheDocument();
    expect(voidLog).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText(/Lý do hủy/), { target: { value: '  Nhập nhầm giờ  ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy log' }));

    await waitFor(() => expect(voidLog).toHaveBeenCalledWith('l1', { reason: 'Nhập nhầm giờ' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(listLogs.mock.calls.length).toBeGreaterThanOrEqual(2));
  });

  it('hủy log mà người khác vừa hủy trước (409): tải lại danh sách, đóng hộp thoại, dòng hiện "Đã hủy"', async () => {
    vi.spyOn(taLogService, 'listLogs')
      .mockResolvedValueOnce(paged([log()]))
      .mockResolvedValue(paged([log({ status: 'Voided', voidReason: 'Người khác hủy', voidedByName: 'Lê HR' })]));
    vi.spyOn(taLogService, 'voidLog').mockRejectedValue(Object.assign(new Error('Log này vừa được người khác hủy.'), { status: 409, code: 'CONCURRENCY_CONFLICT' }));
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: 'Hủy log 01/12/2026 08:03 của Nguyễn Văn A (NV001)' }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.change(within(dialog).getByLabelText(/Lý do hủy/), { target: { value: 'Nhập nhầm giờ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy log' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(cell('status', 'l1')).toHaveTextContent('Đã hủy'));
    expect(cell('void', 'l1')).toHaveTextContent('Người khác hủy');
  });

  it('403 khi tải danh sách: báo rõ không có quyền thay vì lưới trống', async () => {
    vi.spyOn(taLogService, 'listLogs').mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403 }));
    wrap();

    expect(await screen.findByText('Bạn không có quyền xem nội dung này')).toBeInTheDocument();
  });

  it('lỗi khác khi tải: có nút Thử lại và tải lại được', async () => {
    const listLogs = vi
      .spyOn(taLogService, 'listLogs')
      .mockRejectedValueOnce(Object.assign(new Error('Lỗi máy chủ'), { status: 500, traceId: 'trace-500' }))
      .mockResolvedValue(paged([log()]));
    wrap();

    expect(await screen.findByText('Không tải được log chấm công')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/ }));
    expect(await screen.findByText('01/12/2026 08:03')).toBeInTheDocument();
    expect(listLogs).toHaveBeenCalledTimes(2);
  });

  it('trống: không lọc thì mời thêm log; đang lọc thì có nút xoá bộ lọc', async () => {
    const listLogs = vi.spyOn(taLogService, 'listLogs').mockResolvedValue(paged([]));
    const first = wrap();
    expect(await screen.findByText('Chưa có log chấm công nào')).toBeInTheDocument();
    first.unmount();

    wrap('/ta/logs?tab=logs&src=Manual&oz=1');
    expect(await screen.findByText('Không có log khớp bộ lọc')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Xoá bộ lọc' }));
    await waitFor(() => expect(listLogs).toHaveBeenLastCalledWith(DEFAULT_QUERY));
    expect(await screen.findByText('Chưa có log chấm công nào')).toBeInTheDocument();
  });

  it('đổi tab thì bỏ bộ lọc của tab cũ', async () => {
    vi.spyOn(taLogService, 'listLogs').mockResolvedValue(paged([log()]));
    const listProfiles = vi.spyOn(taLogService, 'listProfiles').mockResolvedValue(paged([]) as any);
    wrap('/ta/logs?tab=logs&le=le1&src=Manual');
    await screen.findByText('01/12/2026 08:03');

    fireEvent.click(screen.getByRole('tab', { name: /Hồ sơ chấm công/ }));

    await waitFor(() => expect(listProfiles).toHaveBeenCalledWith(expect.objectContaining({ legalEntityId: undefined })));
  });
});

describe('TaLogPage — thêm log bằng tay', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    signIn({ isAdmin: true });
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as any);
    vi.spyOn(employeeService, 'getLookup').mockResolvedValue([
      { id: 'e1', employeeCode: 'NV001', fullName: 'Nguyễn Văn A', department: 'Phòng Kế toán', legalEntityName: 'SHD Việt Nam' },
    ] as any);
    vi.spyOn(taLogService, 'listLogs').mockResolvedValue(paged([log()]));
  });

  /** Mở ngăn kéo từ danh sách đang lọc theo nhân viên e1 (nhân viên được chọn sẵn) và nhập giờ. */
  const openAndType = async (text: string) => {
    wrap('/ta/logs?tab=logs&emp=e1');
    fireEvent.click(await screen.findByRole('button', { name: /Thêm log/ }));
    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).getByText('Thêm log chấm công')).toBeInTheDocument();
    const input = within(drawer).getByPlaceholderText('dd/MM/yyyy HH:mm');
    fireEvent.change(input, { target: { value: text } });
    fireEvent.blur(input);
    return drawer;
  };

  it('gửi nhân viên và giờ địa phương không kèm múi giờ (tới phút); lưu xong thì đóng và tải lại danh sách', async () => {
    const addLog = vi.spyOn(taLogService, 'addLog').mockResolvedValue('new-id' as any);
    const drawer = await openAndType('01/12/2026 08:03');

    fireEvent.click(within(drawer).getByRole('button', { name: 'Thêm log' }));

    await waitFor(() => expect(addLog).toHaveBeenCalledWith({ employeeId: 'e1', logTime: '2026-12-01T08:03:00' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('thiếu nhân viên hoặc giờ: báo tại ô, không gọi API', async () => {
    const addLog = vi.spyOn(taLogService, 'addLog').mockResolvedValue('new-id' as any);
    wrap();
    fireEvent.click(await screen.findByRole('button', { name: /Thêm log/ }));
    const drawer = await screen.findByRole('dialog');

    fireEvent.click(within(drawer).getByRole('button', { name: 'Thêm log' }));

    expect(await within(drawer).findByText('Phải chọn nhân viên.')).toBeInTheDocument();
    expect(within(drawer).getByText('Phải nhập ngày và giờ chấm công.')).toBeInTheDocument();
    expect(addLog).not.toHaveBeenCalled();
  });

  it('trùng log (409 DUPLICATE_LOG): báo ngay tại ô giờ, ngăn kéo vẫn mở để sửa', async () => {
    const message = 'Nhân viên NV001 đã có log chấm công lúc 08:03 ngày 01/12/2026. Mỗi phút chỉ nhận một log còn hiệu lực.';
    vi.spyOn(taLogService, 'addLog').mockRejectedValue(Object.assign(new Error(message), { status: 409, code: 'DUPLICATE_LOG' }));
    const drawer = await openAndType('01/12/2026 08:03');

    fireEvent.click(within(drawer).getByRole('button', { name: 'Thêm log' }));

    expect(await within(drawer).findByText(message)).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('403 khi lưu: báo rõ không có quyền trong ngăn kéo', async () => {
    vi.spyOn(taLogService, 'addLog').mockRejectedValue(Object.assign(new Error('Bạn không có quyền ta.log.create tại pháp nhân của nhân viên này.'), { status: 403, code: 'FORBIDDEN' }));
    const drawer = await openAndType('01/12/2026 08:03');

    fireEvent.click(within(drawer).getByRole('button', { name: 'Thêm log' }));

    expect(await within(drawer).findByText('Bạn không có quyền thực hiện thao tác này')).toBeInTheDocument();
  });

  it('không tải được danh sách nhân viên: nói rõ cần quyền xem hồ sơ nhân sự (Q-PERM-2)', async () => {
    vi.spyOn(employeeService, 'getLookup').mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403 }));
    wrap();
    fireEvent.click(await screen.findByRole('button', { name: /Thêm log/ }));
    const drawer = await screen.findByRole('dialog');

    expect(await within(drawer).findByText(/hrm\.employee\.view/)).toBeInTheDocument();
  });
});

describe('TaLogPage — xuất log ra Excel (T09)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as any);
    vi.spyOn(employeeService, 'getLookup').mockResolvedValue([
      { id: 'e1', employeeCode: 'NV001', fullName: 'Nguyễn Văn A', department: 'Phòng Kế toán', legalEntityName: 'SHD Việt Nam' },
    ] as any);
    vi.spyOn(taLogService, 'listLogs').mockResolvedValue(paged([log()]));
  });

  const FILTERED = '/ta/logs?tab=logs&le=le1&emp=e1&from=2026-12-01&to=2026-12-31&src=Manual&st=Active&oz=1&sort=time&dir=desc&page=2&size=50';

  it('quyền xuất độc lập: có xem / thêm / nhập / hủy mà không có ta.log.export thì không có nút xuất', async () => {
    signIn({ permissions: ['ta.log.view', 'ta.log.create', 'ta.log.import', 'ta.log.delete'] });
    wrap(FILTERED);

    expect(await screen.findByText('01/12/2026 08:03')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xuất Excel' })).toBeNull();
  });

  it('có ta.log.export: xuất đúng bộ lọc hiện tại (không gửi trang, cỡ trang, sắp xếp) và báo thành công', async () => {
    signIn({ permissions: ['ta.log.view', 'ta.log.export'] });
    const exportLogs = vi.spyOn(taLogService, 'exportLogs').mockResolvedValue(undefined);
    const success = vi.spyOn(toast, 'success');
    wrap(FILTERED);

    fireEvent.click(await screen.findByRole('button', { name: 'Xuất Excel' }));

    await waitFor(() =>
      expect(exportLogs).toHaveBeenCalledWith({
        legalEntityId: 'le1', employeeId: 'e1', fromDate: '2026-12-01', toDate: '2026-12-31', source: 'Manual', status: 'Active', isOutOfZone: true,
      })
    );
    await waitFor(() => expect(success).toHaveBeenCalledWith('Đã xuất log chấm công ra Excel.'));
  });

  it('chưa chọn khoảng ngày: nhắc chọn "Từ ngày" và "Đến ngày", không gọi API', async () => {
    signIn({ permissions: ['ta.log.view', 'ta.log.export'] });
    const exportLogs = vi.spyOn(taLogService, 'exportLogs').mockResolvedValue(undefined);
    const warning = vi.spyOn(toast, 'warning');
    wrap('/ta/logs?tab=logs&from=2026-12-01');

    fireEvent.click(await screen.findByRole('button', { name: 'Xuất Excel' }));

    expect(warning).toHaveBeenCalledWith(expect.stringMatching(/Từ ngày.*Đến ngày/));
    expect(exportLogs).not.toHaveBeenCalled();
  });

  it('vượt giới hạn số dòng (400 EXPORT_TOO_LARGE): hiện nguyên thông điệp của máy chủ', async () => {
    signIn({ permissions: ['ta.log.view', 'ta.log.export'] });
    const message = 'Bộ lọc hiện tại khớp 25.000 log, vượt giới hạn 20.000 log mỗi lần xuất. Hãy thu hẹp khoảng ngày hoặc chọn pháp nhân / nhân viên rồi xuất lại.';
    vi.spyOn(taLogService, 'exportLogs').mockRejectedValue(Object.assign(new Error(message), { status: 400 }));
    const error = vi.spyOn(toast, 'error');
    wrap(FILTERED);

    fireEvent.click(await screen.findByRole('button', { name: 'Xuất Excel' }));

    await waitFor(() => expect(error).toHaveBeenCalledWith(message));
  });

  it('403 khi xuất: báo không có quyền', async () => {
    signIn({ permissions: ['ta.log.view', 'ta.log.export'] });
    vi.spyOn(taLogService, 'exportLogs').mockRejectedValue(Object.assign(new Error('Bạn không có quyền tải tệp này.'), { status: 403 }));
    const error = vi.spyOn(toast, 'error');
    wrap(FILTERED);

    fireEvent.click(await screen.findByRole('button', { name: 'Xuất Excel' }));

    await waitFor(() => expect(error).toHaveBeenCalledWith(expect.stringMatching(/quyền/)));
  });
});
