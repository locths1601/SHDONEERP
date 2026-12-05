import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { orgStructureService, type Grade, type GradeScale } from '../orgStructure';
import { GradeScalesPage } from '../pages/GradeScalesPage';

const scale: GradeScale = {
  id: 's1', code: 'TEACHER', name: 'Thang Giảng viên', sortOrder: 1, isActive: true, isSystem: false,
  scopeType: 'Group', activeGradeCount: 2, rowVersionBase64: 'rv-s1',
};
const grade = (over: Partial<Grade>): Grade => ({
  id: 'g1', gradeScaleId: 's1', code: 'B1', name: 'Bậc 1', rank: 1, isActive: true,
  salaryVisible: false, activeHolderCount: 0, rowVersionBase64: 'rv-g1', ...over,
});

const wrap = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <GradeScalesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe('GradeScalesPage — trạng thái & xác nhận ngừng (FE-6)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: true, permissions: [], roles: [] } as any });
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([] as any);
  });

  it('ngừng thang phải qua ConfirmDialog; Hủy thì không gọi API', async () => {
    vi.spyOn(orgStructureService, 'scales').mockResolvedValue([scale]);
    vi.spyOn(orgStructureService, 'grades').mockResolvedValue([]);
    const setActive = vi.spyOn(orgStructureService, 'setScaleActive').mockResolvedValue(undefined);
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: 'Ngừng thang' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Ngừng thang cấp bậc?')).toBeTruthy();
    expect(setActive).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Hủy bỏ' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(setActive).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Ngừng thang' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Ngừng thang' }));
    await waitFor(() => expect(setActive).toHaveBeenCalledWith('s1', false, 'rv-s1'));
  });

  it('kích hoạt lại bậc không cần xác nhận', async () => {
    vi.spyOn(orgStructureService, 'scales').mockResolvedValue([scale]);
    vi.spyOn(orgStructureService, 'grades').mockResolvedValue([grade({ isActive: false })]);
    const setActive = vi.spyOn(orgStructureService, 'setGradeActive').mockResolvedValue(undefined);
    wrap();
    // Bậc ngừng dùng chỉ hiện khi bật "Hiện mục ngừng dùng"
    fireEvent.click(await screen.findByRole('switch', { name: 'Hiện mục ngừng dùng' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Kích hoạt Bậc 1' }));
    await waitFor(() => expect(setActive).toHaveBeenCalledWith('g1', true, 'rv-g1'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('409 khi lưu thang → banner xung đột trong ngăn kéo; "Tải lại mới nhất" nạp bản mới và dùng rowVersion mới', async () => {
    const scales = vi.spyOn(orgStructureService, 'scales').mockResolvedValue([scale]);
    vi.spyOn(orgStructureService, 'grades').mockResolvedValue([]);
    const update = vi.spyOn(orgStructureService, 'updateScale')
      .mockRejectedValueOnce({ status: 409, code: 'CONCURRENCY_CONFLICT', message: 'Bản ghi đã bị người khác sửa.' })
      .mockResolvedValueOnce(undefined);
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: 'Sửa thang' }));
    scales.mockResolvedValue([{ ...scale, name: 'Thang GV (mới)', rowVersionBase64: 'rv-s1-new' }]);
    fireEvent.click(await screen.findByRole('button', { name: 'Lưu' }));
    expect(await screen.findByText('Xung đột phiên bản dữ liệu (409 Conflict)')).toBeTruthy();
    expect(update).toHaveBeenLastCalledWith('s1', expect.objectContaining({ rowVersionBase64: 'rv-s1' }));

    // Danh sách tự tải lại (onSettled) → nạp bản mới nhất vào form
    await waitFor(() => expect(scales).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole('button', { name: /Tải lại mới nhất/ }));
    await waitFor(() => expect(screen.queryByText('Xung đột phiên bản dữ liệu (409 Conflict)')).toBeNull());
    expect((screen.getByLabelText(/Tên thang/) as HTMLInputElement).value).toBe('Thang GV (mới)');

    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));
    await waitFor(() => expect(update).toHaveBeenLastCalledWith('s1', expect.objectContaining({ rowVersionBase64: 'rv-s1-new' })));
  });

  it('403 khi tải thang → báo không có quyền thay vì màn trống', async () => {
    vi.spyOn(orgStructureService, 'scales').mockRejectedValue({ status: 403, message: 'Forbidden' });
    wrap();
    expect(await screen.findByText('Bạn không có quyền xem nội dung này')).toBeTruthy();
  });

  it('lỗi thường → nút Thử lại gọi lại API', async () => {
    const scales = vi.spyOn(orgStructureService, 'scales').mockRejectedValue({ status: 500, message: 'Lỗi máy chủ', traceId: 't-1' });
    wrap();
    fireEvent.click(await screen.findByRole('button', { name: /Thử lại/ }));
    await waitFor(() => expect(scales).toHaveBeenCalledTimes(2));
  });
});
