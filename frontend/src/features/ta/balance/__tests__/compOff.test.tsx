import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { orgUnitService } from '@/services/orgUnitService';
import { useAuthStore } from '@/stores/authStore';
import area from '../area';
import { CompOffLedgerDrawer } from '../components/CompOffLedgerDrawer';
import { MyCompOffPanel } from '../components/MyCompOffPanel';
import { TaCompOffLedgerPage } from '../pages/TaCompOffLedgerPage';
import { myTaCompOffService, taCompOffService } from '../services/taCompOffService';
import type { TaCompOffBalanceRow, TaCompOffEntry, TaCompOffLedger } from '../types';
import { formatCompOffMinutes, formatSignedCompOffMinutes, parseAdjustMinutes } from '../utils/compOff';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const row = (over: Partial<TaCompOffBalanceRow> = {}): TaCompOffBalanceRow => ({
  employeeId: 'e1',
  employeeCode: 'NV001',
  employeeName: 'Nguyễn Văn A',
  employeeStatus: 'Active',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  orgUnitId: 'ou1',
  orgUnitName: 'Phòng Kế toán',
  earnedMinutes: 675,
  usedMinutes: 100,
  adjustedMinutes: -50,
  balanceMinutes: 525,
  pendingMinutes: 90,
  availableMinutes: 435,
  expiringSoonMinutes: 200,
  expiredMinutes: 25,
  nextExpireDate: '2099-07-01',
  ...over,
});

const entry = (over: Partial<TaCompOffEntry> = {}): TaCompOffEntry => ({
  id: 'c1',
  employeeId: 'e1',
  legalEntityId: 'le1',
  entryDate: '2099-04-01',
  minutes: 135,
  sourceType: 'Ot',
  sourceId: 'ot1',
  leaveTypeName: null,
  expireDate: '2099-07-01',
  remainingMinutes: 135,
  expiryState: null,
  note: null,
  createdByUserId: null,
  createdByName: null,
  createdAtUtc: '2099-04-02T01:00:00Z',
  updatedAtUtc: null,
  ...over,
});

const LEDGER: TaCompOffLedger = {
  summary: row(),
  entries: [
    entry({ id: 'c4', entryDate: '2099-05-01', minutes: 300, remainingMinutes: 300, expireDate: null }),
    entry({ id: 'c3', expiryState: 'ExpiringSoon', minutes: 200, remainingMinutes: 200 }),
    entry({ id: 'c2', entryDate: '2099-03-01', minutes: -50, sourceType: 'Adjust', sourceId: null, expireDate: null, remainingMinutes: 0, note: 'Thu hồi phần ghi nhầm', createdByUserId: 'u9', createdByName: 'Trần HR' }),
    entry({ id: 'c1', entryDate: '2099-02-02', minutes: -100, sourceType: 'LeaveUse', expireDate: null, remainingMinutes: 0, leaveTypeName: 'Nghỉ bù' }),
  ],
};

const paged = <T,>(items: T[], total = items.length) => ({ items, page: 1, pageSize: 25, totalItems: total, totalPages: Math.max(1, Math.ceil(total / 25)) });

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
};

beforeEach(() => {
  vi.restoreAllMocks();
  signIn({ isAdmin: true });
  vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as any);
  vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([] as any);
});

// =====================================================================================
describe('đọc / định dạng phút của sổ nghỉ bù', () => {
  it('phút → giờ và phút theo vi-VN; số âm giữ dấu trừ; dòng sổ luôn có dấu', () => {
    expect(formatCompOffMinutes(135)).toBe('2 giờ 15 phút');
    expect(formatCompOffMinutes(45)).toBe('45 phút');
    expect(formatCompOffMinutes(480)).toBe('8 giờ');
    expect(formatCompOffMinutes(0)).toBe('0 phút');
    expect(formatCompOffMinutes(-90)).toBe('−1 giờ 30 phút');
    expect(formatSignedCompOffMinutes(135)).toBe('+2 giờ 15 phút');
    expect(formatSignedCompOffMinutes(-100)).toBe('−1 giờ 40 phút');
  });

  it('ô "Số phút" nhận số nguyên có dấu, khác 0 và trong giới hạn của backend', () => {
    expect(parseAdjustMinutes(' 120 ')).toEqual({ value: 120 });
    expect(parseAdjustMinutes('-90')).toEqual({ value: -90 });
    expect(parseAdjustMinutes('−30')).toEqual({ value: -30 });
    expect(parseAdjustMinutes('+15')).toEqual({ value: 15 });
    expect(parseAdjustMinutes('').error).toBe('Số phút không được để trống.');
    expect(parseAdjustMinutes('1,5').error).toMatch(/số nguyên/);
    expect(parseAdjustMinutes('0').error).toBe('Số phút điều chỉnh phải khác 0.');
    expect(parseAdjustMinutes('60001').error).toMatch(/tối đa 60\.000 phút/);
  });
});

