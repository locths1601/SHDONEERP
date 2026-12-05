import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { employeeService } from '@/services/employeeService';
import { orgUnitService } from '@/services/orgUnitService';
import { useAuthStore } from '@/stores/authStore';
import { taScheduleService } from '../services/taScheduleService';
import type { TaOverrideImportPreview, TaRosterQuery, TaRosterRow } from '../types';
import { OverrideImportDrawer } from '../components/OverrideImportDrawer';
import { rosterDates } from '../utils/roster';
import { cellKey, type GridEntryScope } from '../utils/gridEntry';

/**
 * T40 — trong lưới nhập đổi ca: đổi khoảng ngày, thêm nhân viên (chọn từng người / cả đơn vị), bỏ nhân viên khỏi lưới.
 * Ô đã sửa còn thấy được giữ nguyên, ô sắp mất thì hỏi trước, và mọi thay đổi buộc "Kiểm tra" lại trước khi "Lưu".
 */

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addEventListener: () => {},
  removeEventListener: () => {},
  addListener: () => {},
  removeListener: () => {},
  dispatchEvent: () => false,
})) as unknown as typeof window.matchMedia;

const D1 = '2026-12-07';
const D2 = '2026-12-08';
const SCOPE: GridEntryScope = { view: 'week', periodLabel: '07/12 – 08/12/2026', filter: { legalEntityId: 'le1', from: D1, to: D2 } };

/** Nhân viên "trên máy chủ"; `eOut` ngoài phạm vi quyền nên bảng phân ca không bao giờ trả về. */
const PEOPLE: Record<string, { code: string; name: string }> = {
  e1: { code: 'NV001', name: 'Nguyễn Văn A' },
  e2: { code: 'NV002', name: 'Trần Thị B' },
  e3: { code: 'NV003', name: 'Lê Văn C' },
  e4: { code: 'NV004', name: 'Phạm Thị D' },
};
const UNIT_MEMBERS = ['e3', 'e4'];

const rosterRow = (employeeId: string, from: string, to: string): TaRosterRow => ({
  employeeId,
  employeeCode: PEOPLE[employeeId].code,
  employeeName: PEOPLE[employeeId].name,
  legalEntityId: 'le1',
  days: rosterDates(from, to).map((d) => ({
    workDate: `${d}T00:00:00`,
    isoDayOfWeek: 1,
    hasEmployment: true,
    source: 'OrgUnit',
    requiredOneShift: true,
    requiredMinutes: 0,
    dailyPatternCode: 'D_HC',
    isCompensatoryWorkingDay: false,
  })),
});

const previewOk = (n: number): TaOverrideImportPreview => ({
  fileName: '',
  totalRows: n,
  validRows: n,
  errorRows: 0,
  toCreate: n,
  toUpdate: 0,
  employeeCount: 1,
  canCommit: true,
  rows: Array.from({ length: n }, (_, i) => ({ rowNumber: i, employeeCode: 'NV001', dateText: D1, patternCode: 'D_CD', action: 'Create', errors: [], isValid: true })),
});

const setup = () => {
  const getRoster = vi.spyOn(taScheduleService, 'getRoster').mockImplementation(async (q: TaRosterQuery) => {
    const ids = (q.employeeIds ?? (q.orgUnitId ? UNIT_MEMBERS : ['e1', 'e2'])).filter((id) => id in PEOPLE);
    const items = ids.map((id) => rosterRow(id, q.fromDate, q.toDate));
    return { items, page: 1, pageSize: 100, totalItems: items.length, totalPages: 1 };
  });
  vi.spyOn(taScheduleService, 'listOverrideImportPatterns').mockResolvedValue([
    { id: 'p1', code: 'D_HC', name: 'Hành chính', shiftCode: 'HC' },
    { id: 'p2', code: 'D_CD', name: 'Ca đêm', shiftCode: 'CD' },
  ]);
  const preview = vi.spyOn(taScheduleService, 'previewOverrideImportRows').mockImplementation(async (r) => previewOk(r.rows.length));
  const commit = vi.spyOn(taScheduleService, 'commitOverrideImportRows');
  vi.spyOn(employeeService, 'getLookup').mockResolvedValue(
    ['e1', 'e3', 'eOut'].map((id) => ({ id, employeeCode: PEOPLE[id]?.code ?? 'NV999', fullName: PEOPLE[id]?.name ?? 'Ngoài Phạm Vi', department: 'Kho' })) as any
  );
  vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([
    { id: 'ou1', legalEntityId: 'le1', legalEntityName: 'SHD', parentOrgUnitId: null, code: 'KHO', name: 'Phòng Kho', orgUnitType: 'Department', status: 'Active', children: [] },
  ] as any);
  vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as any);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <TooltipProvider>
          <OverrideImportDrawer isOpen onClose={vi.fn()} scope={SCOPE} />
        </TooltipProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
  return { getRoster, preview, commit };
};

