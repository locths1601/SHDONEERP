import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { apiClient } from '@/lib/apiClient';
import { useAuthStore } from '@/stores/authStore';
import { documentService } from '../documentService';
import { outgoingDocumentService } from '../outgoingDocumentService';
import { OutgoingDocumentsPage } from '../pages/OutgoingDocumentsPage';
import type { DocumentBook, DocumentType, OutgoingDocument, OutgoingDocumentListItem } from '../types';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const book: DocumentBook = {
  id: 'b1', legalEntityId: 'le1', legalEntityName: 'SHD Việt Nam', kind: 'Outgoing', code: 'VBDI', name: 'Sổ văn bản đi',
  isDefault: true, sortOrder: 10, isActive: true, updatedAtUtc: null, rowVersionBase64: 'rv',
};
const type: DocumentType = {
  id: 't1', code: 'CV', name: 'Công văn', abbreviation: null, forIncoming: true, forOutgoing: true, sortOrder: 10, isActive: true, rowVersionBase64: 'rv',
};

const row = (over: Partial<OutgoingDocumentListItem> = {}): OutgoingDocumentListItem => ({
  id: 'd1', legalEntityId: 'le1', legalEntityName: 'SHD Việt Nam', bookId: 'b1', bookName: 'Sổ văn bản đi', bookKind: 'Outgoing',
  documentTypeId: 't1', documentTypeName: 'Công văn', summary: 'V/v kế hoạch tuyển sinh 2027', externalRecipients: 'Sở GD&ĐT',
  urgency: 'Normal', confidentiality: 'Normal', status: 'PendingApproval', round: 1, year: null, outgoingNumber: null, symbol: null, issuedDate: null,
  canViewContent: true, createdByUserId: 'u-draft', createdByName: 'Người soạn', createdAtUtc: '2026-12-13T02:00:00Z', updatedAtUtc: null,
  pendingApproverUserId: 'u-head', pendingApproverName: 'Trưởng phòng', attachmentCount: 0,
  ...over,
});

const detail = (over: Partial<OutgoingDocument> = {}): OutgoingDocument => {
  const { attachmentCount: _a, pendingApproverUserId: _p, pendingApproverName: _n, ...base } = row();
  return {
    ...base,
    content: 'Nội dung công văn',
    signerUserId: 'u-dir',
    signerName: 'Giám đốc',
    noApproverConfirmed: false,
    issuedAtUtc: null,
    isClerk: false,
    canEdit: false,
    canRecall: false,
    canApprove: false,
    rowVersionBase64: 'rv-doc',
    attachments: [],
    signedAttachments: [],
    logs: [{ id: 'l1', action: 'Submitted', actorUserId: 'u-draft', actorName: 'Người soạn', round: 1, note: null, createdAtUtc: '2026-12-13T02:00:00Z' }],
    approvers: [
      { id: 'p1', round: 1, stepOrder: 1, userId: 'u-head', fullName: 'Trưởng phòng', employeeCode: 'NV01', status: 'Pending', actedAtUtc: null, comment: null },
      { id: 'p2', round: 1, stepOrder: 2, userId: 'u-dir', fullName: 'Giám đốc', employeeCode: 'NV02', status: 'Waiting', actedAtUtc: null, comment: null },
    ],
    recipients: [],
    recipientUnits: [],
    versions: [],
    ...over,
  };
};

const renderAt = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[url]}>
          <OutgoingDocumentsPage />
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  );

const empty = { items: [], page: 1, pageSize: 25, totalItems: 0, totalPages: 0 } as any;

