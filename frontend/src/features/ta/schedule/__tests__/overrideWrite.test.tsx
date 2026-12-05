import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import type { ReactNode } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { taScheduleService } from '../services/taScheduleService';
import { TA_SCHEDULE_QUERY_KEY, useBulkUpsertTaOverrides } from '../hooks/useTaSchedule';
import type { TaOverrideImportCommitResult, TaOverrideImportPreview, TaOverrideWriteChunk } from '../types';
import { describeOverrideWrite, hasUnsavedOverrideDays } from '../utils/overrideWrite';
import { OverrideImportDrawer } from '../components/OverrideImportDrawer';
import type { GridEntryScope } from '../utils/gridEntry';

/**
 * T37 — đổi ca hàng loạt và nhập Excel được máy chủ ghi theo từng lô. Mọi lô lưu được thì thông báo như cũ; có lô
 * bị người khác tranh chấp thì người dùng phải biết còn bao nhiêu ngày / nhân viên chưa lưu, và form ở lại để lưu lại.
 */

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

/** Ngăn kéo mở ở tab lưới (T39): lưới cần bảng phân ca + danh mục mẫu ngày; các test tệp chuyển sang tab "Tải tệp Excel". */
const SCOPE: GridEntryScope = { view: 'week', periodLabel: '07/12 – 13/12/2026', filter: { from: '2026-12-07', to: '2026-12-13' } };
const stubGridTab = () => {
  vi.spyOn(taScheduleService, 'getRoster').mockResolvedValue({ items: [], page: 1, pageSize: 100, totalItems: 0, totalPages: 0 });
  vi.spyOn(taScheduleService, 'listOverrideImportPatterns').mockResolvedValue([]);
};
const openFileTab = () => fireEvent.click(screen.getByRole('radio', { name: 'Tải tệp Excel' }));

const chunk = (over: Partial<TaOverrideWriteChunk>): TaOverrideWriteChunk => ({
  index: 1,
  employeeIds: ['e1'],
  days: 62,
  created: 62,
  updated: 0,
  saved: true,
  errorCode: null,
  errorMessage: null,
  ...over,
});

const conflicted = (index: number, employeeIds: string[], days: number) =>
  chunk({ index, employeeIds, days, created: 0, saved: false, errorCode: 'CONCURRENCY_CONFLICT', errorMessage: 'Có ngày vừa được người khác đổi ca.' });

/** 3 lô, lô giữa (2 nhân viên, 124 ngày) không lưu được. */
const PARTIAL = {
  created: 100,
  updated: 24,
  failed: 124,
  chunks: [chunk({ index: 1, employeeIds: ['e1'] }), conflicted(2, ['e2', 'e3'], 124), chunk({ index: 3, employeeIds: ['e4'] })],
};

describe('describeOverrideWrite — thông báo sau khi ghi đổi ca theo lô', () => {
  it('mọi lô đã lưu: thông báo thành công như trước khi chia lô', () => {
    const all = { created: 3, updated: 1, failed: 0, chunks: [chunk({ created: 3, updated: 1, days: 4 })] };

    expect(describeOverrideWrite('bulk', all)).toEqual({ tone: 'success', message: 'Đã đổi ca: 3 ngày tạo mới, 1 ngày cập nhật.' });
    expect(describeOverrideWrite('import', all)).toEqual({ tone: 'success', message: 'Đã nhập đổi ca: 3 ngày thêm mới, 1 ngày ghi đè.' });
    expect(hasUnsavedOverrideDays(all)).toBe(false);
  });

  it('kết quả không kèm thông tin lô vẫn là thành công', () => {
    expect(describeOverrideWrite('bulk', { created: 2, updated: 0 })).toEqual({ tone: 'success', message: 'Đã đổi ca: 2 ngày tạo mới, 0 ngày cập nhật.' });
    expect(describeOverrideWrite('bulk', undefined).tone).toBe('success');
    expect(hasUnsavedOverrideDays(undefined)).toBe(false);
  });

  it('có lô không lưu được: cảnh báo, nêu phần đã lưu, số ngày và số nhân viên chưa lưu, và cách làm tiếp', () => {
    const bulk = describeOverrideWrite('bulk', PARTIAL);

    expect(bulk.tone).toBe('warning');
    expect(bulk.message).toBe('Đã đổi ca: 100 ngày tạo mới, 24 ngày cập nhật.');
    expect(bulk.description).toContain('124 ngày');
    expect(bulk.description).toContain('2 nhân viên');
    expect(bulk.description).toContain('Lưu');
    expect(hasUnsavedOverrideDays(PARTIAL)).toBe(true);

    const imported = describeOverrideWrite('import', PARTIAL);
    expect(imported.tone).toBe('warning');
    expect(imported.message).toBe('Đã nhập đổi ca: 100 ngày thêm mới, 24 ngày ghi đè.');
    expect(imported.description).toContain('124 ngày');
  });
});

