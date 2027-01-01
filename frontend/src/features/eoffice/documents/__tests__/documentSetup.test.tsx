import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAuthStore } from '@/stores/authStore';
import { eofficeSettingService } from '../../services/eofficeSettingService';
import { EOfficeSettingsPage } from '../../pages/EOfficeSettingsPage';
import { documentService } from '../documentService';
import { formatDocumentSymbol } from '../documentUi';
import type { DocumentBook, DocumentType } from '../types';
import type { EOfficeLegalEntitySetting } from '../../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const le = (id: string, name: string) =>
  ({ legalEntityId: id, legalEntityCode: id.toUpperCase(), legalEntityName: name, id: null, hasSetting: false, unitAbbreviation: null,
    roomBookingStartMinutes: 420, roomBookingEndMinutes: 1200, newsfeedRequireApproval: true, newsfeedAllowComments: true,
    newsfeedApproverSelfPublish: true, calendarReminderMinutes: 15, calendarAttendanceOpenMinutes: 30, updatedAtUtc: null,
    rowVersionBase64: null }) as EOfficeLegalEntitySetting;

const book = (over: Partial<DocumentBook>): DocumentBook => ({
  id: 'b1', legalEntityId: 'le1', legalEntityName: 'SHD Việt Nam', kind: 'Incoming', code: 'VBDEN', name: 'Sổ văn bản đến',
  isDefault: true, sortOrder: 10, isActive: true, updatedAtUtc: null, rowVersionBase64: 'rv', ...over,
});

const type = (over: Partial<DocumentType>): DocumentType => ({
  id: 't1', code: 'QD', name: 'Quyết định', abbreviation: 'QĐ', forIncoming: true, forOutgoing: true, sortOrder: 20, isActive: true,
  rowVersionBase64: 'rv', ...over,
});

const renderAt = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[url]}>
          <EOfficeSettingsPage />
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  );

describe('Thiết lập Văn thư (EO-02)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: true, permissions: [], roles: [] } as any });
  });

  it('số ký hiệu theo NĐ 30: số dưới 10 có số 0, loại không có chữ viết tắt chỉ ghép mã đơn vị', () => {
    expect(formatDocumentSymbol(12, 'QĐ', 'SHD')).toBe('12/QĐ-SHD');
    expect(formatDocumentSymbol(3, 'TTr', 'SHD')).toBe('03/TTr-SHD');
    expect(formatDocumentSymbol(7, null, 'SHD')).toBe('07/SHD');
  });

  it('sổ văn bản: đánh dấu sổ mặc định; pháp nhân thiếu sổ mặc định thì có nút tạo, bấm là tạo đúng pháp nhân đó', async () => {
    vi.spyOn(eofficeSettingService, 'listLegalEntitySettings').mockResolvedValue([le('le1', 'SHD Việt Nam'), le('le2', 'SHD Hà Nội')]);
    vi.spyOn(documentService, 'getManagedBooks').mockResolvedValue([
      book({}),
      book({ id: 'b2', kind: 'Outgoing', code: 'VBDI', name: 'Sổ văn bản đi' }),
      book({ id: 'b3', kind: 'Internal', code: 'VBNB', name: 'Sổ văn bản nội bộ' }),
    ]);
    const createDefaults = vi.spyOn(documentService, 'createDefaultBooks').mockResolvedValue(3);
    renderAt('/eoffice/settings?tab=document-books');

    expect(await screen.findByText('Sổ văn bản đi')).toBeInTheDocument();
    expect(screen.getAllByText('Mặc định').length).toBeGreaterThanOrEqual(3);
    fireEvent.click(screen.getByRole('button', { name: 'Tạo sổ mặc định' }));
    await waitFor(() => expect(createDefaults).toHaveBeenCalledWith('le2'));
    expect(createDefaults).toHaveBeenCalledTimes(1);
  });

  it('sửa sổ mặc định: khoá nhóm, mã và hai công tắc; lưu gửi đúng phiên bản', async () => {
    vi.spyOn(eofficeSettingService, 'listLegalEntitySettings').mockResolvedValue([le('le1', 'SHD Việt Nam')]);
    vi.spyOn(documentService, 'getManagedBooks').mockResolvedValue([book({})]);
    const update = vi.spyOn(documentService, 'updateBook').mockResolvedValue(undefined);
    renderAt('/eoffice/settings?tab=document-books');

    fireEvent.click(await screen.findByRole('button', { name: 'Sửa Sổ văn bản đến' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText(/Mã sổ/)).toBeDisabled();
    expect(within(dialog).getByRole('switch', { name: 'Sổ mặc định của nhóm' })).toBeDisabled();
    expect(within(dialog).getByRole('switch', { name: 'Đang dùng' })).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText(/Tên sổ/), { target: { value: 'Sổ đến 2027' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => expect(update).toHaveBeenCalledWith('b1', expect.objectContaining({
      name: 'Sổ đến 2027', kind: 'Incoming', code: 'VBDEN', isDefault: true, isActive: true, rowVersionBase64: 'rv',
    })));
  });

  it('loại văn bản: thêm mới — mã viết hoa, chữ viết tắt rỗng gửi null; xem trước số ký hiệu', async () => {
    vi.spyOn(documentService, 'getAllTypes').mockResolvedValue([type({})]);
    const create = vi.spyOn(documentService, 'createType').mockResolvedValue('t2');
    renderAt('/eoffice/settings?tab=document-types');

    expect(await screen.findByText('Quyết định')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Thêm loại/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Tên loại/), { target: { value: 'Công văn' } });
    fireEvent.change(within(dialog).getByLabelText(/^Mã/), { target: { value: 'cv' } });
    expect(within(dialog).getByText('Số ký hiệu: 12/SHD')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({
      code: 'CV', name: 'Công văn', abbreviation: null, forIncoming: true, forOutgoing: true, rowVersionBase64: null,
    })));
  });
});
