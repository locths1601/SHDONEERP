import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuthStore } from '@/stores/authStore';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { branchService } from '@/features/organization/services/branchService';
import { employeeService } from '@/services/employeeService';
import { orgUnitService } from '@/services/orgUnitService';
import { taLogService } from '../services/taLogService';
import { TaLogPage } from '../pages/TaLogPage';
import type { TaDeviceRow } from '../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const device = (over: Partial<TaDeviceRow> = {}): TaDeviceRow => ({
  id: 'd1',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  branchId: null,
  branchName: null,
  serial: 'ZK-001',
  name: 'Máy cổng chính',
  hasApiKey: true,
  lastSeenAtUtc: '2026-12-05T01:03:00Z',
  isActive: true,
  createdAtUtc: '2026-12-01T02:00:00Z',
  updatedAtUtc: null,
  rowVersionBase64: 'AAAAAAAAB9E=',
  ...over,
});

const paged = <T,>(items: T[], total = items.length) => ({ items, page: 1, pageSize: 25, totalItems: total, totalPages: Math.max(1, Math.ceil(total / 25)) });

const signIn = (user: { isAdmin?: boolean; permissions?: string[] }) =>
  useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions: [], roles: [], ...user } as any });

const wrap = (url = '/ta/logs?tab=devices') => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[url]}>
          <TaLogPage />
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
  return { ...view, queryClient };
};

const apiError = (status: number, code: string, message: string) => Object.assign(new Error(message), { status, code });

const KEY = 'shdta_c2VjcmV0LWtleS1zaG93bi1vbmNlLW9ubHktZm9yLXRlc3Q';

