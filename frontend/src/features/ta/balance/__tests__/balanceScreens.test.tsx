import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { orgUnitService } from '@/services/orgUnitService';
import { useAuthStore } from '@/stores/authStore';
import { EntitlementDrawer } from '../components/EntitlementDrawer';
import { EntitlementImportDrawer } from '../components/EntitlementImportDrawer';
import { MyLeaveBalancePanel } from '../components/MyLeaveBalancePanel';
import { TaLeaveBalancePage } from '../pages/TaLeaveBalancePage';
import { myTaLeaveBalanceService, taLeaveBalanceService } from '../services/taBalanceService';
import type { EntitlementTarget, TaEntitlementImportPreview, TaEntitlementImportRow, TaLeaveBalanceRow, TaLeaveEntitlement } from '../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const YEAR = new Date().getFullYear();

const balance = (over: Partial<TaLeaveBalanceRow> = {}): TaLeaveBalanceRow => ({
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  employeeStatus: 'Active',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  orgUnitId: 'ou1',
  orgUnitName: 'Phòng Kế toán',
  leaveTypeId: 'lt1',
  leaveTypeCode: 'PN',
  leaveTypeName: 'Phép năm',
  year: YEAR,
  entitledDays: 12,
  availableDays: 12,
  usedDays: 2,
  pendingDays: 0.625,
  remainingDays: 9.375,
  ...over,
});

const entitlement = (over: Partial<TaLeaveEntitlement> = {}): TaLeaveEntitlement => ({
  id: 'en1',
  employeeId: 'e1',
  legalEntityId: 'le1',
  leaveTypeId: 'lt1',
  year: YEAR,
  month: null,
  days: 12,
  note: null,
  createdAtUtc: '2026-01-02T02:00:00Z',
  updatedAtUtc: null,
  rowVersionBase64: 'rv-1',
  ...over,
});

const TARGET: EntitlementTarget = {
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  leaveTypeId: 'lt1',
  leaveTypeName: 'PN — Phép năm',
  year: YEAR,
};

const paged = <T,>(items: T[], total = items.length) => ({ items, page: 1, pageSize: 25, totalItems: total, totalPages: Math.max(1, Math.ceil(total / 25)) });

const apiError = (status: number, code: string | undefined, message: string) => Object.assign(new Error(message), { status, code });

const signIn = (user: { isAdmin?: boolean; permissions?: string[] }) =>
  useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions: [], roles: [], ...user } as any });

const wrap = (ui: React.ReactElement, url = '/') => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
  return queryClient;
};

beforeEach(() => {
  vi.restoreAllMocks();
  signIn({ isAdmin: true });
  vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as any);
  vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([{ id: 'ou1', code: 'KT', name: 'Phòng Kế toán', children: [] }] as any);
  vi.spyOn(taLeaveBalanceService, 'leaveTypes').mockResolvedValue([{ id: 'lt1', legalEntityId: null, legalEntityName: null, code: 'PN', name: 'Phép năm', isActive: true }]);
});

