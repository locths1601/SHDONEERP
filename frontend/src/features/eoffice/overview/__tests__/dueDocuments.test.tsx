import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { incomingDocumentService } from '../../documents/incomingDocumentService';
import type { IncomingDocumentListItem } from '../../documents/types';
import { DueDocuments } from '../components/DueDocuments';

const row = (over: Partial<IncomingDocumentListItem>): IncomingDocumentListItem => ({
  id: 'd1', legalEntityId: 'le1', legalEntityName: 'SHD', bookId: 'b1', bookName: 'Sổ đến', year: 2026, incomingNumber: 7,
  receivedDate: '2026-12-13T00:00:00', documentTypeId: 't1', documentTypeName: 'Quyết định', symbol: '125/QĐ-UBND', summary: 'Triển khai kế hoạch',
  issuingAuthority: 'UBND', signedDate: '2026-12-10T00:00:00', dueDate: '2026-12-18T00:00:00', urgency: 'Normal', confidentiality: 'Normal',
  status: 'InProgress', isOverdue: false, canViewContent: true, attachmentCount: 0, leadUserId: 'u1', leadName: 'A', ...over,
});

const Where = () => {
  const l = useLocation();
  return <output>{l.pathname + l.search}</output>;
};

const show = (items: IncomingDocumentListItem[]) => {
  const paged = vi.spyOn(incomingDocumentService, 'getPaged').mockResolvedValue({ items, page: 1, pageSize: 5, totalItems: items.length, totalPages: 1 } as any);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><DueDocuments today="2026-12-18" /><Where /></MemoryRouter>
    </QueryClientProvider>,
  );
  return paged;
};

afterEach(() => vi.restoreAllMocks());

describe('Văn bản đến hạn ở Tổng quan (TQ-02)', () => {
  it('lấy văn bản tôi đang xử lý, hạn gần nhất trước; nêu rõ quá hạn / hôm nay / ngày hạn; bỏ văn bản không có hạn', async () => {
    const paged = show([
      row({ id: 'a', symbol: 'A/1', dueDate: '2026-12-16T00:00:00', isOverdue: true }),
      row({ id: 'b', symbol: 'B/2' }),
      row({ id: 'c', symbol: 'C/3', dueDate: '2026-12-21T00:00:00' }),
      row({ id: 'd', symbol: 'D/4', dueDate: null }),
    ]);
    expect(await screen.findByText('A/1')).toBeInTheDocument();
    expect(paged).toHaveBeenCalledWith(expect.objectContaining({ mine: true, sortBy: 'Due', sortOrder: 'ASC' }));
    expect(screen.getByText('Quá hạn 16/12')).toBeInTheDocument();
    expect(screen.getByText('Hôm nay')).toBeInTheDocument();
    expect(screen.getByText('21/12')).toBeInTheDocument();
    expect(screen.queryByText('D/4')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('B/2'));
    expect(screen.getByRole('status')).toHaveTextContent('/eoffice/incoming?mine=1&doc=b');
  });

  it('không có văn bản có hạn thì báo trống', async () => {
    show([]);
    expect(await screen.findByText('Bạn không có văn bản nào sắp đến hạn.')).toBeInTheDocument();
  });
});
