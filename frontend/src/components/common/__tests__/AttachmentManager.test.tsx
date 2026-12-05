import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AttachmentManager } from '../AttachmentManager';
import type { AttachmentDto } from '@/types/attachment';

const mockDeleteMutateAsync = vi.fn().mockResolvedValue(undefined);

vi.mock('@/hooks/useAttachments', () => ({
  useEntityAttachments: vi.fn().mockReturnValue({
    data: [],
    isLoading: false,
    refetch: vi.fn(),
  }),
  useDeleteAttachment: vi.fn().mockReturnValue({
    mutateAsync: (...args: unknown[]) => mockDeleteMutateAsync(...args),
    isPending: false,
  }),
}));

vi.mock('@/lib/notify', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

describe('AttachmentManager component deletion behavior', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
  });

  const sampleAttachments: AttachmentDto[] = [
    {
      id: 101,
      fileName: 'document_v1.pdf',
      originalFileName: 'document_v1.pdf',
      fileSize: 1024,
      contentType: 'application/pdf',
    },
    {
      id: 102,
      fileName: 'core_payroll_flowchart.html',
      originalFileName: 'core_payroll_flowchart.html',
      fileSize: 2048,
      contentType: 'text/html',
    },
  ];

  it('immediately removes deleted attachment from list upon confirmation and notifies parent', async () => {
    const onAttachmentsChangeMock = vi.fn();

    render(
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <AttachmentManager
            entityType="KnowledgeArticle"
            entityId={12}
            attachments={sampleAttachments}
            canDelete={true}
            canEdit={true}
            onAttachmentsChange={onAttachmentsChangeMock}
          />
        </TooltipProvider>
      </QueryClientProvider>
    );

    // Initial check: both attachments should be in document
    expect(screen.getByText('document_v1.pdf')).toBeInTheDocument();
    expect(screen.getByText('core_payroll_flowchart.html')).toBeInTheDocument();

    // Click delete on the second attachment (HTML file)
    const deleteButtons = screen.getAllByTitle('Xóa tệp đính kèm');
    expect(deleteButtons.length).toBe(2);
    fireEvent.click(deleteButtons[1]);

    // Confirmation dialog should be opened
    const confirmButton = screen.getByRole('button', { name: 'Xác nhận xóa' });
    expect(confirmButton).toBeInTheDocument();

    // Confirm deletion
    fireEvent.click(confirmButton);

    // Verify deletion:
    // 1. Backend delete mutation was triggered
    await waitFor(() => {
      expect(mockDeleteMutateAsync).toHaveBeenCalledWith(102);
    });

    // 2. Parent callback is called immediately with remaining attachments
    expect(onAttachmentsChangeMock).toHaveBeenCalledWith([
      expect.objectContaining({ id: 101, fileName: 'document_v1.pdf' }),
    ]);

    // 3. The deleted attachment is IMMEDIATELY removed from the UI without needing to save
    expect(screen.queryByText('core_payroll_flowchart.html')).not.toBeInTheDocument();
    expect(screen.getByText('document_v1.pdf')).toBeInTheDocument();
  });

  it('prevents deleted attachments from reappearing if parent passes stagnant attachments prop', async () => {
    const onAttachmentsChangeMock = vi.fn();

    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <AttachmentManager
            entityType="KnowledgeArticle"
            entityId={12}
            attachments={sampleAttachments}
            canDelete={true}
            canEdit={true}
            onAttachmentsChange={onAttachmentsChangeMock}
          />
        </TooltipProvider>
      </QueryClientProvider>
    );

    // Delete attachment 101
    const deleteButtons = screen.getAllByTitle('Xóa tệp đính kèm');
    fireEvent.click(deleteButtons[0]);
    const confirmButton = screen.getByRole('button', { name: 'Xác nhận xóa' });
    fireEvent.click(confirmButton);

    await waitFor(() => {
      expect(mockDeleteMutateAsync).toHaveBeenCalledWith(101);
    });

    // Verify it is gone
    expect(screen.queryByText('document_v1.pdf')).not.toBeInTheDocument();

    // Re-render parent with the OLD stagnant sampleAttachments array
    rerender(
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <AttachmentManager
            entityType="KnowledgeArticle"
            entityId={12}
            attachments={sampleAttachments}
            canDelete={true}
            canEdit={true}
            onAttachmentsChange={onAttachmentsChangeMock}
          />
        </TooltipProvider>
      </QueryClientProvider>
    );

    // Because deletedIds tracks session deletions, it should NOT resurrect document_v1.pdf
    expect(screen.queryByText('document_v1.pdf')).not.toBeInTheDocument();
    expect(screen.getByText('core_payroll_flowchart.html')).toBeInTheDocument();
  });
});

describe('AttachmentManager video support', () => {
  const renderManager = (allowVideo?: boolean) =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <TooltipProvider>
          <AttachmentManager entityType="News" mode="edit" allowVideo={allowVideo} />
        </TooltipProvider>
      </QueryClientProvider>
    );

  it('does not accept videos by default', () => {
    const { container } = renderManager();
    const accept = container.querySelector('input[type="file"]')?.getAttribute('accept') ?? '';
    expect(accept).toContain('.png');
    expect(accept).not.toContain('.mp4');
  });

  it('accepts short videos when allowVideo is set (news posts)', () => {
    const { container } = renderManager(true);
    const accept = container.querySelector('input[type="file"]')?.getAttribute('accept') ?? '';
    expect(accept).toContain('.mp4');
    expect(accept).toContain('.webm');
    expect(accept).toContain('.mov');
  });
});

