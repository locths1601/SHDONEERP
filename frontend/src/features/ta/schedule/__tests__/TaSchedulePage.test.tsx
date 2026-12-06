import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { employeeService } from '@/services/employeeService';
import { taScheduleService } from '../services/taScheduleService';
import { taSetupService } from '../../setup';
import type { TaDailyOverride, TaResolvedScheduleDay, TaScheduleAssignment } from '../types';
import { isoDayOfWeek, toIsoDate } from '../../shared';
import { TaSchedulePage } from '../pages/TaSchedulePage';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const day = (workDate: string, isoDay: number, over: Partial<TaResolvedScheduleDay> = {}): TaResolvedScheduleDay => ({
  workDate: `${workDate}T00:00:00`,
  isoDayOfWeek: isoDay,
  legalEntityName: 'SHD Việt Nam',
  branchName: 'CN Hà Nội',
  orgUnitName: 'Phòng Kế toán',
  hasEmployment: true,
  source: 'Employee',
  requiredOneShift: true,
  weeklyPatternCode: 'W_T2T6',
  dailyPatternCode: 'D_HC',
  shiftCode: 'HC',
  shiftName: 'Hành chính',
  shiftCardCount: 1,
  startOffsetMinutes: 480,
  endOffsetMinutes: 1020,
  isCompensatoryWorkingDay: false,
  dayType: 'Workday',
  ...over,
});

const assignment = (over: Partial<TaScheduleAssignment> = {}): TaScheduleAssignment => ({
  id: 'a1',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  scopeType: 'OrgUnit',
  scopeId: 'ou1',
  scopeCode: 'KT',
  scopeName: 'Phòng Kế toán',
  weeklyPatternId: 'w1',
  weeklyPatternCode: 'W_T2T6',
  weeklyPatternName: 'Thứ 2 – Thứ 6',
  effectiveFrom: '2026-12-01T00:00:00',
  effectiveTo: null,
  note: null,
  rowVersionBase64: 'rv',
  ...over,
});

const override = (over: Partial<TaDailyOverride> = {}): TaDailyOverride => ({
  id: 'o1',
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  workDate: '2026-12-02T00:00:00',
  dailyPatternId: 'd2',
  dailyPatternCode: 'D_CD',
  dailyPatternName: 'Ca đêm',
  shiftCode: 'CD',
  shiftName: 'Ca đêm',
  source: 'Import',
  reason: 'Hỗ trợ kho',
  rowVersionBase64: 'rv1',
  ...over,
});

const paged = <T,>(items: T[]) => ({ items, page: 1, pageSize: 20, totalItems: items.length, totalPages: 1 });

const wrap = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <TaSchedulePage />
      </MemoryRouter>
    </QueryClientProvider>
  );

