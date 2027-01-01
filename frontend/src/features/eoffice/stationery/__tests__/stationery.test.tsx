import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuthStore } from '@/stores/authStore';
import { stationeryService } from '../stationeryService';
import { StationeryPage } from '../pages/StationeryPage';
import stationeryApprovalTab, { usePendingStationeryCount } from '../approvalInboxTab';
import type { StationeryItem, StationeryLegalEntityOption, StationeryRequestDetail, StationeryRequestListItem } from '../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const le = (over: Partial<StationeryLegalEntityOption> = {}): StationeryLegalEntityOption => ({
  id: 'le1', name: 'SHD Việt Nam', isHome: true, canRequest: true, canApprove: false, canManage: false, ...over,
});

const listItem = (over: Partial<StationeryRequestListItem> = {}): StationeryRequestListItem => ({
  id: 'r1',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  requesterUserId: 'u-staff',
  requesterName: 'Nguyễn Văn A',
  requesterEmployeeCode: 'NV001',
  requesterOrgUnitName: 'Kế toán',
  status: 'Submitted',
  note: null,
  createdAtUtc: '2027-03-10T03:00:00Z',
  decidedAtUtc: null,
  decidedByName: null,
  decisionNote: null,
  lineCount: 2,
  firstItemName: 'Bút bi xanh',
  hasShortage: true,
  rowVersionBase64: 'rv',
  ...over,
});

const detail = (over: Partial<StationeryRequestDetail> = {}): StationeryRequestDetail => ({
  id: 'r1',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  requesterUserId: 'u-staff',
  requesterName: 'Nguyễn Văn A',
  requesterEmployeeCode: 'NV001',
  requesterOrgUnitName: 'Kế toán',
  status: 'Submitted',
  note: 'Cho quý 2',
  createdAtUtc: '2027-03-10T03:00:00Z',
  decidedAtUtc: null,
  decidedByUserId: null,
  decidedByName: null,
  decisionNote: null,
  canApprove: false,
  canCancel: false,
  rowVersionBase64: 'rv',
  lines: [
    { id: 'l1', itemId: 'i1', itemCode: 'BUT-BI', itemName: 'Bút bi xanh', unit: 'cây', onHand: 20, itemIsActive: true, requestedQuantity: 3, issuedQuantity: null, note: null, sortOrder: 0 },
    { id: 'l2', itemId: 'i2', itemCode: 'GIAY-A4', itemName: 'Giấy A4', unit: 'ram', onHand: 5, itemIsActive: true, requestedQuantity: 8, issuedQuantity: null, note: null, sortOrder: 1 },
  ],
  ...over,
});

const stockItem = (over: Partial<StationeryItem> = {}): StationeryItem => ({
  id: 'i1', legalEntityId: 'le1', code: 'BUT-BI', name: 'Bút bi xanh', groupName: 'Bút viết', unit: 'cây', unitPrice: 4000,
  minStock: 30, onHand: 20, isActive: true, isLowStock: true, pendingQuantity: 3, updatedAtUtc: null, rowVersionBase64: 'irv', ...over,
});

const paged = <T,>(items: T[]) => ({ items, page: 1, pageSize: 25, totalItems: items.length, totalPages: 1 });

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

const renderAt = (url: string) =>
  render(
    <QueryClientProvider client={client()}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[url]}>
          <StationeryPage />
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  );

const login = (permissions: string[]) =>
  useAuthStore.setState({ isAuthenticated: true, user: { id: 'u-me', fullName: 'Tôi', isAdmin: false, permissions, roles: [] } as never });

const STAFF = ['eoffice.stationery_request.view', 'eoffice.stationery_request.create'];
const ADMIN = [...STAFF, 'eoffice.stationery_request.approve', 'eoffice.stationery.manage'];

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(stationeryService, 'getLegalEntityOptions').mockResolvedValue([le()]);
  vi.spyOn(stationeryService, 'getRequests').mockResolvedValue(paged([]));
  vi.spyOn(stationeryService, 'getItems').mockResolvedValue(paged([]));
  vi.spyOn(stationeryService, 'getGroups').mockResolvedValue([]);
});

