import { apiClient } from '@/lib/apiClient';
import { downloadApiFile } from '@/features/hrm-offboarding/api';
import type { PagedResult } from '../newsfeed/types';
import type {
  IncomingAssigneeCandidate,
  OutgoingDocument,
  OutgoingDocumentListItem,
  OutgoingDocumentQuery,
  OutgoingOrgUnitOption,
  OutgoingPeopleRole,
  SaveOutgoingDocumentRequest,
  DocumentStatusCount,
} from './types';

/** Gốc API văn bản đi; cũng là `basePath` cho tệp dự thảo (EO-M1). */
export const OUTGOING_BASE = '/eoffice/outgoing-documents';
/** `basePath` cho bản đã ký văn thư tải lên khi phát hành (EO-06). */
export const OUTGOING_SIGNED_BASE = `${OUTGOING_BASE}/signed`;

const clean = (params: object) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));

export const outgoingDocumentService = {
  // EO-07: ô đếm theo trạng thái (cùng bộ lọc danh sách, trừ trạng thái); xuất sổ ra Excel (cần quyền .export).
  getStatusCounts: (q: Omit<OutgoingDocumentQuery, 'status' | 'pageNumber' | 'pageSize'>) =>
    apiClient.get<DocumentStatusCount[]>(`${OUTGOING_BASE}/status-counts`, clean(q)),
  exportRegister: (q: { bookId: string; fromDate: string; toDate: string }) =>
    downloadApiFile(
      `${OUTGOING_BASE}/register/export?${new URLSearchParams(q).toString()}`,
      `So_van_ban_di_${q.fromDate.replace(/-/g, '')}_${q.toDate.replace(/-/g, '')}.xlsx`,
    ),
  getPaged: (q: OutgoingDocumentQuery) => apiClient.get<PagedResult<OutgoingDocumentListItem>>(OUTGOING_BASE, clean(q)),
  getById: (id: string) => apiClient.get<OutgoingDocument>(`${OUTGOING_BASE}/${id}`),
  searchPeople: (legalEntityId: string, role: OutgoingPeopleRole, search: string) =>
    apiClient.get<IncomingAssigneeCandidate[]>(`${OUTGOING_BASE}/people`, clean({ legalEntityId, role, search })),
  getOrgUnitOptions: (legalEntityId: string) =>
    apiClient.get<OutgoingOrgUnitOption[]>(`${OUTGOING_BASE}/org-units`, { legalEntityId }),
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
  /** Cấp số trước, chưa cần bản ký (PO 15/12/2026). */
  assignNumber: (id: string, payload: { issuedDate: string; signedAttachmentIds: string[]; rowVersionBase64: string | null }) =>
    apiClient.post<{ id: string; year: number; outgoingNumber: number; symbol: string }>(`${OUTGOING_BASE}/${id}/assign-number`, payload),
  /** Phát hành văn bản đã cấp số khi có bản ký. */
  publish: (id: string, payload: { signedAttachmentIds: string[]; rowVersionBase64: string | null }) =>
    apiClient.post<{ id: string; year: number; outgoingNumber: number; symbol: string }>(`${OUTGOING_BASE}/${id}/publish`, payload),
  clerkReturn: (id: string, payload: { reason: string; rowVersionBase64: string | null }) =>
    apiClient.post<void>(`${OUTGOING_BASE}/${id}/clerk-return`, payload),
};