// =====================================================================================
describe('khu vực — hai màn của sổ nghỉ bù', () => {
  it('màn HR cần quyền xem của quỹ phép; màn của tôi chỉ cần đăng nhập', () => {
    const screenOf = (path: string) => area.screens.find((s) => s.path === path);
    expect(screenOf('ta/comp-off-ledger')).toMatchObject({ permission: 'ta.leave_balance.view', nav: { group: 'ta', order: 61, label: 'Sổ nghỉ bù' } });
    expect(screenOf('me/comp-off')).toMatchObject({ permission: null, nav: { group: 'me', order: 31, label: 'Sổ nghỉ bù của tôi' } });
  });
});

// =====================================================================================
describe('TaCompOffLedgerPage — sổ nghỉ bù cho HR', () => {
  it('mỗi dòng một nhân viên: thẻ tên chuẩn, các tổng theo giờ-phút, cảnh báo quá hạn / sắp hết hạn có nhãn màu', async () => {
    const list = vi.spyOn(taCompOffService, 'list').mockResolvedValue(
      paged([row(), row({ employeeId: 'e2', employeeCode: 'NV002', employeeName: 'Trần Thị B', expiredMinutes: 0, expiringSoonMinutes: 0, nextExpireDate: null, availableMinutes: 60 })])
    );
    wrap(<TaCompOffLedgerPage />, '/ta/comp-off-ledger');

    expect(screen.getByRole('heading', { level: 1, name: 'Sổ nghỉ bù' })).toBeInTheDocument();
    expect(await screen.findByText('Nguyễn Văn A')).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith({
      legalEntityId: undefined, orgUnitId: undefined, searchTerm: undefined, expiringOnly: undefined,
      sortBy: undefined, sortOrder: undefined, pageNumber: 1, pageSize: 25,
    });
    expect(screen.getByRole('button', { name: 'Liên hệ nhanh với Nguyễn Văn A' })).toBeInTheDocument();
    expect(screen.getByTestId('ta-comp-off-available-NV001')).toHaveTextContent('7 giờ 15 phút');
    expect(screen.getByText('Quá hạn 25 phút')).toBeInTheDocument();
    expect(screen.getByText('Sắp hết hạn 3 giờ 20 phút')).toBeInTheDocument();
    expect(screen.getByTestId('ta-comp-off-available-NV002')).toHaveTextContent('1 giờ');
  });

  it('bộ lọc, "sắp hết hạn", sắp xếp và cỡ trang đọc từ URL; chip đang lọc nằm cùng hàng và gỡ được', async () => {
    const list = vi.spyOn(taCompOffService, 'list').mockResolvedValue(paged([row()], 60));
    wrap(<TaCompOffLedgerPage />, '/ta/comp-off-ledger?le=le1&q=an&exp=1&sort=available&dir=desc&size=50');

    await waitFor(() =>
      expect(list).toHaveBeenCalledWith({
        legalEntityId: 'le1', orgUnitId: undefined, searchTerm: 'an', expiringOnly: true,
        sortBy: 'AvailableMinutes', sortOrder: 'DESC', pageNumber: 1, pageSize: 50,
      })
    );
    expect(screen.getByRole('button', { name: 'Chỉ sắp hết hạn / quá hạn' })).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByText('Pháp nhân: SHD Việt Nam')).toBeInTheDocument();

    fireEvent.click(within(screen.getByText('Sắp hết hạn / quá hạn').parentElement as HTMLElement).getByRole('button', { name: 'Bỏ bộ lọc này' }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ expiringOnly: undefined, legalEntityId: 'le1', pageNumber: 1 })));
  });

  it('403 khi tải danh sách: báo rõ không có quyền', async () => {
    vi.spyOn(taCompOffService, 'list').mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403 }));
    wrap(<TaCompOffLedgerPage />, '/ta/comp-off-ledger');
    expect(await screen.findByText('Bạn không có quyền xem nội dung này')).toBeInTheDocument();
  });

  it('lỗi khác: báo lỗi kèm nút thử lại; chưa có sổ: giải thích sổ được ghi khi nào', async () => {
    const list = vi
      .spyOn(taCompOffService, 'list')
      .mockRejectedValueOnce(Object.assign(new Error('Máy chủ lỗi'), { status: 500 }))
      .mockResolvedValue(paged([]));
    wrap(<TaCompOffLedgerPage />, '/ta/comp-off-ledger');

    expect(await screen.findByText('Không tải được sổ nghỉ bù')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/ }));
    expect(await screen.findByText('Chưa có sổ nghỉ bù nào')).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('mở một dòng: ngăn kéo tải sổ của đúng nhân viên', async () => {
    vi.spyOn(taCompOffService, 'list').mockResolvedValue(paged([row()]));
    const ledger = vi.spyOn(taCompOffService, 'ledger').mockResolvedValue(LEDGER);
    wrap(<TaCompOffLedgerPage />, '/ta/comp-off-ledger');

    fireEvent.click(await screen.findByRole('button', { name: /^Xem sổ nghỉ bù của Nguyễn Văn A/ }, { timeout: 5000 }));
    await waitFor(() => expect(ledger).toHaveBeenCalledWith('e1'));
    expect(await screen.findByText('Thu hồi phần ghi nhầm')).toBeInTheDocument();
  });
});

