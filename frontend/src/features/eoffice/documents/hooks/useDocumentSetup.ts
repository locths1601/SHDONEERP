import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { documentService } from '../documentService';
import type { SaveDocumentBookRequest, SaveDocumentTypeRequest } from '../types';

export const DOCUMENT_KEYS = {
  all: ['eoffice-documents'] as const,
  types: (includeInactive: boolean) => ['eoffice-documents', 'types', includeInactive] as const,
  books: (legalEntityId: string) => ['eoffice-documents', 'books', legalEntityId] as const,
  managedBooks: ['eoffice-documents', 'managed-books'] as const,
};

const noRetryOn4xx = (count: number, err: unknown) => {
  const s = (err as { status?: number })?.status;
  return !(s !== undefined && s >= 400 && s < 500) && count < 1;
};

export const useDocumentTypes = (includeInactive = false) =>
  useQuery({
    queryKey: DOCUMENT_KEYS.types(includeInactive),
    queryFn: () => (includeInactive ? documentService.getAllTypes() : documentService.getTypes()),
    staleTime: 5 * 60_000,
    retry: noRetryOn4xx,
  });

export const useDocumentBooks = (legalEntityId?: string | null, enabled = true) =>
  useQuery({
    queryKey: DOCUMENT_KEYS.books(legalEntityId ?? ''),
    queryFn: () => documentService.getBooks(legalEntityId),
    staleTime: 5 * 60_000,
    enabled,
    retry: noRetryOn4xx,
  });

export const useManagedDocumentBooks = () =>
  useQuery({ queryKey: DOCUMENT_KEYS.managedBooks, queryFn: () => documentService.getManagedBooks(), retry: noRetryOn4xx });

const useInvalidateDocuments = () => {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: DOCUMENT_KEYS.all });
};

export const useSaveDocumentType = () => {
  const invalidate = useInvalidateDocuments();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string | null; payload: SaveDocumentTypeRequest }) =>
      id ? documentService.updateType(id, payload).then(() => undefined) : documentService.createType(payload).then(() => undefined),
    onSuccess: (_r, { id }) => {
      void invalidate();
      toast.success(id ? 'Đã lưu loại văn bản.' : 'Đã thêm loại văn bản.');
    },
  });
};

export const useSaveDocumentBook = () => {
  const invalidate = useInvalidateDocuments();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string | null; payload: SaveDocumentBookRequest }) =>
      id ? documentService.updateBook(id, payload).then(() => undefined) : documentService.createBook(payload).then(() => undefined),
    onSuccess: (_r, { id }) => {
      void invalidate();
      toast.success(id ? 'Đã lưu sổ văn bản.' : 'Đã thêm sổ văn bản.');
    },
  });
};

export const useCreateDefaultBooks = () => {
  const invalidate = useInvalidateDocuments();
  return useMutation({
    mutationFn: (legalEntityId: string) => documentService.createDefaultBooks(legalEntityId),
    onSuccess: (created) => {
      void invalidate();
      toast.success(created > 0 ? `Đã tạo ${created} sổ mặc định.` : 'Pháp nhân đã đủ sổ mặc định.');
    },
    onError: (e) => toast.error((e as { message?: string })?.message ?? 'Không tạo được sổ mặc định.'),
  });
};