describe('StationeryPage', () => {
  it('nhân viên chỉ thấy "Đề nghị của tôi", danh sách tải theo view Mine và báo vượt tồn', async () => {
    login(STAFF);
    const getRequests = vi.spyOn(stationeryService, 'getRequests').mockResolvedValue(paged([listItem()]));
    renderAt('/eoffice/stationery?tab=stock');

    expect(await screen.findByText('Bút bi xanh và 1 mặt hàng khác')).toBeInTheDocument();
    expect(screen.getByText('Vượt tồn')).toBeInTheDocument();
    expect(getRequests).toHaveBeenCalledWith(expect.objectContaining({ view: 'Mine', pageNumber: 1 }));
    // Không có quyền kho: tab=stock trên URL rơi về "Đề nghị của tôi", không có tab Duyệt cấp / Tồn kho.
    expect(screen.queryByRole('tab', { name: /Duyệt cấp/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /tồn kho/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lập đề nghị' })).toBeInTheDocument();
  });

  it('Hành chính mở tab Duyệt cấp từ URL: danh sách theo view All, lọc trạng thái giữ trên URL', async () => {
    login(ADMIN);
    vi.spyOn(stationeryService, 'getLegalEntityOptions').mockResolvedValue([le({ canApprove: true, canManage: true })]);
    const getRequests = vi.spyOn(stationeryService, 'getRequests').mockResolvedValue(paged([listItem()]));
    renderAt('/eoffice/stationery?tab=approve&status=Submitted');

    await waitFor(() => expect(getRequests).toHaveBeenCalledWith(expect.objectContaining({ view: 'All', status: 'Submitted' })));
    expect(await screen.findByText('Nguyễn Văn A')).toBeInTheDocument();
  });

  it('người duyệt: số thực cấp mặc định không quá tồn, nhập quá tồn thì khoá nút Cấp phát, xác nhận gửi đúng số', async () => {
    login(ADMIN);
    vi.spyOn(stationeryService, 'getLegalEntityOptions').mockResolvedValue([le({ canApprove: true })]);
    vi.spyOn(stationeryService, 'getRequest').mockResolvedValue(detail({ canApprove: true }));
    const issue = vi.spyOn(stationeryService, 'issueRequest').mockResolvedValue(undefined);
    renderAt('/eoffice/stationery?tab=approve&request=r1');

    const pen = await screen.findByRole('spinbutton', { name: 'Số thực cấp: Bút bi xanh' });
    const paper = screen.getByRole('spinbutton', { name: 'Số thực cấp: Giấy A4' });
    expect(pen).toHaveValue(3);
    expect(paper).toHaveValue(5); // xin 8, tồn 5

    fireEvent.change(paper, { target: { value: '6' } });
    expect(screen.getByRole('button', { name: 'Cấp phát' })).toBeDisabled();
    fireEvent.change(paper, { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cấp phát' }));

    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cấp phát' }));
    await waitFor(() =>
      expect(issue).toHaveBeenCalledWith('r1', {
        lines: [{ lineId: 'l1', issuedQuantity: 3 }, { lineId: 'l2', issuedQuantity: 4 }],
        note: null,
        rowVersionBase64: 'rv',
      }),
    );
  });

  it('người lập hủy đề nghị đang chờ cấp kèm phiên bản dữ liệu; người lập không thấy ô thực cấp', async () => {
    login(STAFF);
    vi.spyOn(stationeryService, 'getRequest').mockResolvedValue(detail({ canCancel: true }));
    const cancel = vi.spyOn(stationeryService, 'cancelRequest').mockResolvedValue(undefined);
    renderAt('/eoffice/stationery?request=r1');

    fireEvent.click(await screen.findByRole('button', { name: 'Hủy đề nghị' }));
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy đề nghị' }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith('r1', 'rv'));
  });

  it('lập đề nghị: chọn mặt hàng trong danh mục, hiện tồn và cảnh báo xin vượt tồn nhưng vẫn gửi được', async () => {
    login(STAFF);
    vi.spyOn(stationeryService, 'getItems').mockResolvedValue(paged([stockItem({ id: 'i2', code: 'GIAY-A4', name: 'Giấy A4', unit: 'ram', onHand: 5 })]));
    const create = vi.spyOn(stationeryService, 'createRequest').mockResolvedValue({ id: 'r9', shortageWarnings: ['Giấy A4: xin 8, tồn còn 5 ram.'] });
    vi.spyOn(stationeryService, 'getRequest').mockResolvedValue(detail({ id: 'r9' }));
    renderAt('/eoffice/stationery');

    fireEvent.click(await screen.findByRole('button', { name: 'Lập đề nghị' }));
    fireEvent.click(await screen.findByRole('button', { name: /Mặt hàng 1/ }));
    fireEvent.mouseUp(await screen.findByRole('option', { name: 'Giấy A4 (GIAY-A4)' }));
    fireEvent.change(screen.getByLabelText(/Số lượng \(ram\)/), { target: { value: '8' } });

    expect(await screen.findByText(/xin vượt 3/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Gửi đề nghị' }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({ legalEntityId: 'le1', note: null, lines: [{ itemId: 'i2', quantity: 8, note: null }] }),
    );
  });

  it('kho: kiểm kê bắt buộc lý do và gửi số đếm thực tế kèm phiên bản của mặt hàng', async () => {
    login(ADMIN);
    vi.spyOn(stationeryService, 'getLegalEntityOptions').mockResolvedValue([le({ canManage: true })]);
    vi.spyOn(stationeryService, 'getItems').mockResolvedValue(paged([stockItem()]));
    vi.spyOn(stationeryService, 'getMovements').mockResolvedValue(paged([]));
    const adjust = vi.spyOn(stationeryService, 'adjust').mockResolvedValue({ onHand: 18, delta: -2 });
    renderAt('/eoffice/stationery?tab=stock');

    fireEvent.click(await screen.findByText('Bút bi xanh'));
    fireEvent.click(await screen.findByRole('radio', { name: 'Kiểm kê' }));
    fireEvent.change(screen.getByLabelText(/Số đếm thực tế/), { target: { value: '18' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu kiểm kê' }));
    expect(await screen.findByText('Ghi lý do chênh lệch.')).toBeInTheDocument();
    expect(adjust).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Lý do chênh lệch/), { target: { value: 'Hỏng 2 cây' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu kiểm kê' }));
    await waitFor(() =>
      expect(adjust).toHaveBeenCalledWith('i1', expect.objectContaining({ countedQuantity: 18, reason: 'Hỏng 2 cây', rowVersionBase64: 'irv' })),
    );
  });
});

describe('Nhập danh mục VPP từ Excel (HC-V01)', () => {
  it('nút Nhập Excel chỉ có khi có quyền eoffice.stationery.import (manage không đủ)', async () => {
    login(ADMIN);
    vi.spyOn(stationeryService, 'getLegalEntityOptions').mockResolvedValue([le({ canManage: true })]);
    renderAt('/eoffice/stationery?tab=stock');
    expect(await screen.findByRole('button', { name: 'Thêm mặt hàng' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nhập danh mục từ Excel' })).not.toBeInTheDocument();
  });

  it('xem trước theo pháp nhân đang chọn; còn dòng lỗi thì khoá Lưu, hết lỗi thì lưu chính tệp đó', async () => {
    login([...ADMIN, 'eoffice.stationery.import']);
    vi.spyOn(stationeryService, 'getLegalEntityOptions').mockResolvedValue([le({ canManage: true })]);
    const row = { rowNumber: 2, code: 'KEP', name: 'Kẹp giấy', unit: 'hộp', groupName: null, unitPrice: 12000, minStock: 5, action: 'Create' as const, errors: [], isValid: true };
    const bad = { ...row, rowNumber: 3, code: 'X Y', action: null, errors: ['Mã hàng bắt buộc'], isValid: false };
    const previewImport = vi.spyOn(stationeryService, 'previewImport')
      .mockResolvedValueOnce({ fileName: 'a.xlsx', legalEntityId: 'le1', totalRows: 2, validRows: 1, errorRows: 1, toCreate: 1, toUpdate: 0, canCommit: false, rows: [row, bad] })
      .mockResolvedValueOnce({ fileName: 'b.xlsx', legalEntityId: 'le1', totalRows: 1, validRows: 1, errorRows: 0, toCreate: 1, toUpdate: 0, canCommit: true, rows: [row] });
    const commitImport = vi.spyOn(stationeryService, 'commitImport').mockResolvedValue({ created: 1, updated: 0 });
    renderAt('/eoffice/stationery?tab=stock');

    fireEvent.click(await screen.findByRole('button', { name: 'Nhập danh mục từ Excel' }));
    const input = await screen.findByLabelText('Tệp danh mục văn phòng phẩm');
    const first = new File(['x'], 'a.xlsx');
    fireEvent.change(input, { target: { files: [first] } });
    await waitFor(() => expect(previewImport).toHaveBeenCalledWith('le1', first));
    expect((await screen.findAllByText('Mã hàng bắt buộc')).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeDisabled();

    const second = new File(['y'], 'b.xlsx');
    fireEvent.change(input, { target: { files: [second] } });
    const save = await screen.findByRole('button', { name: 'Lưu 1 mặt hàng' });
    fireEvent.click(save);
    await waitFor(() => expect(commitImport).toHaveBeenCalledWith('le1', second));
  });
});

describe('Báo cáo cấp phát VPP (HC-V06)', () => {
  it('khoảng tháng trên URL gửi đúng lên máy chủ; tổng ở chân lưới; nút Xuất Excel chỉ khi có quyền export', async () => {
    login(ADMIN);
    vi.spyOn(stationeryService, 'getLegalEntityOptions').mockResolvedValue([le({ canManage: true })]);
    const getReport = vi.spyOn(stationeryService, 'getIssueReport').mockResolvedValue([
      { month: '2027-03', orgUnitName: 'Kế toán', itemId: 'i1', itemCode: 'BUT-BI', itemName: 'Bút bi xanh', unit: 'cây', groupName: null, quantity: 4, amount: 20000, requestCount: 2 },
      { month: '2027-03', orgUnitName: null, itemId: 'i2', itemCode: 'GIAY', itemName: 'Giấy A4', unit: 'ram', groupName: null, quantity: 3, amount: 210000, requestCount: 1 },
    ]);
    renderAt('/eoffice/stationery?tab=report&from=2027-01&to=2027-03');

    expect(await screen.findByText('Bút bi xanh')).toBeInTheDocument();
    expect(getReport).toHaveBeenCalledWith({ legalEntityId: 'le1', fromMonth: '2027-01', toMonth: '2027-03' });
    expect(screen.getByText('Chưa xác định')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xuất Excel' })).not.toBeInTheDocument();
  });

  it('quá 12 tháng thì không gọi máy chủ và báo lỗi; có quyền export thì xuất đúng khoảng', async () => {
    login([...ADMIN, 'eoffice.stationery.export']);
    vi.spyOn(stationeryService, 'getLegalEntityOptions').mockResolvedValue([le({ canManage: true })]);
    const getReport = vi.spyOn(stationeryService, 'getIssueReport').mockResolvedValue([]);
    const exportReport = vi.spyOn(stationeryService, 'exportIssueReport').mockResolvedValue(undefined);
    const view = renderAt('/eoffice/stationery?tab=report&from=2026-01&to=2027-03');
    expect(await screen.findByText('Báo cáo tối đa 12 tháng.')).toBeInTheDocument();
    expect(getReport).not.toHaveBeenCalled();
    view.unmount();

    renderAt('/eoffice/stationery?tab=report&from=2027-02&to=2027-03');
    fireEvent.click(await screen.findByRole('button', { name: 'Xuất Excel' }));
    await waitFor(() => expect(exportReport).toHaveBeenCalledWith({ legalEntityId: 'le1', fromMonth: '2027-02', toMonth: '2027-03' }));
  });
});

describe('Hộp "Chờ tôi duyệt" — tab Văn phòng phẩm', () => {
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client()}>{children}</QueryClientProvider>;

  it('không có quyền duyệt cấp: số việc 0 và không gọi API', async () => {
    login(STAFF);
    const getRequests = vi.spyOn(stationeryService, 'getRequests');
    const { result } = renderHook(() => usePendingStationeryCount(), { wrapper });
    expect(result.current).toBe(0);
    await new Promise((r) => setTimeout(r, 20));
    expect(getRequests).not.toHaveBeenCalled();
  });

  it('có quyền duyệt cấp: số việc là tổng đề nghị chờ cấp', async () => {
    login(ADMIN);
    const getRequests = vi.spyOn(stationeryService, 'getRequests').mockResolvedValue({ ...paged([listItem()]), totalItems: 7 });
    const { result } = renderHook(() => usePendingStationeryCount(), { wrapper });
    await waitFor(() => expect(result.current).toBe(7));
    expect(getRequests).toHaveBeenCalledWith(expect.objectContaining({ view: 'All', status: 'Submitted' }));
    expect(stationeryApprovalTab.id).toBe('eoffice-stationery');
  });
});
