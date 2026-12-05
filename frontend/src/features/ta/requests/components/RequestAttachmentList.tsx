import React from 'react';
import { Download, Paperclip } from 'lucide-react';
import { Button, QueryErrorState, Skeleton } from '@/components/common';
import { useDownloadRequestAttachment, useRequestAttachments } from '../hooks/useTaRequests';
import type { TaAttachmentRequestType, TaRequestScope } from '../types';

interface Props {
  scope: TaRequestScope;
  requestType: TaAttachmentRequestType;
  requestId: string;
  /** Số tệp ghi trên đơn — 0 thì không gọi API. */
  count: number;
}

/** "12 KB", "1,4 MB". */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB`;
}

/**
 * Tệp đính kèm của một đơn TA (nghỉ / công tác): tên tệp, dung lượng và nút tải về. Backend chỉ trả danh sách cho người
 * xem được đơn (chủ đơn, người duyệt được giao, người có quyền) và chỉ cho tải tệp thuộc đúng đơn đó.
 */
export const RequestAttachmentList: React.FC<Props> = ({ scope, requestType, requestId, count }) => {
  const { data: files = [], isLoading, isError, error, refetch } = useRequestAttachments(scope, requestType, requestId, count > 0);
  const download = useDownloadRequestAttachment(scope, requestType, requestId);

  if (count === 0) return <span className="text-slate-500 dark:text-slate-400">Không có</span>;
  if (isLoading) return <Skeleton className="h-8 w-full max-w-sm" />;
  if (isError) return <QueryErrorState error={error} onRetry={() => refetch()} title="Không tải được danh sách tệp đính kèm" />;
  if (files.length === 0) return <span className="text-slate-500 dark:text-slate-400">Tệp đính kèm không còn trong kho lưu trữ.</span>;

  return (
    <ul className="space-y-1" aria-label="Tệp đính kèm">
      {files.map((file) => (
        <li key={file.documentId} className="flex min-w-0 items-center gap-2">
          <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          <span className="min-w-0 truncate text-sm text-slate-800 dark:text-slate-100" title={file.fileName}>
            {file.fileName}
          </span>
          <span className="shrink-0 text-xs tabular-nums text-slate-500 dark:text-slate-400">{formatFileSize(file.fileSizeBytes)}</span>
          <Button
            type="button"
            size="xs"
            variant="outline"
            className="shrink-0"
            isLoading={download.isPending && download.variables?.documentId === file.documentId}
            disabled={download.isPending}
            onClick={() => download.mutate(file)}
            title={`Tải tệp ${file.fileName}`}
            aria-label={`Tải tệp ${file.fileName}`}
          >
            <Download className="h-3.5 w-3.5 sm:mr-1" />
            <span className="hidden sm:inline">Tải về</span>
          </Button>
        </li>
      ))}
    </ul>
  );
};