// =====================================================================================
describe('TaLeaveBalancePage — quỹ phép cho HR', () => {
  it('mỗi dòng một nhân viên × loại nghỉ: thẻ tên chuẩn, quỹ, đã nghỉ, chờ duyệt, còn lại; hết quỹ và âm quỹ có nhãn màu', async () => {
    const list = vi.spyOn(taLeaveBalanceService, 'list').mockResolvedValue(
      paged([
        balance(),
        balance({ employeeId: 'e2', employeeCode: 'NV002', employeeName: 'Trần Thị B', usedDays: 12, pendingDays: 0, remainingDays: 0 }),
        balance({ employeeId: 'e3', employeeCode: 'NV003', employeeName: 'Lê Văn C', entitledDays: 5, availableDays: 5, usedDays: 6.5, pendingDays: 0, remainingDays: -1.5 }),
      ])
    );
    wrap(<TaLeaveBalancePage />, '/ta/leave-balance');

    expect(screen.getByRole('heading', { level: 1, name: 'Quỹ phép' })).toBeInTheDocument();
    expect(await screen.findByText('Nguyễn Văn A')).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith({
      year: YEAR, legalEntityId: undefined, orgUnitId: undefined, leaveTypeId: undefined, searchTerm: undefined,
      sortBy: undefined, sortOrder: undefined, pageNumber: 1, pageSize: 25,
    });
    expect(screen.getByRole('button', { name: 'Liên hệ nhanh với Nguyễn Văn A' })).toBeInTheDocument();
    expect(screen.getByText('NV001')).toBeInTheDocument();

    const first = screen.getByTestId('ta-balance-remaining-NV001-PN');
    expect(first).toHaveTextContent('9,375');
    expect(within(first).queryByText('Hết quỹ')).toBeNull();
    expect(screen.getByText('0,625')).toBeInTheDocument(); // nghỉ theo giờ đang chờ duyệt giữ đủ 3 chữ số lẻ

    expect(within(screen.getByTestId('ta-balance-remaining-NV002-PN')).getByText('Hết quỹ')).toBeInTheDocument();
    const overdrawn = screen.getByTestId('ta-balance-remaining-NV003-PN');
    expect(within(overdrawn).getByText('Âm quỹ')).toBeInTheDocument();
    expect(overdrawn).toHaveTextContent('-1,5');
  });

  it('năm, bộ lọc, sắp xếp và cỡ trang đọc từ URL và gửi đúng tham số của API; chip đang lọc hiện cùng hàng', async () => {
    const list = vi.spyOn(taLeaveBalanceService, 'list').mockResolvedValue(paged([balance({ year: YEAR - 1 })], 60));
    wrap(<TaLeaveBalancePage />, `/ta/leave-balance?year=${YEAR - 1}&le=le1&ou=ou1&lt=lt1&q=an&sort=remaining&dir=desc&size=50`);

    await waitFor(() =>
      expect(list).toHaveBeenCalledWith({
        year: YEAR - 1, legalEntityId: 'le1', orgUnitId: 'ou1', leaveTypeId: 'lt1', searchTerm: 'an',
        sortBy: 'RemainingDays', sortOrder: 'DESC', pageNumber: 1, pageSize: 50,
      })
    );
    expect(await screen.findByText('Pháp nhân: SHD Việt Nam')).toBeInTheDocument();
    expect(await screen.findByText('Đơn vị: Phòng Kế toán')).toBeInTheDocument();
    expect(await screen.findByText('Loại nghỉ: Phép năm')).toBeInTheDocument();

    // Gỡ chip pháp nhân: bỏ luôn đơn vị và loại nghỉ (đều thuộc pháp nhân) và quay về trang 1; năm giữ nguyên.
    fireEvent.click(within(screen.getByText('Pháp nhân: SHD Việt Nam').parentElement as HTMLElement).getByRole('button', { name: 'Bỏ bộ lọc này' }));
    await waitFor(() =>
      expect(list).toHaveBeenLastCalledWith(
        expect.objectContaining({ year: YEAR - 1, legalEntityId: undefined, orgUnitId: undefined, leaveTypeId: undefined, searchTerm: 'an', pageNumber: 1 })
      )
    );
  });

  it('403 khi tải danh sách: báo rõ không có quyền thay vì lưới trống', async () => {
    vi.spyOn(taLeaveBalanceService, 'list').mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403 }));
    wrap(<TaLeaveBalancePage />, '/ta/leave-balance');

    expect(await screen.findByText('Bạn không có quyền xem nội dung này')).toBeInTheDocument();
  });

  it('lỗi khác khi tải: báo lỗi kèm nút thử lại', async () => {
    const list = vi.spyOn(taLeaveBalanceService, 'list').mockRejectedValueOnce(apiError(500, undefined, 'Máy chủ lỗi')).mockResolvedValue(paged([balance()]));
    wrap(<TaLeaveBalancePage />, '/ta/leave-balance');

    expect(await screen.findByText('Không tải được quỹ phép')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/ }));
    expect(await screen.findByText('Nguyễn Văn A')).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('chưa có quỹ nào: nói rõ năm đang xem và mời khai báo', async () => {
    vi.spyOn(taLeaveBalanceService, 'list').mockResolvedValue(paged([]));
    wrap(<TaLeaveBalancePage />, '/ta/leave-balance');

    expect(await screen.findByText(`Chưa có quỹ phép nào cho năm ${YEAR}`)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Khai báo quỹ/ }).length).toBeGreaterThan(0);
  });

  it.each([
    ['chỉ xem', ['ta.leave_balance.view'], false, false],
    ['xem + khai báo', ['ta.leave_balance.view', 'ta.leave_balance.edit'], true, false],
    ['xem + nhập', ['ta.leave_balance.view', 'ta.leave_balance.import'], false, true],
  ])('ba quyền độc lập — %s: nút khai báo và nút nhập Excel hiện đúng theo từng quyền', async (_label, permissions, canEdit, canImport) => {
    signIn({ permissions });
    vi.spyOn(taLeaveBalanceService, 'list').mockResolvedValue(paged([balance()]));
    wrap(<TaLeaveBalancePage />, '/ta/leave-balance');
    expect(await screen.findByText('Nguyễn Văn A')).toBeInTheDocument();

    expect(screen.queryAllByRole('button', { name: 'Khai báo quỹ' }).length > 0).toBe(canEdit);
    expect(screen.queryAllByRole('button', { name: 'Nhập Excel' }).length > 0).toBe(canImport);
    // Người chỉ xem vẫn mở được các dòng khai báo của một nhân viên (chỉ đọc).
    expect(screen.getByRole('button', { name: new RegExp(canEdit ? '^Khai báo quỹ của Nguyễn Văn A' : '^Xem các dòng khai báo của Nguyễn Văn A') })).toBeInTheDocument();
  });

  it('mở một dòng: ngăn kéo tải các dòng khai báo của đúng nhân viên, loại nghỉ và năm', async () => {
    vi.spyOn(taLeaveBalanceService, 'list').mockResolvedValue(paged([balance()]));
    const entitlements = vi.spyOn(taLeaveBalanceService, 'entitlements').mockResolvedValue([entitlement()]);
    wrap(<TaLeaveBalancePage />, '/ta/leave-balance');

    fireEvent.click(await screen.findByRole('button', { name: /^Khai báo quỹ của Nguyễn Văn A/ }));

    await waitFor(() => expect(entitlements).toHaveBeenCalledWith('e1', 'lt1', YEAR));
    expect(await screen.findByText('Quỹ phép của nhân viên')).toBeInTheDocument();
    expect(await screen.findByLabelText('Số ngày — Cả năm')).toHaveValue('12');
  });
});

