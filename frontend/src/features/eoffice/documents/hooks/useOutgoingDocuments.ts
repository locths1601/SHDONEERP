import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { outgoingDocumentService } from '../outgoingDocumentService';
import type { OutgoingDocumentQuery, SaveOutgoingDocumentRequest } from '../types';

export const OUTGOING_KEYS = {
  all: ['eoffice-outgoing'] as const,
  list: (q: OutgoingDocumentQuery) => ['eoffice-outgoing', 'list', q] as const,
  detail: (id: string) => ['eoffice-outgoing', 'detail', id] as const,
  people: (legalEntityId: string, role: string) => ['eoffice-outgoing', 'people', legalEntityId, role] as const,
  orgUnits: (legalEntityId: string) => ['eoffice-outgoing', 'org-units', legalEntityId] as const,
};

/** Phòng ban chọn được làm nơi nhận ở pháp nhân của dự thảo. */
export const useOutgoingOrgUnitOptions = (legalEntityId: string | null) =>
  useQuery({
    queryKey: OUTGOING_KEYS.orgUnits(legalEntityId ?? ''),
    queryFn: () => outgoingDocumentService.getOrgUnitOptions(legalEntityId!),
    enabled: !!legalEntityId,
    staleTime: 5 * 60_000,
  });

const noRetryOn4xx = (count: number, err: unknown) => {
  const s = (err as { status?: number })?.status;
  return !(s !== undefined && s >= 400 && s < 500) && count < 1;
};

export const useOutgoingDocuments = (q: OutgoingDocumentQuery) =>
  useQuery({
    queryKey: OUTGOING_KEYS.list(q),
    queryFn: () => outgoingDocumentService.getPaged(q),
    placeholderData: keepPreviousData,
    retry: noRetryOn4xx,
  });

/** Ô đếm theo trạng thái (EO-07): cùng bộ lọc danh sách, trừ trạng thái và trang. */
export const useOutgoingStatusCounts = (q: Omit<OutgoingDocumentQuery, 'status' | 'pageNumber' | 'pageSize'>) =>
  useQuery({
    queryKey: [...OUTGOING_KEYS.all, 'status-counts', q] as const,
    queryFn: () => outgoingDocumentService.getStatusCounts(q),
    placeholderData: keepPreviousData,
    retry: noRetryOn4xx,
  });

export const useOutgoingDocument = (id: string | null) =>
  useQuery({
    queryKey: OUTGOING_KEYS.detail(id ?? ''),
    queryFn: () => outgoingDocumentService.getById(id!),
    enabled: !!id,
    retry: noRetryOn4xx,
  });

export const useSaveOutgoingDocument = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string | null; payload: SaveOutgoingDocumentRequest }) =>
      id ? outgoingDocumentService.update(id, payload) : outgoingDocumentService.create(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: OUTGOING_KEYS.all });
      toast.success('Đã lưu dự thảo.');
    },
  });
};

export type OutgoingAction =
  | { kind: 'submit'; payload: { approverUserIds: string[]; confirmNoApprover: boolean; rowVersionBase64: string | null } }
  | { kind: 'approve'; payload: { comment: string | null; rowVersionBase64: string | null } }
  | { kind: 'return'; payload: { comment: string; rowVersionBase64: string | null } }
  | { kind: 'recall'; payload: { comment: string | null; rowVersionBase64: string | null } }
  | { kind: 'issue'; payload: { issuedDate: string; signedAttachmentIds: string[]; rowVersionBase64: string | null } }
  | { kind: 'assignNumber'; payload: { issuedDate: string; signedAttachmentIds: string[]; rowVersionBase64: string | null } }
  | { kind: 'publish'; payload: { signedAttachmentIds: string[]; rowVersionBase64: string | null } }
  | { kind: 'clerkReturn'; payload: { reason: string; rowVersionBase64: string | null } };

const TOAST: Record<OutgoingAction['kind'], string> = {
  submit: 'Đã gửi dự thảo.',
  approve: 'Đã duyệt.',
  return: 'Đã trả lại dự thảo cho người soạn.',
  recall: 'Đã thu hồi dự thảo.',
  issue: 'Đã phát hành.',
  assignNumber: 'Đã cấp số.',
  publish: 'Đã phát hành.',
  clerkReturn: 'Đã trả lại người soạn.',
};

/** Gửi duyệt, duyệt, trả lại, thu hồi (EO-05); xong thì tải lại danh sách và chi tiết. */
export const useOutgoingAction = (documentId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (action: OutgoingAction): Promise<unknown> => {
      const s = outgoingDocumentService;
      switch (action.kind) {
        case 'submit': return s.submit(documentId, action.payload);
        case 'approve': return s.approve(documentId, action.payload);
        case 'return': return s.returnBack(documentId, action.payload);
        case 'recall': return s.recall(documentId, action.payload);
        case 'issue': return s.issue(documentId, action.payload);
        case 'assignNumber': return s.assignNumber(documentId, action.payload);
        case 'publish': return s.publish(documentId, action.payload);
        case 'clerkReturn': return s.clerkReturn(documentId, action.payload);
      }
    },
    onSuccess: (result, action) => {
      void qc.invalidateQueries({ queryKey: OUTGOING_KEYS.all });
      const symbol = (result as { symbol?: string } | undefined)?.symbol;
      toast.success(
        action.kind === 'assignNumber' && symbol ? `Đã cấp số ${symbol}. Tải bản đã ký lên để phát hành.`
          : (action.kind === 'issue' || action.kind === 'publish') && symbol ? `Đã phát hành: số ${symbol}.`
          : action.kind === 'submit' && action.payload.approverUserIds.length === 0 ? 'Đã chuyển văn thư cấp số.' : TOAST[action.kind],
      );
    },
  });
};