describe('TaLogPage — tab "Thiết bị" (T08)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    signIn({ isAdmin: true });
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as any);
    vi.spyOn(branchService, 'getLookup').mockResolvedValue([] as any);
    vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([] as any);
    vi.spyOn(employeeService, 'getLookup').mockResolvedValue([] as any);
    vi.spyOn(taLogService, 'listProfiles').mockResolvedValue(paged([]) as any);
    vi.spyOn(taLogService, 'listLogs').mockResolvedValue(paged([]) as any);
    vi.spyOn(taLogService, 'listImportBatches').mockResolvedValue(paged([]) as any);
  });

  it('liệt kê thiết bị: tên, sê-ri, pháp nhân, trạng thái, lần đẩy log gần nhất — không bao giờ có khóa', async () => {
    const list = vi.spyOn(taLogService, 'listDevices').mockResolvedValue(
      paged([device(), device({ id: 'd2', name: 'Máy kho', serial: 'ZK-002', isActive: false, lastSeenAtUtc: null, hasApiKey: true })])
    );
    wrap();

    expect(await screen.findByText('Máy cổng chính')).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith({ legalEntityId: undefined, searchTerm: undefined, isActive: undefined, sortBy: undefined, sortOrder: undefined, pageNumber: 1, pageSize: 25 });
    expect(screen.getByText('ZK-001')).toBeInTheDocument();
    expect(screen.getByText('Máy kho')).toBeInTheDocument();
    expect(screen.getByText('05/12/2026 08:03')).toBeInTheDocument(); // giờ Việt Nam
    expect(screen.getByText('Chưa đẩy log')).toBeInTheDocument();
    expect(screen.getAllByText('Đang dùng').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Ngừng dùng').length).toBeGreaterThan(0);
  });

  it('chỉ người có ta.log.create mới thấy nút khai báo và thao tác trên dòng', async () => {
    signIn({ permissions: ['ta.log.view'] });
    vi.spyOn(taLogService, 'listDevices').mockResolvedValue(paged([device()]));
    wrap();

    expect(await screen.findByText('Máy cổng chính')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Khai báo thiết bị/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Tạo khóa mới cho/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ngừng dùng thiết bị/ })).not.toBeInTheDocument();
  });

  it('khai báo thiết bị: gửi pháp nhân / sê-ri / tên, rồi hiện khóa MỘT lần kèm header; đóng là mất khóa', async () => {
    vi.spyOn(taLogService, 'listDevices').mockResolvedValue(paged([]));
    const create = vi.spyOn(taLogService, 'createDevice').mockResolvedValue({ deviceId: 'd9', apiKey: KEY, headerName: 'X-Device-Key' });
    const { queryClient } = wrap();

    fireEvent.click(await screen.findByRole('button', { name: /Khai báo thiết bị/ }));
    fireEvent.change(await screen.findByLabelText(/Số sê-ri/), { target: { value: '  ZK-009 ' } });
    fireEvent.change(screen.getByLabelText(/Tên thiết bị/), { target: { value: 'Máy xưởng' } });
    fireEvent.click(screen.getByRole('button', { name: 'Khai báo và tạo khóa' }));

    await waitFor(() => expect(create).toHaveBeenCalledWith({ legalEntityId: 'le1', branchId: null, serial: 'ZK-009', name: 'Máy xưởng' }));
    const dialog = await screen.findByRole('dialog', { name: /Khóa API của thiết bị/ });
    expect(within(dialog).getByTestId('ta-device-api-key')).toHaveTextContent(KEY);
    expect(within(dialog).getAllByText(/X-Device-Key/).length).toBeGreaterThan(0);
    expect(within(dialog).getByText(/chỉ hiện một lần/i)).toBeInTheDocument();

    // Khóa không nằm trong bộ nhớ đệm của TanStack Query (danh sách hay kết quả mutation).
    expect(JSON.stringify(queryClient.getQueryCache().getAll().map((q) => q.state.data))).not.toContain(KEY);
    expect(JSON.stringify(queryClient.getMutationCache().getAll().map((m) => m.state.data))).not.toContain(KEY);

    fireEvent.click(within(dialog).getByRole('button', { name: /Đã lưu khóa, đóng/ }));
    await waitFor(() => expect(screen.queryByTestId('ta-device-api-key')).not.toBeInTheDocument());
    expect(document.body.textContent).not.toContain(KEY);
  });

  it('trùng số sê-ri (409 DUPLICATE_CODE) báo ngay tại ô sê-ri, không hiện khóa', async () => {
    vi.spyOn(taLogService, 'listDevices').mockResolvedValue(paged([]));
    vi.spyOn(taLogService, 'createDevice').mockRejectedValue(apiError(409, 'DUPLICATE_CODE', "Số sê-ri 'ZK-001' đã được khai báo cho một thiết bị khác của pháp nhân này."));
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: /Khai báo thiết bị/ }));
    fireEvent.change(await screen.findByLabelText(/Số sê-ri/), { target: { value: 'ZK-001' } });
    fireEvent.change(screen.getByLabelText(/Tên thiết bị/), { target: { value: 'Máy A' } });
    fireEvent.click(screen.getByRole('button', { name: 'Khai báo và tạo khóa' }));

    expect(await screen.findByText(/đã được khai báo cho một thiết bị khác/)).toBeInTheDocument();
    expect(screen.queryByTestId('ta-device-api-key')).not.toBeInTheDocument();
  });

  it('thiếu sê-ri / tên: báo tại ô, không gọi API', async () => {
    vi.spyOn(taLogService, 'listDevices').mockResolvedValue(paged([]));
    const create = vi.spyOn(taLogService, 'createDevice');
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: /Khai báo thiết bị/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Khai báo và tạo khóa' }));

    expect(await screen.findByText('Phải nhập số sê-ri của thiết bị.')).toBeInTheDocument();
    expect(screen.getByText('Phải nhập tên thiết bị.')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it('tạo lại khóa: hỏi xác nhận (khóa cũ hết hiệu lực), gửi đúng phiên bản, rồi hiện khóa mới một lần', async () => {
    vi.spyOn(taLogService, 'listDevices').mockResolvedValue(paged([device()]));
    const regenerate = vi.spyOn(taLogService, 'regenerateDeviceKey').mockResolvedValue({ deviceId: 'd1', apiKey: KEY, headerName: 'X-Device-Key' });
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: 'Tạo khóa mới cho Máy cổng chính' }));
    const confirm = await screen.findByRole('alertdialog', { name: /Tạo khóa mới/ });
    expect(within(confirm).getByText(/khóa đang dùng sẽ hết hiệu lực ngay/i)).toBeInTheDocument();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Tạo khóa mới' }));

    await waitFor(() => expect(regenerate).toHaveBeenCalledWith('d1', 'AAAAAAAAB9E='));
    expect(await screen.findByTestId('ta-device-api-key')).toHaveTextContent(KEY);
  });

  it('ngừng dùng: hỏi xác nhận rồi gửi isActive=false kèm phiên bản; thiết bị đã ngừng thì có nút dùng lại', async () => {
    vi.spyOn(taLogService, 'listDevices').mockResolvedValue(paged([device(), device({ id: 'd2', name: 'Máy kho', serial: 'ZK-002', isActive: false })]));
    const setStatus = vi.spyOn(taLogService, 'setDeviceStatus').mockResolvedValue(undefined);
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: 'Ngừng dùng thiết bị Máy cổng chính' }));
    const confirm = await screen.findByRole('alertdialog', { name: /Ngừng dùng thiết bị/ });
    expect(within(confirm).getByText(/bị từ chối/)).toBeInTheDocument();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Ngừng dùng' }));

    await waitFor(() => expect(setStatus).toHaveBeenCalledWith('d1', { isActive: false, rowVersionBase64: 'AAAAAAAAB9E=' }));
    expect(screen.getByRole('button', { name: 'Dùng lại thiết bị Máy kho' })).toBeInTheDocument();
  });

  it('lỗi tải danh sách: báo lỗi kèm nút thử lại', async () => {
    const list = vi.spyOn(taLogService, 'listDevices').mockRejectedValue(apiError(500, 'INTERNAL_SERVER_ERROR', 'Lỗi máy chủ'));
    wrap();

    expect(await screen.findByText('Không tải được danh sách thiết bị')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /Thử lại/ })[0]);
    await waitFor(() => expect(list.mock.calls.length).toBeGreaterThan(1));
  });

  it('chưa có thiết bị: trạng thái trống có lời gọi khai báo', async () => {
    vi.spyOn(taLogService, 'listDevices').mockResolvedValue(paged([]));
    wrap();

    expect(await screen.findByText('Chưa khai báo thiết bị nào')).toBeInTheDocument();
  });
});
