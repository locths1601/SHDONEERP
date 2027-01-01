import { apiClient } from '@/lib/apiClient';
import type { DocumentBook, DocumentType, SaveDocumentBookRequest, SaveDocumentTypeRequest } from './types';

export const DOCUMENTS_BASE = '/eoffice/documents';

export const documentService = {
  // EO-02 — thiết lập
  getTypes: () => apiClient.get<DocumentType[]>(`${DOCUMENTS_BASE}/types`),
  getAllTypes: () => apiClient.get<DocumentType[]>(`${DOCUMENTS_BASE}/settings/types`),
  createType: (payload: SaveDocumentTypeRequest) => apiClient.post<string>(`${DOCUMENTS_BASE}/settings/types`, payload),
  updateType: (id: string, payload: SaveDocumentTypeRequest) => apiClient.put<void>(`${DOCUMENTS_BASE}/settings/types/${id}`, payload),

  getBooks: (legalEntityId?: string | null) =>
    apiClient.get<DocumentBook[]>(`${DOCUMENTS_BASE}/books`, legalEntityId ? { legalEntityId } : undefined),
  getManagedBooks: () => apiClient.get<DocumentBook[]>(`${DOCUMENTS_BASE}/settings/books`),
  createBook: (payload: SaveDocumentBookRequest) => apiClient.post<string>(`${DOCUMENTS_BASE}/settings/books`, payload),
  updateBook: (id: string, payload: SaveDocumentBookRequest) => apiClient.put<void>(`${DOCUMENTS_BASE}/settings/books/${id}`, payload),
  createDefaultBooks: (legalEntityId: string) =>
    apiClient.post<number>(`${DOCUMENTS_BASE}/settings/books/defaults?legalEntityId=${encodeURIComponent(legalEntityId)}`, {}),
};
