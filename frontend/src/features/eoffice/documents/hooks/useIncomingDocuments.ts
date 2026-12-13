import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { incomingDocumentService } from '../incomingDocumentService';
import type { IncomingDocumentQuery, SaveIncomingDocumentRequest } from '../types';

export const INCOMING_KEYS = {
  all: ['eoffice-incoming'] as const,
  list: (q: IncomingDocumentQuery) => ['eoffice-incoming', 'list', q] as const,
  detail: (id: string) => ['eoffice-incoming', 'detail', id] as const,
  duplicates: (q: object) => ['eoffice-incoming', 'duplicates', q] as const,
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
