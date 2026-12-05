import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuthStore } from '@/stores/authStore';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { employeeService } from '@/services/employeeService';
import { orgUnitService } from '@/services/orgUnitService';
import { taLogService } from '../services/taLogService';
import { TaLogPage } from '../pages/TaLogPage';
import type { TaLogImportBatchRow } from '../types';
import { parseBatchErrors } from '../utils/importBatch';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const batch = (over: Partial<TaLogImportBatchRow> = {}): TaLogImportBatchRow => ({
  id: 'b1',
  legalEntityId: 'le1',
  legalEntityName: 'SHD Việt Nam',
  fileName: 'log-thang-12.xlsx',
  totalRows: 1200,
  acceptedRows: 1198,
  rejectedRows: 2,
  status: 'Committed',
  errorsJson: JSON.stringify([
    { row: 4, code: '9999', time: '01/12/2026 08:00', result: 'UnknownCode', message: 'Mã chấm công 9999 chưa gán cho nhân viên nào của pháp nhân này.' },
    { row: 9, code: '1001', time: '01/12/2026 08:03', result: 'Duplicate', message: 'Nhân viên đã có log chấm công đúng phút này.' },
  ]),
  createdByUserId: 'u1',
  createdByName: 'Trần HR',
  createdAtUtc: '2026-12-02T02:15:00Z',
  ...over,
});

const paged = <T,>(items: T[], total = items.length) => ({ items, page: 1, pageSize: 25, totalItems: total, totalPages: Math.max(1, Math.ceil(total / 25)) });

const signIn = (user: { isAdmin?: boolean; permissions?: string[] }) =>
  useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions: [], roles: [], ...user } as any });

// MainLayout bọc cả ứng dụng trong TooltipProvider; nút đóng của Modal (IconButton) cần nó.
const wrap = (url = '/ta/logs?tab=imports') =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[url]}>
          <TaLogPage />
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );

const apiError = (status: number, code: string, message: string) => Object.assign(new Error(message), { status, code });

describe('TaLogPage — tab "Lịch sử nhập" và quyền ta.log.import', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    signIn({ isAdmin: true });
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as any);
    vi.spyOn(orgUnitService, 'getTree').mockResolvedValue([] as any);
    vi.spyOn(employeeService, 'getLookup').mockResolvedValue([] as any);
    vi.spyOn(taLogService, 'listProfiles').mockResolvedValue(paged([]) as any);
    vi.spyOn(taLogService, 'listLogs').mockResolvedValue(paged([]) as any);
  });

  it('mỗi dòng một đợt nhập: tệp, số dòng thành log / bỏ qua, người nhập, thời điểm', async () => {
    const list = vi.spyOn(taLogService, 'listImportBatches').mockResolvedValue(paged([batch(), batch({ id: 'b2', fileName: 'log-bo-sung.csv', totalRows: 3, acceptedRows: 3, rejectedRows: 0, errorsJson: null })]));
    wrap();

    expect(await screen.findByText('log-thang-12.xlsx')).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith({ legalEntityId: undefined, sortBy: undefined, sortOrder: undefined, pageNumber: 1, pageSize: 25 });
    expect(screen.getByText('log-bo-sung.csv')).toBeInTheDocument();
    expect(screen.getByText('1.200')).toBeInTheDocument();
    expect(screen.getByText('1.198')).toBeInTheDocument();
    expect(screen.getAllByText('Trần HR').length).toBe(2);
    expect(screen.getAllByText('SHD Việt Nam').length).toBeGreaterThan(0);
    // Chỉ đợt có dòng bị bỏ qua mới có nút xem chi tiết.
    expect(screen.getAllByRole('button', { name: /^Xem \d+ dòng bị bỏ qua/ }).length).toBe(1);
  });

  it('xem dòng bị bỏ qua của một đợt nhập: số dòng, mã, thời gian, kết quả và lý do', async () => {
    vi.spyOn(taLogService, 'listImportBatches').mockResolvedValue(paged([batch()]));
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: 'Xem 2 dòng bị bỏ qua của tệp log-thang-12.xlsx' }));

    const list = await screen.findByTestId('ta-log-import-batch-errors');
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('4');
    expect(items[0]).toHaveTextContent('Mã lạ');
    expect(items[0]).toHaveTextContent('9999');
    expect(items[0]).toHaveTextContent('Mã chấm công 9999 chưa gán');
    expect(items[1]).toHaveTextContent('Trùng log');
  });

  it('chưa có đợt nhập nào: trạng thái trống kèm nút nhập từ tệp mở ngăn kéo nhập', async () => {
    vi.spyOn(taLogService, 'listImportBatches').mockResolvedValue(paged([]));
    wrap();

    expect(await screen.findByText('Chưa có đợt nhập log nào')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /Nhập từ tệp/ })[0]);
    expect(await screen.findByText('Nhập log chấm công từ tệp')).toBeInTheDocument();
  });

  it('lỗi tải: báo lỗi kèm nút thử lại', async () => {
    const list = vi.spyOn(taLogService, 'listImportBatches').mockRejectedValueOnce(apiError(500, 'INTERNAL', 'Máy chủ lỗi')).mockResolvedValueOnce(paged([batch()]));
    wrap();

    expect(await screen.findByText('Không tải được lịch sử nhập')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('log-thang-12.xlsx')).toBeInTheDocument();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('có quyền xem / thêm / hủy log nhưng KHÔNG có ta.log.import: không có tab lịch sử nhập, không có nút nhập, không gọi API nhập', async () => {
    signIn({ permissions: ['ta.log.view', 'ta.log.create', 'ta.log.delete', 'ta.log.export'] });
    const list = vi.spyOn(taLogService, 'listImportBatches').mockResolvedValue(paged([batch()]));
    wrap('/ta/logs?tab=imports');

    // Tab bị ẩn nên URL ?tab=imports rơi về tab mặc định.
    await waitFor(() => expect(taLogService.listProfiles).toHaveBeenCalled());
    expect(screen.queryByText('Lịch sử nhập')).not.toBeInTheDocument();
    expect(list).not.toHaveBeenCalled();
  });

  it('tab log: nút "Nhập từ tệp" chỉ hiện khi có ta.log.import', async () => {
    signIn({ permissions: ['ta.log.view', 'ta.log.create'] });
    const { unmount } = wrap('/ta/logs?tab=logs');
    await waitFor(() => expect(taLogService.listLogs).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Nhập từ tệp' })).not.toBeInTheDocument();
    unmount();

    signIn({ permissions: ['ta.log.view', 'ta.log.import'] });
    wrap('/ta/logs?tab=logs');
    fireEvent.click(await screen.findByRole('button', { name: 'Nhập từ tệp' }));
    expect(await screen.findByText('Nhập log chấm công từ tệp')).toBeInTheDocument();
  });
});

describe('parseBatchErrors', () => {
  it('đọc danh sách dòng bị bỏ qua; rỗng hoặc hỏng thì trả mảng rỗng', () => {
    expect(parseBatchErrors('[{"row":4,"code":"9999","time":"x","result":"UnknownCode","message":null}]')).toEqual([
      { row: 4, code: '9999', time: 'x', result: 'UnknownCode', message: null },
    ]);
    expect(parseBatchErrors(null)).toEqual([]);
    expect(parseBatchErrors('{"row":1}')).toEqual([]);
    expect(parseBatchErrors('không phải json')).toEqual([]);
    expect(parseBatchErrors('[1,"a",{"code":"thiếu row"}]')).toEqual([]);
  });
});