// =====================================================================================
describe('EntitlementDrawer — khai báo quỹ của một nhân viên', () => {
  const open = (canEdit = true) =>
    wrap(<EntitlementDrawer isOpen onClose={vi.fn()} target={TARGET} legalEntities={[]} defaultYear={YEAR} canEdit={canEdit} />);

  const daysOf = (period: string) => screen.getByLabelText(`Số ngày — ${period}`) as HTMLInputElement;

  it('liệt kê dòng cả năm trước rồi các tháng; lưu một dòng gửi số ngày, ghi chú và phiên bản của chính dòng đó', async () => {
    vi.spyOn(taLeaveBalanceService, 'entitlements').mockResolvedValue([
      entitlement({ id: 'en3', month: 3, days: 1, rowVersionBase64: 'rv-3' }),
      entitlement(),
    ]);
    const update = vi.spyOn(taLeaveBalanceService, 'updateEntitlement').mockResolvedValue(undefined);
    open();

    expect(await screen.findByTestId('ta-entitlement-row-year')).toBeInTheDocument();
    const rows = screen.getAllByTestId(/^ta-entitlement-row-/);
    expect(rows.map((r) => r.getAttribute('data-testid'))).toEqual(['ta-entitlement-row-year', 'ta-entitlement-row-3']);
    expect(screen.getByText(new RegExp(`Tổng quỹ năm ${YEAR}: 13 ngày`))).toBeInTheDocument();
    expect(screen.getByText('Dùng được từ tháng 3')).toBeInTheDocument();

    // Chưa sửa gì thì chưa lưu được.
    expect(screen.getByRole('button', { name: 'Lưu dòng Cả năm' })).toBeDisabled();

    fireEvent.change(daysOf('Cả năm'), { target: { value: '14,5' } });
    fireEvent.change(screen.getByLabelText('Ghi chú — Cả năm'), { target: { value: ' Thâm niên ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu dòng Cả năm' }));

    await waitFor(() => expect(update).toHaveBeenCalledWith('en1', { days: 14.5, note: 'Thâm niên', rowVersionBase64: 'rv-1' }));
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('số ngày sai: báo lỗi tại ô, không gọi API', async () => {
    vi.spyOn(taLeaveBalanceService, 'entitlements').mockResolvedValue([entitlement()]);
    const update = vi.spyOn(taLeaveBalanceService, 'updateEntitlement').mockResolvedValue(undefined);
    open();

    fireEvent.change(await screen.findByLabelText('Số ngày — Cả năm'), { target: { value: '1,234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu dòng Cả năm' }));

    expect(await screen.findByText('Số ngày tối đa 2 chữ số thập phân.')).toBeInTheDocument();
    expect(update).not.toHaveBeenCalled();
  });

  it('phiên bản cũ (409): cảnh báo tại dòng, giữ nội dung đang gõ; "Tải lại mới nhất" nạp bản mới và lưu lại bằng phiên bản mới', async () => {
    vi.spyOn(taLeaveBalanceService, 'entitlements')
      .mockResolvedValueOnce([entitlement()])
      .mockResolvedValue([entitlement({ days: 15, note: 'HR khác vừa sửa', rowVersionBase64: 'rv-2' })]);
    const update = vi
      .spyOn(taLeaveBalanceService, 'updateEntitlement')
      .mockRejectedValueOnce(apiError(409, 'CONCURRENCY_CONFLICT', 'Dữ liệu đã bị người khác thay đổi.'))
      .mockResolvedValue(undefined);
    open();

    fireEvent.change(await screen.findByLabelText('Số ngày — Cả năm'), { target: { value: '14' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu dòng Cả năm' }));

    const reload = await screen.findByRole('button', { name: /Tải lại mới nhất/ });
    expect(daysOf('Cả năm').value).toBe('14'); // không bị bản mới ghi đè khi chưa bấm tải lại
    await waitFor(() => expect(reload).toBeEnabled());
    fireEvent.click(reload);

    await waitFor(() => expect(daysOf('Cả năm').value).toBe('15'));
    expect((screen.getByLabelText('Ghi chú — Cả năm') as HTMLInputElement).value).toBe('HR khác vừa sửa');
    expect(screen.queryByRole('button', { name: /Tải lại mới nhất/ })).toBeNull();

    fireEvent.change(daysOf('Cả năm'), { target: { value: '16' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu dòng Cả năm' }));
    await waitFor(() => expect(update).toHaveBeenLastCalledWith('en1', { days: 16, note: 'HR khác vừa sửa', rowVersionBase64: 'rv-2' }));
  });

  it('403 khi lưu: báo không có quyền ngay tại dòng', async () => {
    vi.spyOn(taLeaveBalanceService, 'entitlements').mockResolvedValue([entitlement()]);
    vi.spyOn(taLeaveBalanceService, 'updateEntitlement').mockRejectedValue(apiError(403, 'FORBIDDEN', 'Bạn không có quyền ta.leave_balance.edit tại pháp nhân của dòng khai báo này.'));
    open();

    fireEvent.change(await screen.findByLabelText('Số ngày — Cả năm'), { target: { value: '14' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu dòng Cả năm' }));

    expect(await screen.findByText('Bạn không có quyền thực hiện thao tác này')).toBeInTheDocument();
  });

  it('thêm dòng: kỳ mặc định là kỳ còn trống đầu tiên; số ngày sai thì không gọi API; hợp lệ thì gửi đúng khóa của dòng', async () => {
    vi.spyOn(taLeaveBalanceService, 'entitlements').mockResolvedValue([entitlement()]); // đã có dòng cả năm → kỳ trống đầu tiên là tháng 1
    const create = vi.spyOn(taLeaveBalanceService, 'createEntitlement').mockResolvedValue('new-id');
    open();
    await screen.findByTestId('ta-entitlement-row-year');

    const section = screen.getByRole('region', { name: 'Thêm dòng' });
    const days = within(section).getByLabelText(/^Số ngày/) as HTMLInputElement;
    fireEvent.click(within(section).getByRole('button', { name: /Thêm dòng/ }));
    expect(await within(section).findByText('Số ngày không được để trống.')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();

    fireEvent.change(days, { target: { value: '1,5' } });
    fireEvent.change(within(section).getByLabelText('Ghi chú'), { target: { value: 'Vào giữa năm' } });
    fireEvent.click(within(section).getByRole('button', { name: /Thêm dòng/ }));

    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({ employeeId: 'e1', leaveTypeId: 'lt1', year: YEAR, month: 1, days: 1.5, note: 'Vào giữa năm' })
    );
    await waitFor(() => expect(days.value).toBe('')); // form thêm dòng được dọn sau khi thêm
  });

  it('chưa có dòng nào: trạng thái trống nói rõ nên thêm dòng nào; dòng đầu tiên mặc định là "Cả năm"', async () => {
    vi.spyOn(taLeaveBalanceService, 'entitlements').mockResolvedValue([]);
    const create = vi.spyOn(taLeaveBalanceService, 'createEntitlement').mockResolvedValue('new-id');
    open();

    expect(await screen.findByText('Chưa có dòng khai báo nào')).toBeInTheDocument();
    const section = screen.getByRole('region', { name: 'Thêm dòng' });
    fireEvent.change(within(section).getByLabelText(/^Số ngày/), { target: { value: '12' } });
    fireEvent.click(within(section).getByRole('button', { name: /Thêm dòng/ }));

    await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ month: null, days: 12, note: null })));
  });

  it('không có quyền khai báo: chỉ xem — ô bị khoá, không có nút lưu và không có form thêm dòng', async () => {
    vi.spyOn(taLeaveBalanceService, 'entitlements').mockResolvedValue([entitlement()]);
    open(false);

    expect(await screen.findByLabelText('Số ngày — Cả năm')).toBeDisabled();
    expect(screen.getByLabelText('Ghi chú — Cả năm')).toBeDisabled();
    expect(screen.queryByRole('button', { name: /^Lưu dòng/ })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Thêm dòng' })).toBeNull();
  });

  it('403 khi tải các dòng khai báo: báo không có quyền, không hiện form thêm dòng', async () => {
    vi.spyOn(taLeaveBalanceService, 'entitlements').mockRejectedValue(apiError(403, 'FORBIDDEN', 'Forbidden'));
    open();

    expect(await screen.findByText('Bạn không có quyền thực hiện thao tác này')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Thêm dòng' })).toBeNull();
  });
});

// =====================================================================================
describe('EntitlementImportDrawer — nhập quỹ phép từ Excel', () => {
  const importRow = (over: Partial<TaEntitlementImportRow> = {}): TaEntitlementImportRow => ({
    rowNumber: 2,
    employeeCode: 'NV001',
    employeeId: 'e1',
    employeeName: 'Nguyễn Văn A',
    legalEntityId: 'le1',
    legalEntityName: 'SHD Việt Nam',
    leaveTypeCode: 'PN',
    leaveTypeId: 'lt1',
    leaveTypeName: 'Phép năm',
    yearText: '2099',
    monthText: '',
    daysText: '12',
    year: 2099,
    month: null,
    days: 12,
    note: null,
    action: 'Create',
    currentDays: null,
    errors: [],
    isValid: true,
    ...over,
  });

  const previewOf = (rows: TaEntitlementImportRow[]): TaEntitlementImportPreview => {
    const valid = rows.filter((r) => r.isValid);
    return {
      fileName: 'quy-phep.xlsx',
      totalRows: rows.length,
      validRows: valid.length,
      errorRows: rows.length - valid.length,
      toCreate: valid.filter((r) => r.action === 'Create').length,
      toUpdate: valid.filter((r) => r.action === 'Update').length,
      employeeCount: 1,
      canCommit: valid.length === rows.length,
      rows,
    };
  };

  const file = () => new File(['x'], 'quy-phep.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const chooseFile = (f: File = file()) => {
    fireEvent.change(screen.getByLabelText('Tệp nhập quỹ phép'), { target: { files: [f] } });
    return f;
  };
  const saveButton = () => screen.getByRole('button', { name: /^Lưu/ });
  const setup = () => {
    const onClose = vi.fn();
    wrap(<EntitlementImportDrawer isOpen onClose={onClose} />);
    return { onClose };
  };

  it('chưa chọn tệp: hướng dẫn kèm nút chọn tệp và tải file mẫu; chưa lưu được', async () => {
    const template = vi.spyOn(taLeaveBalanceService, 'downloadImportTemplate').mockResolvedValue(undefined);
    setup();

    expect(screen.getByText('Chưa chọn tệp')).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Tải file mẫu' })[0]);
    await waitFor(() => expect(template).toHaveBeenCalledTimes(1));
  });

  it('tệp hợp lệ: xem trước dòng thêm mới / ghi đè rồi lưu CHÍNH tệp đó và đóng ngăn kéo', async () => {
    const preview = vi.spyOn(taLeaveBalanceService, 'previewImport').mockResolvedValue(
      previewOf([importRow(), importRow({ rowNumber: 3, month: 3, monthText: '3', days: 1.5, daysText: '1,5', action: 'Update', currentDays: 1 })])
    );
    const commit = vi.spyOn(taLeaveBalanceService, 'commitImport').mockResolvedValue({ created: 1, updated: 1, employeeCount: 1 });
    const { onClose } = setup();

    const chosen = chooseFile();

    await waitFor(() => expect(preview).toHaveBeenCalledWith(chosen));
    expect(await screen.findByText('Thêm mới')).toBeInTheDocument();
    expect(screen.getByText('Ghi đè')).toBeInTheDocument();
    expect(screen.getByText('2099 · Cả năm')).toBeInTheDocument();
    expect(screen.getByText('2099 · Tháng 03')).toBeInTheDocument();
    const summary = screen.getByTestId('ta-entitlement-import-summary');
    expect(summary).toHaveTextContent('2 dòng');
    expect(summary).toHaveTextContent('1 thêm mới');
    expect(summary).toHaveTextContent('1 ghi đè');
    expect(summary).toHaveTextContent('0 lỗi');

    fireEvent.click(screen.getByRole('button', { name: 'Lưu 2 dòng quỹ phép' }));
    await waitFor(() => expect(commit).toHaveBeenCalledWith(chosen));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('tệp còn dòng lỗi: chỉ ra lỗi của từng dòng, nội dung ô sai, và không cho lưu', async () => {
    vi.spyOn(taLeaveBalanceService, 'previewImport').mockResolvedValue(
      previewOf([
        importRow(),
        importRow({ rowNumber: 3, days: null, daysText: 'mười hai', action: 'Create', errors: ['Số ngày "mười hai" không phải là số.'], isValid: false }),
      ])
    );
    const commit = vi.spyOn(taLeaveBalanceService, 'commitImport');
    setup();
    chooseFile();

    expect(await screen.findByText('Số ngày "mười hai" không phải là số.')).toBeInTheDocument();
    expect(screen.getByText('mười hai')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('không dòng nào được lưu');
    expect(saveButton()).toBeDisabled();
    expect(commit).not.toHaveBeenCalled();
  });

  it('403 khi xem trước (không có quyền nhập): báo không có quyền thay vì lưới lỗi', async () => {
    vi.spyOn(taLeaveBalanceService, 'previewImport').mockRejectedValue(apiError(403, 'FORBIDDEN', 'Bạn không có quyền ta.leave_balance.import.'));
    setup();
    chooseFile();

    expect(await screen.findByText('Bạn không có quyền thực hiện thao tác này')).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });
});

// =====================================================================================
describe('MyLeaveBalancePanel — quỹ phép của tôi', () => {
  it('hiện quỹ của người đăng nhập theo từng loại nghỉ; API không nhận mã nhân viên', async () => {
    const list = vi.spyOn(myTaLeaveBalanceService, 'list').mockResolvedValue([
      balance({ entitledDays: 8, availableDays: 7, usedDays: 2, pendingDays: 0.5, remainingDays: 4.5 }),
    ]);
    wrap(<MyLeaveBalancePanel />, '/me/leave-balance');

    expect(await screen.findByText('Phép năm')).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith(YEAR);
    expect(list.mock.calls[0]).toHaveLength(1);
    expect(screen.getByTestId('ta-my-balance-remaining-PN')).toHaveTextContent('4,5');
    expect(screen.getByText('8')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
    // Màn tự phục vụ chỉ đọc: không có nút khai báo / nhập.
    expect(screen.queryByRole('button', { name: /Khai báo quỹ|Nhập Excel/ })).toBeNull();
  });

  it('năm đọc từ URL (lbYear)', async () => {
    const list = vi.spyOn(myTaLeaveBalanceService, 'list').mockResolvedValue([]);
    wrap(<MyLeaveBalancePanel />, `/me/leave-balance?lbYear=${YEAR - 1}`);

    await waitFor(() => expect(list).toHaveBeenCalledWith(YEAR - 1));
    expect(await screen.findByText(`Bạn chưa có quỹ phép cho năm ${YEAR - 1}`)).toBeInTheDocument();
    // Từ năm khác quay về năm hiện tại bằng nút của trạng thái trống.
    fireEvent.click(screen.getByRole('button', { name: `Xem năm ${YEAR}` }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(YEAR));
  });

  it('chưa được khai báo quỹ: giải thích ai khai báo và phải làm gì', async () => {
    vi.spyOn(myTaLeaveBalanceService, 'list').mockResolvedValue([]);
    wrap(<MyLeaveBalancePanel />, '/me/leave-balance');

    expect(await screen.findByText(`Bạn chưa có quỹ phép cho năm ${YEAR}`)).toBeInTheDocument();
    expect(screen.getByText(/Phòng Nhân sự khai báo/)).toBeInTheDocument();
  });

  it('lỗi tải: báo lỗi kèm nút thử lại', async () => {
    const list = vi.spyOn(myTaLeaveBalanceService, 'list').mockRejectedValueOnce(apiError(500, undefined, 'Máy chủ lỗi')).mockResolvedValue([balance()]);
    wrap(<MyLeaveBalancePanel />, '/me/leave-balance');

    expect(await screen.findByText('Không tải được quỹ phép của bạn')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/ }));
    expect(await screen.findByText('Phép năm')).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
  });
});
