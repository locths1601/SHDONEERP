import { apiClient } from '@/lib/apiClient';
import type { PagedResult } from '../newsfeed/types';
import type {
  IncomingAssigneeCandidate,
  OutgoingDocument,
  OutgoingDocumentListItem,
  OutgoingDocumentQuery,
  OutgoingPeopleRole,
  SaveOutgoingDocumentRequest,
} from './types';

/** Gốc API văn bản đi; cũng là `basePath` cho tệp dự thảo (EO-M1). */
export const OUTGOING_BASE = '/eoffice/outgoing-documents';
/** `basePath` cho bản đã ký văn thư tải lên khi phát hành (EO-06). */
export const OUTGOING_SIGNED_BASE = `${OUTGOING_BASE}/signed`;

const clean = (params: object) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));

export const outgoingDocumentService = {
  getPaged: (q: OutgoingDocumentQuery) => apiClient.get<PagedResult<OutgoingDocumentListItem>>(OUTGOING_BASE, clean(q)),
  getById: (id: string) => apiClient.get<OutgoingDocument>(`${OUTGOING_BASE}/${id}`),
  searchPeople: (legalEntityId: string, role: OutgoingPeopleRole, search: string) =>
    apiClient.get<IncomingAssigneeCandidate[]>(`${OUTGOING_BASE}/people`, clean({ legalEntityId, role, search })),
  create: (payload: SaveOutgoingDocumentRequest) => apiClient.post<{ id: string }>(OUTGOING_BASE, payload),
  update: (id: string, payload: SaveOutgoingDocumentRequest) => apiClient.put<{ id: string }>(`${OUTGOING_BASE}/${id}`, payload),
  submit: (id: string, payload: { approverUserIds: string[]; confirmNoApprover: boolean; rowVersionBase64: string | null }) =>
    apiClient.post<void>(`${OUTGOING_BASE}/${id}/submit`, payload),
  approve: (id: string, payload: { comment: string | null; rowVersionBase64: string | null }) =>
    apiClient.post<void>(`${OUTGOING_BASE}/${id}/approve`, payload),
  returnBack: (id: string, payload: { comment: string; rowVersionBase64: string | null }) =>
    apiClient.post<void>(`${OUTGOING_BASE}/${id}/return`, payload),
  recall: (id: string, payload: { comment: string | null; rowVersionBase64: string | null }) =>
    apiClient.post<void>(`${OUTGOING_BASE}/${id}/recall`, payload),

  // EO-06 — văn thư
  issue: (id: string, payload: { issuedDate: string; signedAttachmentIds: string[]; rowVersionBase64: string | null }) =>
    apiClient.post<{ id: string; year: number; outgoingNumber: number; symbol: string }>(`${OUTGOING_BASE}/${id}/issue`, payload),
  clerkReturn: (id: string, payload: { reason: string; rowVersionBase64: string | null }) =>
    apiClient.post<void>(`${OUTGOING_BASE}/${id}/clerk-return`, payload),
};