// =====================================================================================
describe('CompOffLedgerDrawer — sổ của một nhân viên', () => {
  const open = () => wrap(<CompOffLedgerDrawer isOpen onClose={vi.fn()} target={row()} />);

  it('tổng, các dòng mới nhất trước với nguồn, số phút có dấu, phần còn lại và hạn dùng; người điều chỉnh của dòng HR', async () => {
    vi.spyOn(taCompOffService, 'ledger').mockResolvedValue(LEDGER);
    open();

    expect(await screen.findByTestId('comp-off-summary-availableMinutes')).toHaveTextContent('7 giờ 15 phút');
    expect(screen.getByTestId('comp-off-summary-adjustedMinutes')).toHaveTextContent('−50 phút');
    expect(screen.getByTestId('comp-off-entry-c3')).toHaveTextContent('+3 giờ 20 phút');
    expect(screen.getByTestId('comp-off-entry-c1')).toHaveTextContent('−1 giờ 40 phút');
    expect(screen.getByText('Dùng nghỉ bù')).toBeInTheDocument();
    expect(screen.getByText('Nghỉ bù')).toBeInTheDocument();
    expect(screen.getByText('Trần HR')).toBeInTheDocument();
    expect(screen.getByText('Không hạn')).toBeInTheDocument();
    expect(screen.getByText('Sắp hết hạn')).toBeInTheDocument();
  });

  it('chỉ có quyền xem: không có form điều chỉnh', async () => {
    signIn({ permissions: ['ta.leave_balance.view'] });
    vi.spyOn(taCompOffService, 'ledger').mockResolvedValue(LEDGER);
    open();

    expect(await screen.findByText('Thu hồi phần ghi nhầm')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ghi điều chỉnh/ })).toBeNull();
  });

  it('điều chỉnh: thiếu ghi chú thì không gửi; đủ thì gửi số phút có dấu, ngày trống = hôm nay và ghi chú đã cắt khoảng trắng', async () => {
    signIn({ permissions: ['ta.leave_balance.view', 'ta.leave_balance.edit'] });
    vi.spyOn(taCompOffService, 'ledger').mockResolvedValue(LEDGER);
    const adjust = vi.spyOn(taCompOffService, 'adjust').mockResolvedValue('new-id');
    open();

    const minutes = await screen.findByLabelText(/Số phút/);
    fireEvent.change(minutes, { target: { value: '-90' } });
    expect(screen.getByText('= trừ 1 giờ 30 phút')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Ghi điều chỉnh/ }));
    expect(await screen.findByText('Ghi chú lý do điều chỉnh là bắt buộc.')).toBeInTheDocument();
    expect(adjust).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Ghi chú/), { target: { value: '  Trả lại phần OT ghi nhầm  ' } });
    fireEvent.click(screen.getByRole('button', { name: /Ghi điều chỉnh/ }));
    await waitFor(() => expect(adjust).toHaveBeenCalledWith({ employeeId: 'e1', minutes: -90, entryDate: null, note: 'Trả lại phần OT ghi nhầm' }));
  });

  it('máy chủ từ chối (403): báo không có quyền ngay trong form', async () => {
    vi.spyOn(taCompOffService, 'ledger').mockResolvedValue(LEDGER);
    vi.spyOn(taCompOffService, 'adjust').mockRejectedValue(Object.assign(new Error('Bạn không có quyền'), { status: 403, code: 'FORBIDDEN' }));
    open();

    fireEvent.change(await screen.findByLabelText(/Số phút/), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText(/Ghi chú/), { target: { value: 'Bù tay' } });
    fireEvent.click(screen.getByRole('button', { name: /Ghi điều chỉnh/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Bạn không có quyền thực hiện thao tác này');
  });

  it('không xem được sổ (403): báo không có quyền, không có nút thử lại', async () => {
    vi.spyOn(taCompOffService, 'ledger').mockRejectedValue(Object.assign(new Error('Bạn không có quyền'), { status: 403, code: 'FORBIDDEN' }));
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent('Bạn không có quyền thực hiện thao tác này');
    expect(screen.queryByRole('button', { name: /Thử lại/ })).toBeNull();
  });
});

// =====================================================================================
describe('MyCompOffPanel — sổ nghỉ bù của tôi', () => {
  it('tổng và các dòng của chính người đăng nhập, không có cột người điều chỉnh', async () => {
    const mine = vi.spyOn(myTaCompOffService, 'ledger').mockResolvedValue(LEDGER);
    wrap(<MyCompOffPanel />);

    expect(await screen.findByTestId('comp-off-summary-availableMinutes')).toHaveTextContent('7 giờ 15 phút');
    expect(mine).toHaveBeenCalledWith();
    expect(screen.getByText('Thu hồi phần ghi nhầm')).toBeInTheDocument();
    expect(screen.queryByText('Trần HR')).toBeNull();
  });

  it('tài khoản không gắn nhân viên: trạng thái trống có hướng dẫn', async () => {
    vi.spyOn(myTaCompOffService, 'ledger').mockResolvedValue(null);
    wrap(<MyCompOffPanel />);
    expect(await screen.findByText('Tài khoản chưa gắn với hồ sơ nhân viên')).toBeInTheDocument();
  });

  it('sổ trống: giải thích phút OT bù được ghi khi nào', async () => {
    vi.spyOn(myTaCompOffService, 'ledger').mockResolvedValue({ summary: row({ earnedMinutes: 0, usedMinutes: 0, adjustedMinutes: 0, balanceMinutes: 0, pendingMinutes: 0, availableMinutes: 0, expiredMinutes: 0, expiringSoonMinutes: 0, nextExpireDate: null }), entries: [] });
    wrap(<MyCompOffPanel />);
    expect(await screen.findByText('Sổ chưa có dòng nào')).toBeInTheDocument();
  });

  it('lỗi tải: báo lỗi kèm nút thử lại', async () => {
    vi.spyOn(myTaCompOffService, 'ledger').mockRejectedValue(Object.assign(new Error('Máy chủ lỗi'), { status: 500 }));
    wrap(<MyCompOffPanel />);
    expect(await screen.findByText('Không tải được sổ nghỉ bù của bạn')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Thử lại/ })).toBeInTheDocument();
  });
});
