import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { taSetupService } from '../services/taSetupService';
import type { TaCatalogKey, TaLegalEntitySetting, TaShift } from '../types';
import { TaSetupPage } from '../pages/TaSetupPage';

// jsdom không có ResizeObserver (thanh Tabs / lưới dùng để đo tràn)
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const nightShift = (over: Partial<TaShift> = {}): TaShift => ({
  id: 's1',
  legalEntityId: null,
  legalEntityName: null,
  code: 'CA_DEM',
  name: 'Ca đêm',
  isActive: true,
  createdAtUtc: '2026-12-01T00:00:00Z',
  rowVersionBase64: 'rv-1',
  description: null,
  shiftCardCount: 1,
  theoryNonOtMinutes: 480,
  isAttendanceExempt: false,
  logRuleId: null,
  lateEarlyRuleId: null,
  generalRuleId: null,
  otScaleSetId: null,
  startOffsetMinutes: 1320,
  endOffsetMinutes: 1800,
  periods: [
    { seq: 1, startOffsetMinutes: 1320, endOffsetMinutes: 1800, isWorking: true, useForCardCount: true, isRequired: true, otIndex: 0, autoApproveOt: false },
  ],
  ...over,
});

const wrap = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[url]}>
        <TaSetupPage />
      </MemoryRouter>
    </QueryClientProvider>
  );