const wrapper = (queryClient: QueryClient) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>{children}</MemoryRouter>
      </QueryClientProvider>
    );
  };

const newQueryClient = () => new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

describe('đổi ca hàng loạt — có lô không lưu được', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('báo cảnh báo thay vì thành công và vẫn làm mới lịch', async () => {
    vi.spyOn(taScheduleService, 'bulkUpsertDailyOverrides').mockResolvedValue(PARTIAL);
    const success = vi.spyOn(toast, 'success').mockImplementation(() => '');
    const warning = vi.spyOn(toast, 'warning').mockImplementation(() => '');
    const queryClient = newQueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const { result } = renderHook(() => useBulkUpsertTaOverrides(), { wrapper: wrapper(queryClient) });

    const saved = await result.current.mutateAsync({
      employeeIds: ['e1', 'e2', 'e3', 'e4'], fromDate: '2099-01-01', toDate: '2099-03-03', dailyPatternId: 'd1', source: 'Manual', reason: null, isoDaysOfWeek: null,
    });

    expect(saved.failed).toBe(124);
    expect(success).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalledTimes(1);
    expect(warning.mock.calls[0][0]).toBe('Đã đổi ca: 100 ngày tạo mới, 24 ngày cập nhật.');
    expect(String((warning.mock.calls[0][1] as { description?: unknown }).description)).toContain('2 nhân viên');
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: TA_SCHEDULE_QUERY_KEY }));
  });
});

describe('nhập đổi ca từ Excel — có lô không lưu được', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: true, permissions: [], roles: [] } as any });
  });

  const PREVIEW: TaOverrideImportPreview = {
    fileName: 'doi-ca.xlsx', totalRows: 1, validRows: 1, errorRows: 0, toCreate: 1, toUpdate: 0, employeeCount: 1,
    fromDate: '2026-12-07T00:00:00', toDate: '2026-12-07T00:00:00', canCommit: true,
    rows: [{
      rowNumber: 2, employeeCode: 'NV001', employeeId: 'e1', employeeName: 'Nguyễn Văn A', legalEntityId: 'le1', legalEntityName: 'SHD Việt Nam',
      dateText: '07/12/2026', workDate: '2026-12-07T00:00:00', patternCode: 'D_CD', dailyPatternId: 'd2', dailyPatternName: 'Ca đêm', shiftCode: 'CD',
      reason: null, action: 'Create', currentPatternCode: null, currentSource: null, errors: [], isValid: true,
    }],
  };

  it('cảnh báo, làm mới lịch và GIỮ ngăn kéo mở để lưu lại chính tệp đó', async () => {
    const partial: TaOverrideImportCommitResult = { ...PARTIAL, employeeCount: 4, fromDate: '2026-12-07T00:00:00', toDate: '2026-12-07T00:00:00' };
    vi.spyOn(taScheduleService, 'previewOverrideImport').mockResolvedValue(PREVIEW);
    const commit = vi.spyOn(taScheduleService, 'commitOverrideImport').mockResolvedValue(partial);
    const success = vi.spyOn(toast, 'success').mockImplementation(() => '');
    const warning = vi.spyOn(toast, 'warning').mockImplementation(() => '');
    const queryClient = newQueryClient();
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const onClose = vi.fn();
    const Wrapper = wrapper(queryClient);
    stubGridTab();
    render(<Wrapper><OverrideImportDrawer isOpen onClose={onClose} scope={SCOPE} /></Wrapper>);
    openFileTab();

    const file = new File(['x'], 'doi-ca.xlsx');
    fireEvent.change(screen.getByLabelText('Tệp nhập đổi ca'), { target: { files: [file] } });
    await screen.findByText('Thêm mới');
    fireEvent.click(screen.getByRole('button', { name: /^Lưu/ }));

    await waitFor(() => expect(warning).toHaveBeenCalledTimes(1));
    expect(commit).toHaveBeenCalledWith(file);
    expect(success).not.toHaveBeenCalled();
    expect(warning.mock.calls[0][0]).toBe('Đã nhập đổi ca: 100 ngày thêm mới, 24 ngày ghi đè.');
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: TA_SCHEDULE_QUERY_KEY }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /^Lưu/ })).toBeEnabled();
  });
});