const cellOrNull = (employeeId: string, date: string) =>
  document.querySelector<HTMLElement>(`[data-grid-entry-cell="${cellKey(employeeId, date)}"]`);
const cell = (employeeId: string, date: string) => {
  const el = cellOrNull(employeeId, date);
  if (!el) throw new Error(`Không thấy ô ${employeeId} ${date}`);
  return el;
};
const pasteInto = (employeeId: string, date: string, text: string) => {
  const target = cell(employeeId, date);
  fireEvent.mouseDown(target, { button: 0 });
  fireEvent.mouseUp(window);
  fireEvent.paste(target, { clipboardData: { getData: () => text } });
};
const changedCount = () => screen.getByTestId('ta-override-grid-changed');
const checkButton = () => screen.getByRole('button', { name: /Kiểm tra/ });
const saveButton = () => screen.getByRole('button', { name: /^Lưu/ });
const byIds = (q: TaRosterQuery) => Boolean(q.employeeIds);

/** Sửa e1 ngày D1, kiểm tra sạch → Lưu bật. */
const editAndCheck = async () => {
  pasteInto('e1', D1, 'D_CD');
  await waitFor(() => expect(cell('e1', D1)).toHaveAttribute('data-changed', 'true'));
  fireEvent.click(checkButton());
  await waitFor(() => expect(saveButton()).toBeEnabled());
};

const openAddPopover = async () => {
  fireEvent.click(screen.getAllByRole('button', { name: 'Thêm nhân viên' })[0]);
  return screen.findByRole('dialog', { name: 'Thêm nhân viên vào lưới' });
};