describe('Văn bản đi (EO-05)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ isAuthenticated: true, user: { isAdmin: true, permissions: [], roles: [] } as any });
    vi.spyOn(documentService, 'getBooks').mockResolvedValue([book]);
    vi.spyOn(documentService, 'getTypes').mockResolvedValue([type]);
    vi.spyOn(apiClient, 'post').mockResolvedValue([] as never);
    vi.spyOn(outgoingDocumentService, 'getStatusCounts').mockResolvedValue([]);
  });

  it('danh sách: trạng thái và người đang đến lượt duyệt; "Việc chờ tôi" gửi mine', async () => {
    const getPaged = vi.spyOn(outgoingDocumentService, 'getPaged').mockResolvedValue({
      items: [row(), row({ id: 'd2', summary: 'Thông báo nghỉ Tết', status: 'Returned', pendingApproverUserId: null, pendingApproverName: null })],
      page: 1, pageSize: 25, totalItems: 2, totalPages: 1,
    } as any);
    renderAt('/eoffice/outgoing');

    expect(await screen.findByText('V/v kế hoạch tuyển sinh 2027')).toBeInTheDocument();
    expect(screen.getByText('Chờ duyệt')).toBeInTheDocument();
    expect(screen.getByText('Bị trả lại')).toBeInTheDocument();
    expect(screen.getAllByText('Trưởng phòng').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Việc chờ tôi' }));
    await waitFor(() => expect(getPaged).toHaveBeenLastCalledWith(expect.objectContaining({ mine: true })));
  });

  it('chi tiết: chuỗi duyệt theo thứ tự; người đến lượt thấy Duyệt / Trả lại; trả lại bắt buộc lý do', async () => {
    vi.spyOn(outgoingDocumentService, 'getPaged').mockResolvedValue(empty);
    vi.spyOn(outgoingDocumentService, 'getById').mockResolvedValue(detail({ canApprove: true }));
    const returnBack = vi.spyOn(outgoingDocumentService, 'returnBack').mockResolvedValue(undefined);
    renderAt('/eoffice/outgoing?doc=d1');

    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText('Đến lượt')).toBeInTheDocument();
    expect(within(drawer).getByText('Chưa tới lượt')).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: /Gửi duyệt/ })).not.toBeInTheDocument();

    fireEvent.click(within(drawer).getByRole('button', { name: /Trả lại/ }));
    const modal = await screen.findByRole('dialog', { name: 'Trả lại dự thảo' });
    fireEvent.click(within(modal).getByRole('button', { name: 'Trả lại' }));
    expect(await within(modal).findByText('Nhập lý do trả lại.')).toBeInTheDocument();
    expect(returnBack).not.toHaveBeenCalled();

    fireEvent.change(within(modal).getByLabelText(/Lý do trả lại/), { target: { value: 'Sửa đoạn 2' } });
    fireEvent.click(within(modal).getByRole('button', { name: 'Trả lại' }));
    await waitFor(() => expect(returnBack).toHaveBeenCalledWith('d1', { comment: 'Sửa đoạn 2', rowVersionBase64: 'rv-doc' }));
  });

  it('gửi duyệt: gợi ý lại người duyệt lần trước theo thứ tự; bỏ hết thì phải xác nhận không qua duyệt', async () => {
    vi.spyOn(outgoingDocumentService, 'getPaged').mockResolvedValue(empty);
    vi.spyOn(outgoingDocumentService, 'getById').mockResolvedValue(detail({
      status: 'Returned', canEdit: true,
      approvers: [
        { id: 'p1', round: 1, stepOrder: 1, userId: 'u-head', fullName: 'Trưởng phòng', employeeCode: 'NV01', status: 'Approved', actedAtUtc: '2026-12-13T03:00:00Z', comment: null },
        { id: 'p2', round: 1, stepOrder: 2, userId: 'u-dir', fullName: 'Giám đốc', employeeCode: 'NV02', status: 'Returned', actedAtUtc: '2026-12-13T04:00:00Z', comment: 'Sửa' },
      ],
    }));
    const submit = vi.spyOn(outgoingDocumentService, 'submit').mockResolvedValue(undefined);
    renderAt('/eoffice/outgoing?doc=d1');

    const drawer = await screen.findByRole('dialog');
    fireEvent.click(await within(drawer).findByRole('button', { name: /Gửi duyệt/ }));
    const modal = await screen.findByRole('dialog', { name: 'Gửi duyệt' });
    const chain = within(modal).getByRole('list', { name: 'Người duyệt' });
    expect(within(chain).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('Trưởng phòng'), expect.stringContaining('Giám đốc'),
    ]);

    // Đổi thứ tự: Giám đốc lên trước.
    fireEvent.click(within(modal).getByRole('button', { name: 'Đưa Giám đốc lên trước' }));
    fireEvent.click(within(modal).getByRole('button', { name: 'Gửi duyệt' }));
    await waitFor(() => expect(submit).toHaveBeenCalledWith('d1', { approverUserIds: ['u-dir', 'u-head'], confirmNoApprover: false, rowVersionBase64: 'rv-doc' }));
  });

  it('gửi không người duyệt: chặn đến khi tích xác nhận, rồi gửi confirmNoApprover', async () => {
    vi.spyOn(outgoingDocumentService, 'getPaged').mockResolvedValue(empty);
    vi.spyOn(outgoingDocumentService, 'getById').mockResolvedValue(detail({ status: 'Draft', canEdit: true, approvers: [], round: 0 }));
    const submit = vi.spyOn(outgoingDocumentService, 'submit').mockResolvedValue(undefined);
    renderAt('/eoffice/outgoing?doc=d1');

    const drawer = await screen.findByRole('dialog');
    fireEvent.click(await within(drawer).findByRole('button', { name: /Gửi duyệt/ }));
    const modal = await screen.findByRole('dialog', { name: 'Gửi duyệt' });
    fireEvent.click(within(modal).getByRole('button', { name: 'Chuyển văn thư' }));
    expect(await within(modal).findByText('Chọn người duyệt hoặc tích xác nhận.')).toBeInTheDocument();
    expect(submit).not.toHaveBeenCalled();

    fireEvent.click(within(modal).getByLabelText('Tôi xác nhận văn bản này không cần duyệt'));
    fireEvent.click(within(modal).getByRole('button', { name: 'Chuyển văn thư' }));
    await waitFor(() => expect(submit).toHaveBeenCalledWith('d1', { approverUserIds: [], confirmNoApprover: true, rowVersionBase64: 'rv-doc' }));
  });

  it('văn bản mật không có quyền xem: không hiện nội dung', async () => {
    vi.spyOn(outgoingDocumentService, 'getPaged').mockResolvedValue(empty);
    vi.spyOn(outgoingDocumentService, 'getById').mockResolvedValue(detail({ confidentiality: 'Secret', canViewContent: false, content: null }));
    renderAt('/eoffice/outgoing?doc=d1');

    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText(/bạn không có quyền xem nội dung/)).toBeInTheDocument();
    expect(within(drawer).queryByText('Nội dung công văn')).not.toBeInTheDocument();
  });

  it('văn thư: chờ phát hành có Cấp số; phát hành thiếu bản đã ký thì chặn, không gọi máy chủ', async () => {
    vi.spyOn(outgoingDocumentService, 'getPaged').mockResolvedValue(empty);
    vi.spyOn(outgoingDocumentService, 'getById').mockResolvedValue(detail({ status: 'AwaitingIssue', isClerk: true }));
    const issue = vi.spyOn(outgoingDocumentService, 'issue');
    renderAt('/eoffice/outgoing?doc=d1');

    const drawer = await screen.findByRole('dialog');
    fireEvent.click(await within(drawer).findByRole('button', { name: /^Cấp số$/ }));
    const modal = await screen.findByRole('dialog', { name: 'Cấp số' });
    fireEvent.click(within(modal).getByRole('button', { name: 'Cấp số và phát hành' }));
    expect(await within(modal).findByText(/Tải lên bản đã ký/)).toBeInTheDocument();
    expect(issue).not.toHaveBeenCalled();
  });

  it('PO 14/12/2026: văn thư chỉ cấp số trước, không cần bản đã ký', async () => {
    vi.spyOn(outgoingDocumentService, 'getPaged').mockResolvedValue(empty);
    vi.spyOn(outgoingDocumentService, 'getById').mockResolvedValue(detail({ status: 'AwaitingIssue', isClerk: true }));
    const assign = vi.spyOn(outgoingDocumentService, 'assignNumber')
      .mockResolvedValue({ id: 'd1', year: 2026, outgoingNumber: 3, symbol: '03/QĐ-SHD' });
    renderAt('/eoffice/outgoing?doc=d1');

    const drawer = await screen.findByRole('dialog');
    fireEvent.click(await within(drawer).findByRole('button', { name: /^Cấp số$/ }));
    const modal = await screen.findByRole('dialog', { name: 'Cấp số' });
    fireEvent.click(within(modal).getByRole('button', { name: 'Chỉ cấp số' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('d1', expect.objectContaining({ signedAttachmentIds: [], rowVersionBase64: 'rv-doc' })));
  });

  it('đã cấp số: văn thư phát hành cần bản đã ký, số giữ nguyên', async () => {
    vi.spyOn(outgoingDocumentService, 'getPaged').mockResolvedValue(empty);
    vi.spyOn(outgoingDocumentService, 'getById')
      .mockResolvedValue(detail({ status: 'Numbered', isClerk: true, symbol: '03/QĐ-SHD', issuedDate: '2026-12-15' }));
    const publish = vi.spyOn(outgoingDocumentService, 'publish');
    renderAt('/eoffice/outgoing?doc=d1');

    const drawer = await screen.findByRole('dialog');
    expect(within(drawer).queryByRole('button', { name: 'Trả lại người soạn' })).not.toBeInTheDocument();
    fireEvent.click(await within(drawer).findByRole('button', { name: /^Phát hành$/ }));
    const modal = await screen.findByRole('dialog', { name: /Phát hành văn bản 03\/QĐ-SHD/ });
    expect(within(modal).queryByRole('button', { name: 'Chỉ cấp số' })).not.toBeInTheDocument();
    fireEvent.click(within(modal).getByRole('button', { name: 'Phát hành' }));
    expect(await within(modal).findByText(/Tải lên bản đã ký/)).toBeInTheDocument();
    expect(publish).not.toHaveBeenCalled();
  });

  it('văn thư trả lại người soạn: bắt buộc lý do, gửi đúng phiên bản', async () => {
    vi.spyOn(outgoingDocumentService, 'getPaged').mockResolvedValue(empty);
    vi.spyOn(outgoingDocumentService, 'getById').mockResolvedValue(detail({ status: 'AwaitingIssue', isClerk: true }));
    const clerkReturn = vi.spyOn(outgoingDocumentService, 'clerkReturn').mockResolvedValue(undefined);
    renderAt('/eoffice/outgoing?doc=d1');

    const drawer = await screen.findByRole('dialog');
    fireEvent.click(await within(drawer).findByRole('button', { name: 'Trả lại người soạn' }));
    const modal = await screen.findByRole('dialog', { name: 'Trả lại người soạn' });
    fireEvent.click(within(modal).getByRole('button', { name: 'Trả lại' }));
    expect(await within(modal).findByText('Nhập lý do trả lại.')).toBeInTheDocument();
    fireEvent.change(within(modal).getByLabelText(/Lý do trả lại/), { target: { value: 'Thiếu nơi nhận' } });
    fireEvent.click(within(modal).getByRole('button', { name: 'Trả lại' }));
    await waitFor(() => expect(clerkReturn).toHaveBeenCalledWith('d1', { reason: 'Thiếu nơi nhận', rowVersionBase64: 'rv-doc' }));
  });

  it('đã phát hành: hiện số ký hiệu, ngày ban hành và bản đã ký; không còn nút thao tác', async () => {
    vi.spyOn(outgoingDocumentService, 'getPaged').mockResolvedValue(empty);
    vi.spyOn(outgoingDocumentService, 'getById').mockResolvedValue(detail({
      status: 'Issued', isClerk: true, symbol: '05/QĐ-SHD', issuedDate: '2026-12-13T00:00:00', year: 2026, outgoingNumber: 5,
      signedAttachments: [{ id: 's1', fileName: 'QD-05-da-ky.pdf', extension: '.pdf', kind: 'Document', sizeBytes: 100 } as never],
    }));
    renderAt('/eoffice/outgoing?doc=d1');

    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findAllByText('05/QĐ-SHD')).not.toHaveLength(0);
    expect(within(drawer).getByText('13/12/2026')).toBeInTheDocument();
    expect(within(drawer).getByRole('region', { name: 'Bản đã ký' })).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: /Cấp số và phát hành/ })).not.toBeInTheDocument();
  });

  it('phòng ban nhận: người nhận qua phòng ban không lặp ở "Người nhận"; đã phát hành hiện số người mỗi phòng', async () => {
    vi.spyOn(outgoingDocumentService, 'getPaged').mockResolvedValue(empty);
    vi.spyOn(outgoingDocumentService, 'getById').mockResolvedValue(detail({
      status: 'Issued', symbol: '06/QĐ-SHD', issuedDate: '2026-12-14T00:00:00',
      recipients: [
        { userId: 'u1', fullName: 'Người chọn riêng', employeeCode: 'NV1', sourceOrgUnitId: null },
        { userId: 'u2', fullName: 'Người phòng đào tạo', employeeCode: 'NV2', sourceOrgUnitId: 'ou1' },
      ],
      recipientUnits: [{ orgUnitId: 'ou1', name: 'Phòng Đào tạo', memberCount: 12 }],
    }));
    renderAt('/eoffice/outgoing?doc=d1');

    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText('Phòng ban nhận')).toBeInTheDocument();
    expect(within(drawer).getByText(/Phòng Đào tạo/)).toBeInTheDocument();
    expect(within(drawer).getByText(/12 người/)).toBeInTheDocument();
    expect(within(drawer).getByText('Người chọn riêng')).toBeInTheDocument();
    expect(within(drawer).queryByText('Người phòng đào tạo')).not.toBeInTheDocument();
  });
});
