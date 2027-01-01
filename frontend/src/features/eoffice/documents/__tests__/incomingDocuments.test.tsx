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
  leadUserId: null, leadName: null,
  ...over,
});

const detail = (over: Partial<IncomingDocument> = {}): IncomingDocument => {
  const { attachmentCount: _ignored, leadUserId: _l, leadName: _n, ...base } = row();
  return {
    ...base,
    dueDate: '2026-12-20T00:00:00',
    isOverdue: false,
    signerName: 'Nguyễn Văn A',
    canEdit: true,
    canAssign: false,
    canManage: false,
    isLead: false,
    isCoordinator: false,
    completedAtUtc: null,
    completedByUserId: null,
    completedByName: null,
    resultNote: null,
    assignments: [],
    resultAttachments: [],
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
    vi.spyOn(incomingDocumentService, 'getStatusCounts').mockResolvedValue([]);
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

  // ------------------------------------------------------------ EO-04 phân công và xử lý

  const activeAssignment = {
    id: 'as1', parentAssignmentId: null, level: 1, assignerUserId: 'boss', assignerName: 'Giám đốc', leadUserId: 'me', leadName: 'Trưởng phòng',
    leadEmployeeCode: 'NV01', dueDate: '2026-12-20T00:00:00', direction: 'Tham mưu kế hoạch', status: 'Active' as const,
    createdAtUtc: '2026-12-13T03:00:00Z', closedAtUtc: null,
    coordinators: [{ assignmentId: 'as1', userId: 'c1', fullName: 'Chuyên viên B', employeeCode: 'NV02' }],
  };

  it('lãnh đạo: Phân công bắt buộc chọn chủ trì, gửi người chủ trì + phối hợp + hạn + phiên bản', async () => {
    vi.spyOn(incomingDocumentService, 'getPaged').mockResolvedValue({ items: [], page: 1, pageSize: 25, totalItems: 0, totalPages: 0 } as any);
    vi.spyOn(incomingDocumentService, 'getById').mockResolvedValue(detail({ canEdit: false, canAssign: true }));
    vi.spyOn(incomingDocumentService, 'searchAssignees').mockResolvedValue([
      { userId: 'u-lead', fullName: 'Trưởng phòng Hành chính', employeeCode: 'NV10', orgUnitName: 'Hành chính', jobTitle: null },
      { userId: 'u-co', fullName: 'Chuyên viên Kế toán', employeeCode: 'NV11', orgUnitName: 'Kế toán', jobTitle: null },
    ]);
    const assign = vi.spyOn(incomingDocumentService, 'assign').mockResolvedValue(undefined);
    renderAt('/eoffice/incoming?doc=d1');

    fireEvent.click(await screen.findByRole('button', { name: 'Phân công' }));
    const dialog = await screen.findByRole('dialog', { name: 'Phân công xử lý' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Phân công' }));
    expect(await within(dialog).findByText('Chọn người chủ trì.')).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();

    fireEvent.focus(within(dialog).getByLabelText('Tìm người chủ trì'));
    fireEvent.click(await within(dialog).findByRole('button', { name: /Trưởng phòng Hành chính/ }));
    fireEvent.focus(within(dialog).getByLabelText('Tìm người phối hợp'));
    // người đã chọn làm chủ trì không còn trong gợi ý phối hợp
    const coList = await within(dialog).findByRole('listbox', { name: 'Gợi ý người phối hợp' });
    expect(within(coList).queryByText('Trưởng phòng Hành chính')).not.toBeInTheDocument();
    fireEvent.click(within(coList).getByRole('button', { name: /Chuyên viên Kế toán/ }));
    fireEvent.change(within(dialog).getByLabelText('Ý kiến chỉ đạo'), { target: { value: 'Tham mưu' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Phân công' }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith('d1', {
      leadUserId: 'u-lead', coordinatorUserIds: ['u-co'], dueDate: '2026-12-20', direction: 'Tham mưu', reason: null, rowVersionBase64: 'rv-doc',
    }));
  });

  it('người chủ trì: thấy chuỗi phân công và các nút của mình; Hoàn thành bắt buộc ghi kết quả', async () => {
    vi.spyOn(incomingDocumentService, 'getPaged').mockResolvedValue({ items: [], page: 1, pageSize: 25, totalItems: 0, totalPages: 0 } as any);
    vi.spyOn(incomingDocumentService, 'getById').mockResolvedValue(detail({ status: 'InProgress', canEdit: false, isLead: true, assignments: [activeAssignment] }));
    const complete = vi.spyOn(incomingDocumentService, 'complete').mockResolvedValue(undefined);
    renderAt('/eoffice/incoming?doc=d1');

    const drawer = await screen.findByRole('dialog');
    const section = await within(drawer).findByRole('region', { name: 'Xử lý' });
    expect(within(section).getByText('Tham mưu kế hoạch')).toBeInTheDocument();
    expect(within(section).getByText('Chuyên viên B')).toBeInTheDocument();
    for (const name of ['Cập nhật tiến độ', 'Giao tiếp', 'Chuyển lại', 'Hoàn thành']) {
      expect(within(drawer).getByRole('button', { name })).toBeInTheDocument();
    }
    expect(within(drawer).queryByRole('button', { name: 'Đổi phân công' })).not.toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Ghi ý kiến' })).not.toBeInTheDocument();

    fireEvent.click(within(drawer).getByRole('button', { name: 'Hoàn thành' }));
    const dialog = await screen.findByRole('dialog', { name: 'Hoàn thành xử lý' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hoàn thành' }));
    expect(await within(dialog).findByText('Ghi kết quả xử lý.')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/Kết quả xử lý/), { target: { value: 'Đã trình kế hoạch' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hoàn thành' }));
    await waitFor(() => expect(complete).toHaveBeenCalledWith('d1', { resultNote: 'Đã trình kế hoạch', resultAttachmentIds: [], rowVersionBase64: 'rv-doc' }));
  });

  it('người phối hợp chỉ có nút Ghi ý kiến; lý do chuyển lại là bắt buộc', async () => {
    vi.spyOn(incomingDocumentService, 'getPaged').mockResolvedValue({ items: [], page: 1, pageSize: 25, totalItems: 0, totalPages: 0 } as any);
    vi.spyOn(incomingDocumentService, 'getById').mockResolvedValue(detail({ status: 'InProgress', canEdit: false, isCoordinator: true, assignments: [activeAssignment] }));
    const progress = vi.spyOn(incomingDocumentService, 'addProgress').mockResolvedValue(undefined);
    renderAt('/eoffice/incoming?doc=d1');

    const drawer = await screen.findByRole('dialog');
    fireEvent.click(await within(drawer).findByRole('button', { name: 'Ghi ý kiến' }));
    expect(within(drawer).queryByRole('button', { name: 'Hoàn thành' })).not.toBeInTheDocument();
    const dialog = await screen.findByRole('dialog', { name: 'Ghi ý kiến phối hợp' });
    fireEvent.change(within(dialog).getByLabelText(/^Ý kiến/), { target: { value: 'Đồng ý phương án' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ghi ý kiến' }));
    await waitFor(() => expect(progress).toHaveBeenCalledWith('d1', { note: 'Đồng ý phương án', resultAttachmentIds: null, rowVersionBase64: 'rv-doc' }));
  });

  it('bộ lọc "Cần tôi xử lý" gửi mine=true và có thông báo trống riêng', async () => {
    const paged = vi.spyOn(incomingDocumentService, 'getPaged').mockResolvedValue({ items: [], page: 1, pageSize: 25, totalItems: 0, totalPages: 0 } as any);
    renderAt('/eoffice/incoming?mine=1');
    expect(await screen.findByText('Không có văn bản nào đang chờ bạn xử lý.')).toBeInTheDocument();
    expect(paged).toHaveBeenCalledWith(expect.objectContaining({ mine: true }));
    expect(screen.getByRole('button', { name: 'Cần tôi xử lý' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('EO-07: ô đếm hiện trong ô trạng thái; bộ lọc nâng cao đọc từ URL, gửi cho danh sách lẫn ô đếm, nút Bộ lọc nêu đủ', async () => {
    const paged = vi.spyOn(incomingDocumentService, 'getPaged').mockResolvedValue({ items: [], page: 1, pageSize: 25, totalItems: 0, totalPages: 0 } as any);
    const counts = vi.spyOn(incomingDocumentService, 'getStatusCounts').mockResolvedValue([
      { status: 'AwaitingAssignment', count: 3 }, { status: 'InProgress', count: 2 }, { status: 'Overdue', count: 1 },
    ]);
    renderAt('/eoffice/incoming?urgency=Flash&from=2026-12-01&type=t1');

    expect(await screen.findByText('Mọi trạng thái (5)')).toBeInTheDocument();
    await waitFor(() => expect(paged).toHaveBeenCalledWith(expect.objectContaining({ urgency: 'Flash', fromDate: '2026-12-01', documentTypeId: 't1' })));
    expect(counts).toHaveBeenCalledWith(expect.not.objectContaining({ status: expect.anything() }));
    expect(counts).toHaveBeenCalledWith(expect.objectContaining({ urgency: 'Flash', fromDate: '2026-12-01' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Bộ lọc' }))
      .toHaveAttribute('title', 'Đang lọc: Quyết định; Hỏa tốc; Ngày đến: Từ 01/12/2026'));
  });

  it('VT-L01: lọc theo người xử lý và cơ quan từ URL, gửi cho danh sách lẫn ô đếm, nút nêu tên người, xoá được', async () => {
    const paged = vi.spyOn(incomingDocumentService, 'getPaged').mockResolvedValue({ items: [], page: 1, pageSize: 25, totalItems: 0, totalPages: 0 } as any);
    const counts = vi.spyOn(incomingDocumentService, 'getStatusCounts').mockResolvedValue([]);
    vi.spyOn(incomingDocumentService, 'getHandlers').mockResolvedValue([
      { userId: 'u9', fullName: 'Trần Thị Chủ Trì', employeeCode: 'NV009', orgUnitName: 'Phòng Hành chính', jobTitle: null },
    ]);
    renderAt('/eoffice/incoming?handler=u9&authority=N%E1%BB%99i%20v%E1%BB%A5');

    const expected = expect.objectContaining({ handlerUserId: 'u9', issuingAuthority: 'Nội vụ' });
    await waitFor(() => expect(paged).toHaveBeenCalledWith(expected));
    expect(counts).toHaveBeenCalledWith(expected);
    const button = screen.getByRole('button', { name: 'Bộ lọc' });
    await waitFor(() => expect(button).toHaveAttribute('title', 'Đang lọc: Xử lý: Trần Thị Chủ Trì; Cơ quan: Nội vụ'));
    expect(await screen.findByText('Không có văn bản nào khớp bộ lọc.')).toBeInTheDocument();
    fireEvent.click(button);
    fireEvent.click(await screen.findByRole('button', { name: 'Xoá bộ lọc' }));
    await waitFor(() => expect(paged).toHaveBeenLastCalledWith(expect.not.objectContaining({ handlerUserId: 'u9' })));
  });

  it('VT-L01: gõ cơ quan trong Bộ lọc rồi Enter mới lọc', async () => {
    const paged = vi.spyOn(incomingDocumentService, 'getPaged').mockResolvedValue({ items: [], page: 1, pageSize: 25, totalItems: 0, totalPages: 0 } as any);
    vi.spyOn(incomingDocumentService, 'getStatusCounts').mockResolvedValue([]);
    vi.spyOn(incomingDocumentService, 'getHandlers').mockResolvedValue([]);
    renderAt('/eoffice/incoming');
    fireEvent.click(await screen.findByRole('button', { name: 'Bộ lọc' }));
    const input = await screen.findByLabelText('Cơ quan ban hành');
    fireEvent.change(input, { target: { value: '  Sở Y tế ' } });
    expect(paged).not.toHaveBeenCalledWith(expect.objectContaining({ issuingAuthority: expect.anything() }));
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(paged).toHaveBeenCalledWith(expect.objectContaining({ issuingAuthority: 'Sở Y tế' })));
  });

  it('EO-07: xuất sổ mặc định từ đầu năm tới hôm nay, sổ duy nhất chọn sẵn', async () => {
    vi.spyOn(incomingDocumentService, 'getPaged').mockResolvedValue({ items: [], page: 1, pageSize: 25, totalItems: 0, totalPages: 0 } as any);
    const exportRegister = vi.spyOn(incomingDocumentService, 'exportRegister').mockResolvedValue(undefined as never);
    renderAt('/eoffice/incoming');

    fireEvent.click(await screen.findByRole('button', { name: 'Xuất sổ văn bản đến' }));
    const modal = await screen.findByRole('dialog', { name: 'Xuất sổ văn bản đến' });
    fireEvent.click(within(modal).getByRole('button', { name: 'Tải Excel' }));
    const now = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
    await waitFor(() => expect(exportRegister).toHaveBeenCalledWith({ bookId: 'b1', fromDate: `${now.slice(0, 4)}-01-01`, toDate: expect.any(String) }));
  });
});