describe('OverrideGridEntry — đổi ngày, thêm / bớt nhân viên ngay trong lưới (T40)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: true, permissions: [], roles: [] } as any });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('› sang khoảng kế tiếp: hỏi trước khi bỏ ô đã sửa ngoài khoảng; xác nhận thì nạp sẵn ngày mới cho đúng các nhân viên trên lưới', async () => {
    const { getRoster } = setup();
    await waitFor(() => expect(cell('e1', D1)).toHaveTextContent('D_HC'));
    pasteInto('e1', D1, 'D_CD');
    await waitFor(() => expect(changedCount()).toHaveTextContent('1 ô đã sửa'));

    fireEvent.click(screen.getByRole('button', { name: '2 ngày sau' }));
    expect(await screen.findByText('Bỏ 1 ô đã sửa?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Giữ nguyên' }));
    await waitFor(() => expect(screen.queryByText('Bỏ 1 ô đã sửa?')).toBeNull());
    expect(getRoster.mock.calls.filter(([q]) => byIds(q))).toHaveLength(0);
    expect(cell('e1', D1)).toHaveAttribute('data-changed', 'true');

    fireEvent.click(screen.getByRole('button', { name: '2 ngày sau' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Bỏ các ô này' }));

    await waitFor(() => expect(cell('e1', '2026-12-09')).toHaveTextContent('D_HC'));
    expect(getRoster).toHaveBeenCalledWith(expect.objectContaining({ employeeIds: ['e1', 'e2'], fromDate: '2026-12-09', toDate: '2026-12-10' }));
    expect(cellOrNull('e1', D1)).toBeNull();
    expect(changedCount()).toHaveTextContent('0 ô đã sửa');
    expect(screen.getByTestId('ta-override-grid-range')).toHaveTextContent('09/12 – 10/12/2026');
  });

  it('chọn nhanh "Tuần này": ô đã sửa còn trong khoảng được giữ, không hỏi; bản kiểm tra cũ hết hiệu lực', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 8, 9, 0, 0)); // Thứ 3, 08/12/2026
    const { getRoster } = setup();
    await waitFor(() => expect(cell('e1', D1)).toHaveTextContent('D_HC'));
    await editAndCheck();

    fireEvent.click(screen.getByTestId('ta-override-grid-range'));
    fireEvent.click(await screen.findByRole('button', { name: 'Tuần này' }));

    await waitFor(() => expect(cell('e2', '2026-12-13')).toHaveTextContent('D_HC'));
    expect(getRoster).toHaveBeenCalledWith(expect.objectContaining({ employeeIds: ['e1', 'e2'], fromDate: D1, toDate: '2026-12-13' }));
    expect(screen.queryByText(/ô đã sửa\?/)).toBeNull();
    expect(cell('e1', D1)).toHaveAttribute('data-changed', 'true');
    expect(cell('e1', D1)).toHaveTextContent('D_CD');
    expect(changedCount()).toHaveTextContent('1 ô đã sửa');
    expect(saveButton()).toBeDisabled();
    expect(checkButton()).toBeEnabled();
  });

  it('ô chọn ngày từ chối khoảng quá 31 ngày', async () => {
    const { getRoster } = setup();
    await waitFor(() => expect(cell('e1', D1)).toHaveTextContent('D_HC'));

    fireEvent.click(screen.getByTestId('ta-override-grid-range'));
    const to = await screen.findByLabelText('Đến ngày');
    fireEvent.change(to, { target: { value: '08/01/2027' } });

    expect(await screen.findByText('Tối đa 31 ngày một lần (đang chọn 33 ngày).')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Áp dụng' })).toBeDisabled();

    fireEvent.change(to, { target: { value: '31/12/2026' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Áp dụng' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng' }));
    await waitFor(() => expect(getRoster).toHaveBeenCalledWith(expect.objectContaining({ employeeIds: ['e1', 'e2'], fromDate: D1, toDate: '2026-12-31' })));
  });

  it('danh sách chọn không hiện nhân viên đã có trên lưới (so id không phân biệt hoa thường)', async () => {
    setup();
    // Lookup HRM trả GUID khác hoa/thường so với bảng phân ca.
    vi.spyOn(employeeService, 'getLookup').mockResolvedValue(
      [
        { id: 'E1', employeeCode: 'NV001', fullName: 'Nguyễn Văn A', department: 'Kho' },
        { id: 'e3', employeeCode: 'NV003', fullName: 'Lê Văn C', department: 'Kho' },
      ] as any
    );
    await waitFor(() => expect(cell('e1', D1)).toHaveTextContent('D_HC'));

    const popover = await openAddPopover();
    expect(await within(popover).findByRole('checkbox', { name: /Lê Văn C/ })).toBeInTheDocument();
    expect(within(popover).queryByRole('checkbox', { name: /Nguyễn Văn A/ })).toBeNull();

    // Thêm e3 rồi mở lại: e3 cũng biến khỏi danh sách, còn lại báo đã có hết trên lưới.
    fireEvent.click(within(popover).getByRole('checkbox', { name: /Lê Văn C/ }));
    fireEvent.click(within(popover).getByRole('button', { name: 'Thêm vào lưới' }));
    await waitFor(() => expect(cell('e3', D1)).toHaveTextContent('D_HC'));
    const again = await openAddPopover();
    expect(await within(again).findByText('Mọi nhân viên trong phạm vi này đã có trên lưới.')).toBeInTheDocument();
    expect(within(again).queryAllByRole('checkbox')).toHaveLength(0);
  });

  it('thêm nhân viên đã chọn: một lần đọc bảng phân ca cho họ, dòng mới nạp sẵn; người ngoài phạm vi không thêm và được báo', async () => {
    const warning = vi.spyOn(toast, 'warning');
    const { getRoster } = setup();
    await waitFor(() => expect(cell('e1', D1)).toHaveTextContent('D_HC'));
    await editAndCheck();

    const popover = await openAddPopover();
    fireEvent.click(await within(popover).findByRole('checkbox', { name: /Lê Văn C/ }));
    fireEvent.click(within(popover).getByRole('checkbox', { name: /Ngoài Phạm Vi/ }));
    fireEvent.click(within(popover).getByRole('button', { name: 'Thêm vào lưới' }));

    await waitFor(() => expect(cell('e3', D2)).toHaveTextContent('D_HC'));
    expect(getRoster.mock.calls.filter(([q]) => byIds(q))).toEqual([
      [expect.objectContaining({ employeeIds: ['e3', 'eOut'], fromDate: D1, toDate: D2 })],
    ]);
    expect(document.querySelectorAll(`[data-grid-entry-cell="${cellKey('e1', D1)}"]`)).toHaveLength(1);
    expect(screen.getByTestId('ta-override-grid-members')).toHaveTextContent('3');
    expect(warning).toHaveBeenCalledWith(
      'Đã thêm 1 nhân viên vào lưới. 1 nhân viên không có trong bảng phân ca của khoảng ngày này (ngoài phạm vi quyền hoặc không làm việc).'
    );
    expect(cell('e1', D1)).toHaveAttribute('data-changed', 'true');
    expect(saveButton()).toBeDisabled();
  });

  it('thêm cả đơn vị: đọc bảng phân ca theo đơn vị và khoảng ngày đang xem', async () => {
    const success = vi.spyOn(toast, 'success');
    const { getRoster } = setup();
    await waitFor(() => expect(cell('e1', D1)).toHaveTextContent('D_HC'));

    const popover = await openAddPopover();
    fireEvent.click(within(popover).getByRole('radio', { name: 'Cả đơn vị' }));
    fireEvent.click(within(popover).getByLabelText('Đơn vị'));
    fireEvent.click(await screen.findByText('Phòng Kho'));
    fireEvent.click(within(popover).getByRole('button', { name: 'Thêm vào lưới' }));

    await waitFor(() => expect(cell('e4', D1)).toHaveTextContent('D_HC'));
    expect(getRoster).toHaveBeenCalledWith(expect.objectContaining({ orgUnitId: 'ou1', legalEntityId: 'le1', fromDate: D1, toDate: D2, pageNumber: 1 }));
    expect(success).toHaveBeenCalledWith('Đã thêm 2 nhân viên vào lưới.');
    expect(screen.getByTestId('ta-override-grid-members')).toHaveTextContent('4');
  });

  it('bỏ nhân viên đã chọn khỏi lưới: hỏi khi họ có ô đã sửa, không gọi máy chủ, và phải kiểm tra lại', async () => {
    const { preview, commit, getRoster } = setup();
    await waitFor(() => expect(cell('e1', D1)).toHaveTextContent('D_HC'));
    pasteInto('e2', D2, 'D_CD');
    await editAndCheck();
    const previewCalls = preview.mock.calls.length;
    const rosterCalls = getRoster.mock.calls.length;

    // e1 có ô đã sửa → hỏi trước.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Chọn dòng 1' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Bỏ 1 nhân viên khỏi lưới' }));
    expect(await screen.findByText('Bỏ 1 ô đã sửa?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ các ô này' }));

    await waitFor(() => expect(cellOrNull('e1', D1)).toBeNull());
    expect(cell('e2', D2)).toHaveAttribute('data-changed', 'true');
    expect(changedCount()).toHaveTextContent('1 ô đã sửa');
    expect(saveButton()).toBeDisabled();
    expect(screen.queryByRole('button', { name: /khỏi lưới/ })).toBeNull();
    expect(preview.mock.calls.length).toBe(previewCalls);
    expect(getRoster.mock.calls.length).toBe(rosterCalls);
    expect(commit).not.toHaveBeenCalled();
  });
});
