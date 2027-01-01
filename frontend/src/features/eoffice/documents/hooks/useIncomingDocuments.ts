import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { incomingDocumentService } from '../incomingDocumentService';
import type { IncomingDocumentQuery, SaveIncomingDocumentRequest } from '../types';

export const INCOMING_KEYS = {
  all: ['eoffice-incoming'] as const,
  list: (q: IncomingDocumentQuery) => ['eoffice-incoming', 'list', q] as const,
  detail: (id: string) => ['eoffice-incoming', 'detail', id] as const,
  duplicates: (q: object) => ['eoffice-incoming', 'duplicates', q] as const,
  assignees: (id: string, search: string) => ['eoffice-incoming', 'assignees', id, search] as const,
};

const noRetryOn4xx = (count: number, err: unknown) => {
  const s = (err as { status?: number })?.status;
  return !(s !== undefined && s >= 400 && s < 500) && count < 1;
};

export const useIncomingDocuments = (q: IncomingDocumentQuery) =>
  useQuery({
    queryKey: INCOMING_KEYS.list(q),
    queryFn: () => incomingDocumentService.getPaged(q),
    placeholderData: keepPreviousData,
    retry: noRetryOn4xx,
  });

/** Ô đếm theo trạng thái (EO-07): cùng bộ lọc danh sách, trừ trạng thái và trang. */
export const useIncomingStatusCounts = (q: Omit<IncomingDocumentQuery, 'status' | 'pageNumber' | 'pageSize'>) =>
  useQuery({
    queryKey: [...INCOMING_KEYS.all, 'status-counts', q] as const,
    queryFn: () => incomingDocumentService.getStatusCounts(q),
    placeholderData: keepPreviousData,
    retry: noRetryOn4xx,
  });

/** Người xử lý cho ô lọc "Người xử lý" (VT-L01). */
export const useIncomingHandlers = (enabled: boolean) =>
  useQuery({
    queryKey: [...INCOMING_KEYS.all, 'handlers'] as const,
    queryFn: () => incomingDocumentService.getHandlers(),
    enabled,
    retry: noRetryOn4xx,
  });

export const useIncomingDocument = (id: string | null) =>
  useQuery({
    queryKey: INCOMING_KEYS.detail(id ?? ''),
    queryFn: () => incomingDocumentService.getById(id!),
    enabled: !!id,
    retry: noRetryOn4xx,
  });

/** Văn bản đã vào sổ trùng số ký hiệu + cơ quan ban hành trong năm (VT-I02). Chỉ gọi khi đủ thông tin. */
export const useIncomingDuplicates = (
  q: { legalEntityId: string; receivedDate: string; symbol: string; issuingAuthority: string; excludeId?: string } | null,
) =>
  useQuery({
    queryKey: INCOMING_KEYS.duplicates(q ?? {}),
    queryFn: () => incomingDocumentService.findDuplicates(q!),
    enabled: !!q,
    staleTime: 30_000,
    retry: noRetryOn4xx,
  });

export const useSaveIncomingDocument = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string | null; payload: SaveIncomingDocumentRequest }) =>
      id ? incomingDocumentService.update(id, payload) : incomingDocumentService.register(payload),
    onSuccess: (saved, { id }) => {
      void qc.invalidateQueries({ queryKey: INCOMING_KEYS.all });
      toast.success(id ? 'Đã lưu thông tin sổ.' : `Đã vào sổ: số đến ${saved.incomingNumber}/${saved.year}.`);
    },
  });
};

/** Người nhận việc cho một văn bản (có quyền xem văn bản đến tại pháp nhân). */
export const useIncomingAssignees = (documentId: string | null, search: string, enabled: boolean) =>
  useQuery({
    queryKey: INCOMING_KEYS.assignees(documentId ?? '', search),
    queryFn: () => incomingDocumentService.searchAssignees(documentId!, search),
    enabled: enabled && !!documentId,
    staleTime: 30_000,
    retry: noRetryOn4xx,
  });

export type IncomingWorkflowAction =
  | { kind: 'assign' | 'reassign' | 'delegate'; payload: import('../types').IncomingAssignRequest }
  | { kind: 'due'; payload: { dueDate: string; reason: string; rowVersionBase64: string | null } }
  | { kind: 'return'; payload: { reason: string; rowVersionBase64: string | null } }
  | { kind: 'progress'; payload: { note: string; resultAttachmentIds: string[] | null; rowVersionBase64: string | null } }
  | { kind: 'complete'; payload: { resultNote: string; resultAttachmentIds: string[]; rowVersionBase64: string | null } };

const WORKFLOW_TOAST: Record<IncomingWorkflowAction['kind'], string> = {
  assign: 'Đã phân công.',
  reassign: 'Đã đổi phân công.',
  delegate: 'Đã giao tiếp.',
  due: 'Đã đổi hạn xử lý.',
  return: 'Đã chuyển lại.',
  progress: 'Đã ghi.',
  complete: 'Đã hoàn thành xử lý văn bản.',
};

/** Một mutation cho mọi thao tác xử lý (EO-04); xong thì tải lại danh sách và chi tiết. */
export const useIncomingWorkflow = (documentId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (action: IncomingWorkflowAction) => {
      const s = incomingDocumentService;
      switch (action.kind) {
        case 'assign': return s.assign(documentId, action.payload);
        case 'reassign': return s.reassign(documentId, action.payload);
        case 'delegate': return s.delegate(documentId, action.payload);
        case 'due': return s.changeDue(documentId, action.payload);
        case 'return': return s.returnBack(documentId, action.payload);
        case 'progress': return s.addProgress(documentId, action.payload);
        case 'complete': return s.complete(documentId, action.payload);
      }
    },
    onSuccess: (_, action) => {
      void qc.invalidateQueries({ queryKey: INCOMING_KEYS.all });
      toast.success(WORKFLOW_TOAST[action.kind]);
    },
  });
};