describe('TaSetupPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: true, permissions: [], roles: [] } as any });
    vi.spyOn(legalEntityService, 'getLookup').mockResolvedValue([{ id: 'le1', code: 'SHD', name: 'SHD Việt Nam', status: 'Active' }] as any);
  });

  it('hiển thị đủ tab và lưới ca với giờ ca qua đêm dạng "(+1)"', async () => {
    const list = vi.spyOn(taSetupService, 'list').mockImplementation(async (catalog: TaCatalogKey) => (catalog === 'shifts' ? [nightShift()] : []) as any);
    wrap('/ta/setup?tab=shifts');

    expect(await screen.findByText('CA_DEM')).toBeInTheDocument();
    expect(screen.getByText('22:00 – 06:00 (+1)')).toBeInTheDocument();
    expect(screen.getByText('8 giờ')).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith('shifts', expect.objectContaining({ includeInactive: false }));
    for (const label of ['Ca làm việc', 'Mẫu ngày', 'Mẫu tuần', 'Quy tắc nhận log', 'Bộ hệ số OT', 'Loại nghỉ', 'Cài đặt pháp nhân']) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
  });

  it('sửa ca: gửi khoảng thời gian dạng offset phút + rowVersion lúc mở form', async () => {
    vi.spyOn(taSetupService, 'list').mockImplementation(async (catalog: TaCatalogKey) => (catalog === 'shifts' ? [nightShift()] : []) as any);
    const update = vi.spyOn(taSetupService, 'update').mockResolvedValue(undefined);
    wrap('/ta/setup?tab=shifts');

    fireEvent.click(await screen.findByRole('button', { name: 'Sửa Ca đêm' }));
    expect(await screen.findByTestId('ta-shift-theory-minutes')).toHaveTextContent('8 giờ');
    // Ngăn kéo đưa con trỏ vào ô nhập được đầu tiên (Mã bị khoá khi sửa → ô Tên).
    await waitFor(() => expect(document.activeElement).toHaveAttribute('id', 'ta-shifts-name'));
    expect(document.getElementById('ta-shifts-code')).toBeDisabled();
    // Thanh thời gian: ca qua đêm dùng trục 48h, có đúng một đoạn làm việc và tóm tắt giờ ca.
    const timeline = screen.getByTestId('ta-shift-timeline');
    expect(screen.getByTestId('ta-shift-span')).toHaveTextContent('22:00 – 06:00 (+1) (8 giờ)');
    expect(timeline.querySelectorAll('[data-kind="work"]')).toHaveLength(1);
    expect(within(timeline).getByRole('img').getAttribute('aria-label')).toContain('0–48 giờ');
    // Mốc "hôm sau" là nút bật/tắt cùng cỡ với ô giờ (không còn checkbox tự vẽ).
    expect(screen.getByRole('button', { name: 'Giờ kết thúc của khoảng 1 thuộc ngày hôm sau' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Giờ bắt đầu của khoảng 1 thuộc ngày hôm sau' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    const [catalog, id, payload] = update.mock.calls[0];
    expect(catalog).toBe('shifts');
    expect(id).toBe('s1');
    expect(payload).toMatchObject({
      name: 'Ca đêm',
      rowVersionBase64: 'rv-1',
      shiftCardCount: 1,
      otScaleSetId: null,
      periods: [{ seq: 1, startOffsetMinutes: 1320, endOffsetMinutes: 1800, isWorking: true, otIndex: 0 }],
    });
    expect(payload).not.toHaveProperty('code');
  });

  it('chặn lưu khi khoảng ca chồng lấn (kiểm tra phía client)', async () => {
    const overlapping = nightShift({
      periods: [
        { seq: 1, startOffsetMinutes: 480, endOffsetMinutes: 720, isWorking: true, useForCardCount: true, isRequired: true, otIndex: 0, autoApproveOt: false },
        { seq: 2, startOffsetMinutes: 700, endOffsetMinutes: 1020, isWorking: true, useForCardCount: true, isRequired: true, otIndex: 0, autoApproveOt: false },
      ],
    });
    vi.spyOn(taSetupService, 'list').mockImplementation(async (catalog: TaCatalogKey) => (catalog === 'shifts' ? [overlapping] : []) as any);
    const update = vi.spyOn(taSetupService, 'update').mockResolvedValue(undefined);
    wrap('/ta/setup?tab=shifts');

    fireEvent.click(await screen.findByRole('button', { name: 'Sửa Ca đêm' }));
    const row = await screen.findByTestId('ta-period-row-1');
    expect(within(row).getByText(/chồng lấn/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    // Lỗi từng khoảng đã hiện ngay dưới dòng → không gửi request
    await new Promise((r) => setTimeout(r, 50));
    expect(update).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeInTheDocument();
  });

  it('thêm khoảng: nối tiếp sau khoảng kết thúc muộn nhất và cập nhật giờ ca', async () => {
    const dayShift = nightShift({
      code: 'HC',
      name: 'Hành chính',
      startOffsetMinutes: 480,
      endOffsetMinutes: 1020,
      periods: [
        { seq: 1, startOffsetMinutes: 480, endOffsetMinutes: 720, isWorking: true, useForCardCount: true, isRequired: true, otIndex: 0, autoApproveOt: false },
        { seq: 2, startOffsetMinutes: 720, endOffsetMinutes: 780, isWorking: false, useForCardCount: false, isRequired: false, otIndex: 0, autoApproveOt: false },
        { seq: 3, startOffsetMinutes: 780, endOffsetMinutes: 1020, isWorking: true, useForCardCount: true, isRequired: true, otIndex: 0, autoApproveOt: false },
      ],
    });
    vi.spyOn(taSetupService, 'list').mockImplementation(async (catalog: TaCatalogKey) => (catalog === 'shifts' ? [dayShift] : []) as any);
    wrap('/ta/setup?tab=shifts');

    fireEvent.click(await screen.findByRole('button', { name: 'Sửa Hành chính' }));
    expect(await screen.findByTestId('ta-shift-span')).toHaveTextContent('08:00 – 17:00 (9 giờ)');
    expect(screen.getByTestId('ta-shift-theory-minutes')).toHaveTextContent('8 giờ');
    expect(screen.getByTestId('ta-period-row-1')).toHaveAttribute('data-kind', 'break');
    const timeline = screen.getByTestId('ta-shift-timeline');
    expect(timeline.querySelectorAll('[data-kind="work"]')).toHaveLength(2);
    expect(timeline.querySelectorAll('[data-kind="break"]')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: /Thêm khoảng/ }));
    // Khoảng mới 17:00 – 18:00 (bắt đầu = mốc kết thúc trước đó) → giờ ca kéo dài tới 18:00, giờ công chuẩn 9 giờ.
    expect(await screen.findByTestId('ta-period-row-3')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('ta-shift-span')).toHaveTextContent('08:00 – 18:00 (10 giờ)'));
    expect(screen.getByTestId('ta-shift-theory-minutes')).toHaveTextContent('9 giờ');
  });

  it('bộ lọc phạm vi / mục ngừng dùng hiện thành chip cùng hàng toolbar và gỡ được', async () => {
    const list = vi.spyOn(taSetupService, 'list').mockImplementation(async (catalog: TaCatalogKey) => (catalog === 'shifts' ? [nightShift()] : []) as any);
    wrap('/ta/setup?tab=shifts&le=le1&inactive=1');

    expect(await screen.findByText('CA_DEM')).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith('shifts', expect.objectContaining({ legalEntityId: 'le1', includeInactive: true }));
    expect(await screen.findByText('Phạm vi: chung + SHD Việt Nam')).toBeInTheDocument();
    const inactiveChip = screen.getByText('Gồm mục ngừng dùng');
    // Nhãn phạm vi của dòng dùng StatusBadge chung.
    expect(screen.getByText('Chung tập đoàn')).toBeInTheDocument();

    fireEvent.click(within(inactiveChip.parentElement as HTMLElement).getByRole('button', { name: 'Bỏ bộ lọc này' }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith('shifts', expect.objectContaining({ legalEntityId: 'le1', includeInactive: false })));
    fireEvent.click(screen.getByRole('button', { name: 'Xoá tất cả bộ lọc' }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith('shifts', expect.objectContaining({ legalEntityId: undefined, includeInactive: false })));
    expect(screen.queryByText('Phạm vi: chung + SHD Việt Nam')).toBeNull();
  });

  it('ngừng sử dụng gặp 409: tải lại, giữ hộp thoại với cảnh báo rồi xác nhận lại bằng phiên bản mới', async () => {
    const list = vi.spyOn(taSetupService, 'list').mockImplementation(async (catalog: TaCatalogKey) => (catalog === 'shifts' ? [nightShift()] : []) as any);
    const changeStatus = vi
      .spyOn(taSetupService, 'changeStatus')
      .mockRejectedValueOnce(Object.assign(new Error('Dữ liệu đã thay đổi'), { status: 409, code: 'CONCURRENCY_CONFLICT' }))
      .mockResolvedValueOnce(undefined);
    wrap('/ta/setup?tab=shifts');

    fireEvent.click(await screen.findByRole('button', { name: 'Ngừng sử dụng Ca đêm' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Ngừng sử dụng ca làm việc?');
    expect(dialog).toHaveTextContent('CA_DEM — Ca đêm');
    expect(dialog).toHaveTextContent('Hệ thống từ chối nếu mục đang được ca / mẫu lịch / gán lịch khác sử dụng.');

    list.mockImplementation(async (catalog: TaCatalogKey) => (catalog === 'shifts' ? [nightShift({ name: 'Ca đêm (mới)', rowVersionBase64: 'rv-2' })] : []) as any);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ngừng sử dụng' }));
    await waitFor(() => expect(changeStatus).toHaveBeenCalledWith('shifts', 's1', false, 'rv-1'));
    expect(await within(dialog).findByText(/Dữ liệu vừa được người khác thay đổi/)).toBeInTheDocument();
    expect(screen.getByRole('alertdialog')).toHaveTextContent('CA_DEM — Ca đêm (mới)');

    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Ngừng sử dụng' }));
    await waitFor(() => expect(changeStatus).toHaveBeenLastCalledWith('shifts', 's1', false, 'rv-2'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('lưu bị 403: ngăn kéo báo rõ không có quyền; 409 nghiệp vụ không bị hiểu nhầm thành xung đột phiên bản', async () => {
    vi.spyOn(taSetupService, 'list').mockImplementation(async (catalog: TaCatalogKey) => (catalog === 'shifts' ? [nightShift()] : []) as any);
    const update = vi
      .spyOn(taSetupService, 'update')
      .mockRejectedValueOnce(Object.assign(new Error('Forbidden'), { status: 403, traceId: 'trace-403' }))
      .mockRejectedValueOnce(Object.assign(new Error('Ca đang được mẫu ngày D_HC sử dụng.'), { status: 409, code: 'HAS_DEPENDENT_RECORDS' }))
      .mockRejectedValueOnce(Object.assign(new Error('Bản ghi đã bị người khác sửa.'), { status: 409, code: 'CONCURRENCY_CONFLICT' }));
    wrap('/ta/setup?tab=shifts');

    fireEvent.click(await screen.findByRole('button', { name: 'Sửa Ca đêm' }));
    await screen.findByTestId('ta-shift-timeline');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText('Bạn không có quyền thực hiện thao tác này')).toBeInTheDocument();
    expect(screen.getByText('trace-403')).toBeInTheDocument();
    expect(screen.queryByText(/Xung đột phiên bản/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText('Ca đang được mẫu ngày D_HC sử dụng.')).toBeInTheDocument();
    expect(screen.queryByText(/Xung đột phiên bản/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Tải lại mới nhất/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByText(/Xung đột phiên bản/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tải lại mới nhất/ })).toBeInTheDocument();
    expect(update).toHaveBeenCalledTimes(3);
  });

  it('tab cài đặt pháp nhân: một dòng / pháp nhân, chưa cài đặt hiện "Mặc định"', async () => {
    const setting: TaLegalEntitySetting = {
      legalEntityId: 'le1',
      legalEntityCode: 'SHD',
      legalEntityName: 'SHD Việt Nam',
      hasSetting: false,
      nightStartMinutes: 1320,
      nightEndMinutes: 360,
      periodStartDay: 1,
      compOffEnabled: false,
      compOffExpiryMonths: 0,
      confirmationDays: 3,
      otLateRegistrationDays: 0,
      mobilePhotoRequired: false,
      rowVersionBase64: null,
    };
    const list = vi.spyOn(taSetupService, 'list').mockResolvedValue([]);
    vi.spyOn(taSetupService, 'listLegalEntitySettings').mockResolvedValue([setting]);
    wrap('/ta/setup?tab=legal-entity-settings');

    expect(await screen.findByText('22:00 – 06:00')).toBeInTheDocument();
    expect(screen.getByText('Mặc định')).toBeInTheDocument();
    expect(list).not.toHaveBeenCalled();
  });

  describe('sao chép ca', () => {
    const twoPeriodShift = () =>
      nightShift({
        id: 's9',
        code: 'CA1',
        name: 'Ca 1 (06:00-14:00)',
        startOffsetMinutes: 360,
        endOffsetMinutes: 840,
        periods: [
          { seq: 1, startOffsetMinutes: 360, endOffsetMinutes: 600, isWorking: true, useForCardCount: true, isRequired: true, otIndex: 0, autoApproveOt: false },
          { seq: 2, startOffsetMinutes: 600, endOffsetMinutes: 840, isWorking: true, useForCardCount: true, isRequired: true, otIndex: 0, autoApproveOt: false },
        ],
      });
    const listShifts = (items: TaShift[]) =>
      vi.spyOn(taSetupService, 'list').mockImplementation(async (catalog: TaCatalogKey) => (catalog === 'shifts' ? items : []) as any);

    it('copy_button_only_with_manage_permission', async () => {
      listShifts([twoPeriodShift()]);
      useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions: ['ta.setup.view'], roles: [] } as any });
      const view = wrap('/ta/setup?tab=shifts');
      expect(await screen.findByText('CA1')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Sao chép/ })).toBeNull();
      expect(screen.queryByRole('button', { name: /^Sửa / })).toBeNull();
      view.unmount();

      useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: false, permissions: ['ta.setup.view', 'ta.setup.manage'], roles: [] } as any });
      wrap('/ta/setup?tab=shifts');
      expect(await screen.findByRole('button', { name: 'Sao chép Ca 1 (06:00-14:00)' })).toBeInTheDocument();
    });

    it('copy_opens_create_drawer_prefilled_code_empty_name_suffixed', async () => {
      listShifts([twoPeriodShift()]);
      wrap('/ta/setup?tab=shifts');

      fireEvent.click(await screen.findByRole('button', { name: 'Sao chép Ca 1 (06:00-14:00)' }));
      expect(await screen.findByTestId('ta-period-row-0')).toBeInTheDocument();
      expect(screen.getByTestId('ta-period-row-1')).toBeInTheDocument();
      expect(screen.queryByTestId('ta-period-row-2')).toBeNull();
      expect(document.getElementById('ta-shifts-code')).toHaveValue('');
      expect(document.getElementById('ta-shifts-code')).toBeEnabled();
      expect(document.getElementById('ta-shifts-name')).toHaveValue('Ca 1 (06:00-14:00) (bản sao)');
      // Chế độ tạo mới: tiêu đề là nhãn tạo của danh mục, nút lưu là "Tạo mới".
      expect(screen.getByRole('button', { name: 'Tạo mới' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Lưu thay đổi' })).toBeNull();
      await waitFor(() => expect(document.activeElement).toHaveAttribute('id', 'ta-shifts-code'));
    });

    it('copy_save_posts_create_not_update', async () => {
      listShifts([twoPeriodShift()]);
      const create = vi.spyOn(taSetupService, 'create').mockResolvedValue(undefined as any);
      const update = vi.spyOn(taSetupService, 'update').mockResolvedValue(undefined);
      wrap('/ta/setup?tab=shifts');

      fireEvent.click(await screen.findByRole('button', { name: 'Sao chép Ca 1 (06:00-14:00)' }));
      await screen.findByTestId('ta-period-row-1');
      fireEvent.change(document.getElementById('ta-shifts-code') as HTMLInputElement, { target: { value: 'ca1_copy' } });
      fireEvent.click(screen.getByRole('button', { name: 'Tạo mới' }));

      await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
      const [catalog, payload] = create.mock.calls[0];
      expect(catalog).toBe('shifts');
      expect(payload).toMatchObject({
        code: 'CA1_COPY',
        name: 'Ca 1 (06:00-14:00) (bản sao)',
        legalEntityId: null,
        periods: [
          { seq: 1, startOffsetMinutes: 360, endOffsetMinutes: 600 },
          { seq: 2, startOffsetMinutes: 600, endOffsetMinutes: 840 },
        ],
      });
      expect(payload).not.toHaveProperty('rowVersionBase64');
      expect(update).not.toHaveBeenCalled();
    });
  });
});
