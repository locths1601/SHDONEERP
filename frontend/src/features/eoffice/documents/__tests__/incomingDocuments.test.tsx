import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { apiClient } from '@/lib/apiClient';
import { useAuthStore } from '@/stores/authStore';
import { documentService } from '../documentService';
import { incomingDocumentService } from '../incomingDocumentService';
import { IncomingDocumentsPage } from '../pages/IncomingDocumentsPage';
import type { DocumentBook, DocumentType, IncomingDocument, IncomingDocumentListItem } from '../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const book: DocumentBook = {
  id: 'b1', legalEntityId: 'le1', legalEntityName: 'SHD Việt Nam', kind: 'Incoming', code: 'VBDEN', name: 'Sổ văn bản đến',
  isDefault: true, sortOrder: 10, isActive: true, updatedAtUtc: null, rowVersionBase64: 'rv',
};
const type: DocumentType = {
  id: 't1', code: 'QD', name: 'Quyết định', abbreviation: 'QĐ', forIncoming: true, forOutgoing: true, sortOrder: 20, isActive: true, rowVersionBase64: 'rv',
};

const row = (over: Partial<IncomingDocumentListItem> = {}): IncomingDocumentListItem => ({
  id: 'd1', legalEntityId: 'le1', legalEntityName: 'SHD Việt Nam', bookId: 'b1', bookName: 'Sổ văn bản đến', year: 2026, incomingNumber: 7,
  receivedDate: '2026-12-13T00:00:00', documentTypeId: 't1', documentTypeName: 'Quyết định', symbol: '125/QĐ-UBND',
  summary: 'V/v triển khai kế hoạch', issuingAuthority: 'UBND TP Hà Nội', signedDate: '2026-12-10T00:00:00', dueDate: '2026-12-12T00:00:00',
  urgency: 'Normal', confidentiality: 'Normal', status: 'AwaitingAssignment', isOverdue: true, canViewContent: true, attachmentCount: 1,
  ...over,
});

const detail = (over: Partial<IncomingDocument> = {}): IncomingDocument => {
  const { attachmentCount: _ignored, ...base } = row();
  return {
    ...base,
    dueDate: '2026-12-20T00:00:00',
    isOverdue: false,
    signerName: 'Nguyễn Văn A',
    canEdit: true,
    createdByUserId: 'u1',
    createdByName: 'Văn thư',
    createdAtUtc: '2026-12-13T02:00:00Z',
    updatedAtUtc: null,
    rowVersionBase64: 'rv-doc',
    attachments: [{
      id: 'a1', legalEntityId: 'le1', ownerType: 'IncomingDocument', ownerId: 'd1', fileName: 'QD-125.pdf', extension: '.pdf', kind: 'Document',
      sizeBytes: 1000, sortOrder: 0,
    } as unknown as IncomingDocument['attachments'][number]],
    logs: [{ id: 'l1', action: 'Registered', actorUserId: 'u1', actorName: 'Văn thư', note: null, changesJson: null, createdAtUtc: '2026-12-13T02:00:00Z' }],
    ...over,
  };
};

const renderAt = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[url]}>
          <IncomingDocumentsPage />
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  );

describe('Văn bản đến (EO-03)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: true, permissions: [], roles: [] } as any });
    vi.spyOn(documentService, 'getBooks').mockResolvedValue([book]);
    vi.spyOn(documentService, 'getTypes').mockResolvedValue([type]);
    vi.spyOn(apiClient, 'post').mockResolvedValue([] as never); // mã xem tệp
  });

  it('danh sách: số đến/năm, quá hạn hiện thay trạng thái, văn bản mật có khoá', async () => {
    vi.spyOn(incomingDocumentService, 'getPaged').mockResolvedValue({
      items: [row(), row({ id: 'd2', incomingNumber: 8, confidentiality: 'Secret', canViewContent: false, isOverdue: false, dueDate: null })],
      page: 1, pageSize: 25, totalItems: 2, totalPages: 1,
    } as any);
    renderAt('/eoffice/incoming');

    expect(await screen.findByText('7/2026')).toBeInTheDocument();
    expect(screen.getByText('8/2026')).toBeInTheDocument();
    expect(screen.getByText('Quá hạn')).toBeInTheDocument();
    expect(screen.getByTitle(/bạn không xem được tệp/)).toBeInTheDocument();
  });

  it('chi tiết văn bản mật mà không có quyền xem mật: không hiện tệp, báo rõ lý do', async () => {
    vi.spyOn(incomingDocumentService, 'getPaged').mockResolvedValue({ items: [], page: 1, pageSize: 25, totalItems: 0, totalPages: 0 } as any);
    vi.spyOn(incomingDocumentService, 'getById').mockResolvedValue(detail({ confidentiality: 'Secret', canViewContent: false, attachments: [], canEdit: false }));
    renderAt('/eoffice/incoming?doc=d1');

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/bạn không có quyền xem nội dung tệp/)).toBeInTheDocument();
    expect(within(dialog).queryByText('QD-125.pdf')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Sửa thông tin sổ/ })).not.toBeInTheDocument();
  });

  it('sửa sổ: văn bản trùng chặn nút Lưu đến khi xác nhận; gửi đúng phiên bản, giữ tệp cũ, kèm xác nhận trùng', async () => {
    vi.spyOn(incomingDocumentService, 'getPaged').mockResolvedValue({ items: [row()], page: 1, pageSize: 25, totalItems: 1, totalPages: 1 } as any);
    vi.spyOn(incomingDocumentService, 'getById').mockResolvedValue(detail());
    const findDuplicates = vi.spyOn(incomingDocumentService, 'findDuplicates').mockResolvedValue([{
      id: 'd0', bookId: 'b1', bookName: 'Sổ văn bản đến', year: 2026, incomingNumber: 3, receivedDate: '2026-12-01T00:00:00',
      symbol: '125/QĐ-UBND', issuingAuthority: 'UBND TP Hà Nội', summary: 'Bản trước', status: 'InProgress',
    }]);
    const update = vi.spyOn(incomingDocumentService, 'update').mockResolvedValue({ id: 'd1', year: 2026, incomingNumber: 7 });
    renderAt('/eoffice/incoming?doc=d1');

    fireEvent.click(await screen.findByRole('button', { name: /Sửa thông tin sổ/ }));
    const form = await screen.findByRole('dialog', { name: /Sửa sổ: số đến 7\/2026/ });
    await waitFor(() => expect(findDuplicates).toHaveBeenCalledWith(expect.objectContaining({ legalEntityId: 'le1', excludeId: 'd1' })));
    expect(await within(form).findByText(/Đã có 1 văn bản cùng số ký hiệu/)).toBeInTheDocument();
    const save = within(form).getByRole('button', { name: 'Lưu' });
    expect(save).toBeDisabled();

    fireEvent.click(within(form).getByLabelText(/vẫn vào sổ/));
    expect(save).not.toBeDisabled();
    fireEvent.click(save);

    await waitFor(() => expect(update).toHaveBeenCalledWith('d1', expect.objectContaining({
      bookId: 'b1', receivedDate: '2026-12-13', signedDate: '2026-12-10', dueDate: '2026-12-20', symbol: '125/QĐ-UBND',
      attachmentIds: ['a1'], confirmDuplicate: true, rowVersionBase64: 'rv-doc',
    })));
  });
});
