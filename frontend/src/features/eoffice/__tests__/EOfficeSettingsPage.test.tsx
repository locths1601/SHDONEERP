import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { eofficeSettingService } from '../services/eofficeSettingService';
import { EOfficeSettingsPage } from '../pages/EOfficeSettingsPage';
import type { EOfficeLegalEntitySetting } from '../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const row = (over: Partial<EOfficeLegalEntitySetting> = {}): EOfficeLegalEntitySetting => ({
  legalEntityId: 'le1',
  legalEntityCode: 'SHD',
  legalEntityName: 'SHD Việt Nam',
  id: null,
  hasSetting: false,
  unitAbbreviation: null,
  roomBookingStartMinutes: 420,
  roomBookingEndMinutes: 1200,
  newsfeedRequireApproval: true,
  newsfeedAllowComments: true,
  newsfeedApproverSelfPublish: true,
  calendarReminderMinutes: 15,
  calendarAttendanceOpenMinutes: 30,
  updatedAtUtc: null,
  rowVersionBase64: null,
  ...over,
});

const wrap = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/eoffice/settings']}>
        <EOfficeSettingsPage />
      </MemoryRouter>
    </QueryClientProvider>
  );

describe('EOfficeSettingsPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: true, permissions: [], roles: [] } as any });
  });

  it('hiện mỗi pháp nhân một dòng: mặc định 07:00 – 20:00, mã viết tắt chưa khai báo', async () => {
    vi.spyOn(eofficeSettingService, 'listLegalEntitySettings').mockResolvedValue([
      row(),
      row({ legalEntityId: 'le2', legalEntityCode: 'SHD2', legalEntityName: 'SHD Hà Nội', hasSetting: true, unitAbbreviation: 'SHDHN', roomBookingStartMinutes: 480, roomBookingEndMinutes: 1080, rowVersionBase64: 'rv' }),
    ]);
    wrap();

    expect(await screen.findByText('SHD Việt Nam')).toBeInTheDocument();
    expect(screen.getByText('07:00 – 20:00')).toBeInTheDocument();
    expect(screen.getByText('Chưa khai báo')).toBeInTheDocument();
    expect(screen.getByText('SHDHN')).toBeInTheDocument();
    expect(screen.getByText('08:00 – 18:00')).toBeInTheDocument();
  });

  it('lưu lần đầu: mã viết tắt viết hoa, không gửi rowVersion', async () => {
    vi.spyOn(eofficeSettingService, 'listLegalEntitySettings').mockResolvedValue([row()]);
    const save = vi.spyOn(eofficeSettingService, 'saveLegalEntitySetting').mockResolvedValue(undefined);
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: 'Sửa cài đặt SHD Việt Nam' }));
    fireEvent.change(await screen.findByLabelText('Mã viết tắt đơn vị'), { target: { value: ' shd ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));

    await waitFor(() =>
      expect(save).toHaveBeenCalledWith('le1', {
        unitAbbreviation: 'SHD',
        roomBookingStartMinutes: 420,
        roomBookingEndMinutes: 1200,
        newsfeedRequireApproval: true,
        newsfeedAllowComments: true,
        newsfeedApproverSelfPublish: true,
        calendarReminderMinutes: 15,
        calendarAttendanceOpenMinutes: 30,
        rowVersionBase64: null,
      })
    );
  });

  it('mã viết tắt có "/" hoặc dấu bị chặn ngay trên form, không gọi API', async () => {
    vi.spyOn(eofficeSettingService, 'listLegalEntitySettings').mockResolvedValue([row({ hasSetting: true, rowVersionBase64: 'rv' })]);
    const save = vi.spyOn(eofficeSettingService, 'saveLegalEntitySetting').mockResolvedValue(undefined);
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: 'Sửa cài đặt SHD Việt Nam' }));
    fireEvent.change(await screen.findByLabelText('Mã viết tắt đơn vị'), { target: { value: 'SHD/HN' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));

    expect(await screen.findByText('Chỉ gồm chữ không dấu, số, "-" hoặc "_".')).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });

  it('nhắc lịch ngoài 0–1440 phút bị chặn trên form, không gọi API', async () => {
    vi.spyOn(eofficeSettingService, 'listLegalEntitySettings').mockResolvedValue([row({ hasSetting: true, rowVersionBase64: 'rv' })]);
    const save = vi.spyOn(eofficeSettingService, 'saveLegalEntitySetting').mockResolvedValue(undefined);
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: 'Sửa cài đặt SHD Việt Nam' }));
    fireEvent.change(await screen.findByLabelText('Nhắc lịch trước (phút)'), { target: { value: '2000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));

    expect(await screen.findByText('Từ 0 đến 1440 phút.')).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  });

  it('xung đột phiên bản (409): hiện cảnh báo và nút tải lại mới nhất', async () => {
    vi.spyOn(eofficeSettingService, 'listLegalEntitySettings').mockResolvedValue([row({ hasSetting: true, unitAbbreviation: 'SHD', rowVersionBase64: 'rv' })]);
    const conflict = Object.assign(new Error('Dữ liệu đã bị người khác thay đổi. Vui lòng tải lại trang.'), { status: 409, code: 'CONCURRENCY_CONFLICT' });
    const save = vi.spyOn(eofficeSettingService, 'saveLegalEntitySetting').mockRejectedValue(conflict);
    wrap();

    fireEvent.click(await screen.findByRole('button', { name: 'Sửa cài đặt SHD Việt Nam' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Lưu cài đặt' }));

    expect(await screen.findByText('Xung đột phiên bản dữ liệu (409 Conflict)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tải lại mới nhất/ })).toBeInTheDocument();
    expect(save).toHaveBeenCalledWith('le1', expect.objectContaining({ rowVersionBase64: 'rv' }));
  });

  it('không có pháp nhân trong phạm vi: hiện trạng thái trống', async () => {
    vi.spyOn(eofficeSettingService, 'listLegalEntitySettings').mockResolvedValue([]);
    wrap();

    expect(await screen.findByText('Không có pháp nhân nào trong phạm vi của bạn')).toBeInTheDocument();
  });
});