describe('TaSchedulePage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: true, permissions: [], roles: [] } as any });
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as any);
    vi.spyOn(employeeService, 'getLookup').mockResolvedValue([
      { id: 'e1', employeeCode: 'NV001', fullName: 'Nguyễn Văn A', department: 'Kế toán' },
    ] as any);
    // Mẫu tuần / mẫu ngày chỉ dùng cho tooltip tóm tắt — không gọi mạng thật trong test.
    vi.spyOn(taSetupService, 'list').mockResolvedValue([]);
  });

  it('Lịch nhân viên: tải lịch cả tháng và hiển thị giờ ca, nguồn lịch, ngày lễ', async () => {
    const getResolved = vi.spyOn(taScheduleService, 'getResolved').mockResolvedValue([
      day('2026-12-01', 2),
      day('2026-12-02', 3, { source: 'DailyOverride', overrideSource: 'Manual', overrideReason: 'Hỗ trợ kho', shiftCode: 'CD', shiftName: 'Ca đêm', startOffsetMinutes: 1320, endOffsetMinutes: 1800 }),
      day('2026-12-05', 6, { source: 'OrgUnit', shiftCode: null, shiftName: null, startOffsetMinutes: null, endOffsetMinutes: null, dailyPatternCode: 'OFF', dayType: 'Weekend' }),
      day('2026-12-24', 4, { holidayName: 'Nghỉ lễ công ty', dayType: 'Holiday' }),
      day('2026-12-31', 4, { source: 'None', shiftCode: null, dayType: null, dailyPatternCode: null }),
    ]);
    wrap('/ta/schedule?tab=calendar&emp=e1&month=2026-12');

    await waitFor(() => expect(getResolved).toHaveBeenCalledWith('e1', '2026-12-01', '2026-12-31'));
    // Lưới tháng (≥ md) và danh sách (điện thoại) cùng được dựng; CSS quyết định cái nào hiện.
    expect((await screen.findAllByText('08:00 – 17:00')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('22:00 – 06:00 (+1)').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Đổi ca').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Nghỉ lễ công ty').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Chưa gán lịch').length).toBeGreaterThan(0);
    expect(screen.getByTestId('ta-resolved-grid')).toBeInTheDocument();
    expect(screen.getByTestId('ta-resolved-list')).toBeInTheDocument();
    expect(screen.getByTestId('ta-day-2026-12-24')).toHaveTextContent('Nghỉ lễ công ty');
    // Tháng hiển thị tiếng Việt (ô chọn tháng), không dùng input type=month của trình duyệt.
    expect(screen.getByText('Tháng 12/2026')).toBeInTheDocument();
    expect(document.querySelector('input[type="month"]')).toBeNull();

    // Kiểu xem là nhóm radio thật; tóm tắt nằm trong các chip trạng thái.
    const modes = screen.getByRole('radiogroup', { name: 'Kiểu xem' });
    expect(within(modes).getByRole('radio', { name: 'Theo tháng' })).toHaveAttribute('aria-checked', 'true');
    const summary = screen.getByTestId('ta-resolved-summary');
    expect(summary).toHaveTextContent('Đi làm: 2');
    expect(summary).toHaveTextContent('Lễ: 1');
    expect(summary).toHaveTextContent('Chưa gán: 1');
    // Ngày lễ 24/12 có ca (1 công) → tính công lễ và cộng vào công chuẩn (PO chốt 2026-12-05).
    expect(summary).toHaveTextContent('Công lễ: 1');
    expect(summary).toHaveTextContent('Công chuẩn: 3');

    // Tiêu đề lịch dùng EmployeeNameTag: tên + mã + nút liên hệ nhanh.
    expect(screen.getByRole('button', { name: 'Liên hệ nhanh với Nguyễn Văn A' })).toBeInTheDocument();

    // Ô ngày có nhãn đọc được và mở chi tiết khi bấm.
    const cell = screen.getByTestId('ta-day-2026-12-02');
    expect(cell.getAttribute('aria-label')).toContain('Thứ 4, 02/12/2026');
    expect(cell.getAttribute('aria-label')).toContain('Ca CD (Ca đêm) 22:00 – 06:00 (+1), 1 công');
    expect(cell.getAttribute('aria-label')).toContain('lý do: Hỗ trợ kho');
    fireEvent.click(cell);
    const detail = await screen.findByTestId('ta-day-detail');
    expect(detail).toHaveTextContent('Lý do đổi ca');
    expect(detail).toHaveTextContent('Hỗ trợ kho');
    expect(detail).toHaveTextContent('Đổi ca theo ngày');
  });

  it('Lịch nhân viên: tô nổi hôm nay', async () => {
    const today = toIsoDate(new Date());
    vi.spyOn(taScheduleService, 'getResolved').mockResolvedValue([day(today, isoDayOfWeek(today))]);
    wrap(`/ta/schedule?tab=calendar&emp=e1&month=${today.slice(0, 7)}`);

    const cell = await screen.findByTestId(`ta-day-${today}`);
    expect(cell).toHaveAttribute('data-today', 'true');
    expect(cell.getAttribute('aria-label')).toContain('(hôm nay)');
  });

  it('Lịch nhân viên: chưa chọn nhân viên thì không gọi API', async () => {
    const getResolved = vi.spyOn(taScheduleService, 'getResolved').mockResolvedValue([]);
    wrap('/ta/schedule?tab=calendar');
    expect(await screen.findByText('Chọn nhân viên để xem lịch')).toBeInTheDocument();
    expect(getResolved).not.toHaveBeenCalled();
  });

  it('Lịch nhân viên: 403 báo rõ không có quyền; đang tải hiện khung xương dạng lịch', async () => {
    let reject: (e: unknown) => void = () => {};
    vi.spyOn(taScheduleService, 'getResolved').mockImplementation(() => new Promise((_res, rej) => (reject = rej)));
    wrap('/ta/schedule?tab=calendar&emp=e1&month=2026-12');

    expect(await screen.findByTestId('ta-resolved-skeleton')).toBeInTheDocument();
    reject(Object.assign(new Error('Forbidden'), { status: 403 }));
    expect(await screen.findByText('Bạn không có quyền xem nội dung này')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thử lại/ })).toBeNull();
  });

  it('Gán lịch: lưới phân trang server với phạm vi, hiệu lực, trạng thái và chip bộ lọc', async () => {
    const listAssignments = vi.spyOn(taScheduleService, 'listAssignments').mockResolvedValue(
      paged([
        assignment(),
        assignment({ id: 'a2', scopeType: 'Employee', scopeId: 'e1', scopeCode: 'NV001', scopeName: 'Nguyễn Văn A', effectiveFrom: '2020-01-01T00:00:00', effectiveTo: '2020-12-31T00:00:00' }),
        assignment({ id: 'a3', scopeType: 'Global', scopeId: null, scopeCode: null, scopeName: null, effectiveFrom: '2099-01-01T00:00:00' }),
      ])
    );
    wrap('/ta/schedule?tab=assignments&scope=OrgUnit&on=2026-12-05');

    expect(await screen.findByText('Phòng Kế toán')).toBeInTheDocument();
    expect(screen.getByText('01/12/2026', { exact: false })).toBeInTheDocument();
    expect(listAssignments).toHaveBeenCalledWith(expect.objectContaining({ scopeType: 'OrgUnit', activeOn: '2026-12-05', pageNumber: 1, pageSize: 20 }));

    // Trạng thái hiệu lực suy từ khoảng ngày so với hôm nay.
    expect(screen.getByText('Đã kết thúc')).toBeInTheDocument();
    expect(screen.getByText('Sắp hiệu lực')).toBeInTheDocument();
    // Phạm vi nhân viên dùng EmployeeNameTag (tên · mã · liên hệ nhanh).
    expect(screen.getByRole('button', { name: 'Liên hệ nhanh với Nguyễn Văn A' })).toBeInTheDocument();
    expect(screen.getByText('NV001')).toBeInTheDocument();

    // Bộ lọc đang áp dụng hiện thành chip cùng hàng toolbar; gỡ chip thì gọi lại API không còn bộ lọc đó.
    expect(screen.getByText('Phạm vi: Đơn vị')).toBeInTheDocument();
    const dateChip = screen.getByText('Hiệu lực ngày 05/12/2026');
    fireEvent.click(within(dateChip.parentElement as HTMLElement).getByRole('button', { name: 'Bỏ bộ lọc này' }));
    await waitFor(() => expect(listAssignments).toHaveBeenLastCalledWith(expect.objectContaining({ scopeType: 'OrgUnit', activeOn: undefined })));
    fireEvent.click(screen.getByRole('button', { name: 'Xoá tất cả bộ lọc' }));
    await waitFor(() => expect(listAssignments).toHaveBeenLastCalledWith(expect.objectContaining({ scopeType: undefined, activeOn: undefined })));
  });

  it('Gán lịch: hộp thoại xoá nêu rõ phạm vi, mẫu, ngày và hậu quả', async () => {
    vi.spyOn(taScheduleService, 'listAssignments').mockResolvedValue(paged([assignment()]));
    const deleteAssignment = vi.spyOn(taScheduleService, 'deleteAssignment').mockResolvedValue(undefined);
    wrap('/ta/schedule?tab=assignments');

    fireEvent.click(await screen.findByRole('button', { name: 'Xoá gán lịch đơn vị Phòng Kế toán' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Xoá gán lịch?');
    expect(dialog).toHaveTextContent('Phòng Kế toán');
    expect(dialog).toHaveTextContent('W_T2T6');
    expect(dialog).toHaveTextContent('01/12/2026 → không hạn');
    expect(dialog).toHaveTextContent('mọi nhân viên thuộc phạm vi này');
    expect(dialog).toHaveTextContent('Không hoàn tác được');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Xoá gán lịch' }));
    await waitFor(() => expect(deleteAssignment).toHaveBeenCalledWith('a1', 'rv'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('Đổi ca: tên nhân viên dùng EmployeeNameTag, nguồn có nhãn màu, xoá gặp 409 thì tải lại và xác nhận lại với phiên bản mới', async () => {
    const listDailyOverrides = vi.spyOn(taScheduleService, 'listDailyOverrides').mockResolvedValue(paged([override()]));
    const deleteDailyOverride = vi
      .spyOn(taScheduleService, 'deleteDailyOverride')
      .mockRejectedValueOnce(Object.assign(new Error('Dữ liệu đã thay đổi'), { status: 409, code: 'CONCURRENCY_CONFLICT' }))
      .mockResolvedValueOnce(undefined);
    wrap('/ta/schedule?tab=overrides&from=2026-12-01&to=2026-12-31');

    expect(await screen.findByText('Nguyễn Văn A')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Liên hệ nhanh với Nguyễn Văn A' })).toBeInTheDocument();
    expect(screen.getByText('Nhập Excel')).toBeInTheDocument();
    expect(screen.getByText('Ngày 01/12/2026 → 31/12/2026')).toBeInTheDocument();
    expect(listDailyOverrides).toHaveBeenCalledWith(expect.objectContaining({ fromDate: '2026-12-01', toDate: '2026-12-31' }));

    fireEvent.click(screen.getByRole('button', { name: 'Xoá đổi ca Nguyễn Văn A NV001 ngày 02/12/2026' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Thứ 4, 02/12/2026');
    expect(dialog).toHaveTextContent('quay về lịch tuần đã gán');

    // Người khác vừa sửa → server trả 409; danh sách tải lại với rowVersion mới.
    listDailyOverrides.mockResolvedValue(paged([override({ rowVersionBase64: 'rv2', reason: 'Đã đổi lý do' })]));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xoá đổi ca' }));
    await waitFor(() => expect(deleteDailyOverride).toHaveBeenCalledWith('o1', 'rv1'));
    expect(await within(dialog).findByText(/Dữ liệu vừa được người khác thay đổi/)).toBeInTheDocument();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();

    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Xoá đổi ca' }));
    await waitFor(() => expect(deleteDailyOverride).toHaveBeenLastCalledWith('o1', 'rv2'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('Sắp xếp phía server: đọc sort/dir trên URL và gửi sortBy/sortOrder theo cột của SP; cột lạ bị bỏ qua', async () => {
    const listDailyOverrides = vi.spyOn(taScheduleService, 'listDailyOverrides').mockResolvedValue(paged([override()]));
    const first = wrap('/ta/schedule?tab=overrides&sort=employee&dir=desc');
    await waitFor(() =>
      expect(listDailyOverrides).toHaveBeenCalledWith(expect.objectContaining({ sortBy: 'EmployeeName', sortOrder: 'DESC', pageNumber: 1 }))
    );
    first.unmount();

    const listAssignments = vi.spyOn(taScheduleService, 'listAssignments').mockResolvedValue(paged([assignment()]));
    const second = wrap('/ta/schedule?tab=assignments&sort=period');
    await waitFor(() => expect(listAssignments).toHaveBeenCalledWith(expect.objectContaining({ sortBy: 'EffectiveFrom', sortOrder: 'ASC' })));
    second.unmount();

    listAssignments.mockClear();
    wrap('/ta/schedule?tab=assignments&sort=note&dir=desc');
    await waitFor(() => expect(listAssignments).toHaveBeenCalled());
    expect(listAssignments).toHaveBeenLastCalledWith(expect.objectContaining({ sortBy: undefined, sortOrder: undefined }));
  });

  it('Nhập Excel là quyền riêng: chỉ có quyền sửa thì không thấy nút nhập; chỉ có quyền nhập thì không thấy đổi ca hàng loạt', async () => {
    vi.spyOn(taScheduleService, 'listDailyOverrides').mockResolvedValue(paged([override()]));

    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions: ['ta.schedule.view', 'ta.schedule.edit'], roles: [] } as any });
    const editor = wrap('/ta/schedule?tab=overrides');
    expect(await screen.findByRole('button', { name: 'Đổi ca hàng loạt' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nhập đổi ca từ Excel' })).toBeNull();
    editor.unmount();

    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions: ['ta.schedule.view', 'ta.schedule.import'], roles: [] } as any });
    wrap('/ta/schedule?tab=overrides');
    vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue(paged([]));
    vi.spyOn(taScheduleService, 'listOverrideImportPatterns').mockResolvedValue([]);
    fireEvent.click(await screen.findByRole('button', { name: 'Nhập đổi ca từ Excel' }));
    expect(screen.queryByRole('button', { name: 'Đổi ca hàng loạt' })).toBeNull();
    // T39: ngăn kéo mở ở tab lưới; tab tải tệp vẫn còn.
    expect(await screen.findByRole('radio', { name: 'Nhập trên lưới' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Tải tệp Excel' }));
    expect(await screen.findByText('Chưa chọn tệp')).toBeInTheDocument();
  });

  it('Nhập Excel chỉ có ở tab Bảng phân ca và Đổi ca theo ngày', async () => {
    vi.spyOn(taScheduleService, 'listAssignments').mockResolvedValue(paged([assignment()]));
    wrap('/ta/schedule?tab=assignments');

    expect(await screen.findByRole('button', { name: 'Gán lịch' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nhập đổi ca từ Excel' })).toBeNull();
  });
});
