import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { hrmSetupService } from '../services/hrmSetupService';
import type { HrmSetupItem } from '../types';
import { HrmSetupPage } from '../pages/HrmSetupPage';

const item = (over: Partial<HrmSetupItem> = {}): HrmSetupItem => ({
  id: 'i1', code: 'SEASONAL', name: 'Thời vụ', description: null, sortOrder: 10, isActive: true, isSystem: false,
  rowVersionBase64: 'rv-1', createdAtUtc: '2026-01-01T00:00:00Z',
  badgeTone: 'info', allowedOnOnboarding: true, countsAsWorking: true, ...over,
});

// jsdom không có ResizeObserver (thanh Tabs / lưới dùng để đo tràn)
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const wrap = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/hrm/setup?tab=employee-statuses']}>
        <HrmSetupPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe('HrmSetupPage / SetupItemDrawer — 409 (FE-6 P1)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: true, permissions: [], roles: [] } as any });
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([] as any);
  });

  it('lưu lại sau 409 vẫn gửi rowVersion cũ cho tới khi bấm "Tải lại mới nhất"', async () => {
    const list = vi.spyOn(hrmSetupService, 'list').mockResolvedValue([item()]);
    const update = vi.spyOn(hrmSetupService, 'update').mockRejectedValue({
      status: 409, code: 'CONCURRENCY_CONFLICT', message: 'Bản ghi đã bị người khác sửa.',
    });
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: 'Sửa Thời vụ' }));
    // Người khác đã sửa: lần tải lại danh sách sau 409 trả bản mới
    list.mockResolvedValue([item({ name: 'Thời vụ (mới)', rowVersionBase64: 'rv-2' })]);
    fireEvent.click(await screen.findByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText('Xung đột phiên bản dữ liệu (409 Conflict)')).toBeTruthy();
    await waitFor(() => expect(list.mock.calls.length).toBeGreaterThanOrEqual(2));
    // Ngăn kéo đã nhận bản "sống" mới (tiêu đề đổi) trước khi bấm Lưu lần 2
    await screen.findAllByText(/Thời vụ \(mới\)/);

    // Bấm Lưu lần 2 (chưa nạp lại) → phải vẫn là rv-1 để backend tiếp tục báo 409, không ghi đè.
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
    expect(update.mock.calls[1][2]).toMatchObject({ rowVersionBase64: 'rv-1' });

    // Nạp lại bản mới → lần lưu sau dùng rv-2
    update.mockResolvedValueOnce(undefined);
    fireEvent.click(await screen.findByRole('button', { name: /Tải lại mới nhất/ }));
    await waitFor(() => expect(screen.queryByText('Xung đột phiên bản dữ liệu (409 Conflict)')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(3));
    expect(update.mock.calls[2][2]).toMatchObject({ rowVersionBase64: 'rv-2', name: 'Thời vụ (mới)' });
  });
});
