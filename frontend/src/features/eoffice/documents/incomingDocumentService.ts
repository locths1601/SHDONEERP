import { apiClient } from '@/lib/apiClient';
import type { PagedResult } from '../newsfeed/types';
import type {
  IncomingDocument,
  IncomingDocumentDuplicate,
  IncomingDocumentListItem,
  IncomingDocumentQuery,
  IncomingDocumentSaved,
  SaveIncomingDocumentRequest,
} from './types';

/** Gốc API văn bản đến; cũng là `basePath` cho tệp đính kèm (EO-M1). */
export const INCOMING_BASE = '/eoffice/incoming-documents';

const clean = (params: object) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));

export const incomingDocumentService = {
  getPaged: (q: IncomingDocumentQuery) => apiClient.get<PagedResult<IncomingDocumentListItem>>(INCOMING_BASE, clean(q)),
  getById: (id: string) => apiClient.get<IncomingDocument>(`${INCOMING_BASE}/${id}`),
  findDuplicates: (q: { legalEntityId: string; receivedDate: string; symbol: string; issuingAuthority: string; excludeId?: string }) =>
    apiClient.get<IncomingDocumentDuplicate[]>(`${INCOMING_BASE}/duplicates`, clean(q)),
  register: (payload: SaveIncomingDocumentRequest) => apiClient.post<IncomingDocumentSaved>(INCOMING_BASE, payload),
  update: (id: string, payload: SaveIncomingDocumentRequest) => apiClient.put<IncomingDocumentSaved>(`${INCOMING_BASE}/${id}`, payload),
};
