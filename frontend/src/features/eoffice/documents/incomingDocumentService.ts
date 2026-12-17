import { apiClient } from '@/lib/apiClient';
import { downloadApiFile } from '@/features/hrm-offboarding/api';
import type { PagedResult } from '../newsfeed/types';
import type {
  IncomingAssigneeCandidate,
  IncomingAssignRequest,
  IncomingDocument,
  IncomingDocumentDuplicate,
  IncomingDocumentListItem,
  IncomingDocumentQuery,
  IncomingDocumentSaved,
  SaveIncomingDocumentRequest,
  DocumentStatusCount,
} from './types';

/** Gốc API văn bản đến; cũng là `basePath` cho tệp đính kèm (EO-M1). */
export const INCOMING_BASE = '/eoffice/incoming-documents';
/** `basePath` cho tệp kết quả xử lý (EO-04). */
export const INCOMING_RESULT_BASE = `${INCOMING_BASE}/results`;

const clean = (params: object) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));

export const incomingDocumentService = {
  // EO-07: ô đếm theo trạng thái (cùng bộ lọc danh sách, trừ trạng thái); xuất sổ ra Excel (cần quyền .export).
  getStatusCounts: (q: Omit<IncomingDocumentQuery, 'status' | 'pageNumber' | 'pageSize'>) =>
    apiClient.get<DocumentStatusCount[]>(`${INCOMING_BASE}/status-counts`, clean(q)),
  exportRegister: (q: { bookId: string; fromDate: string; toDate: string }) =>
    downloadApiFile(
      `${INCOMING_BASE}/register/export?${new URLSearchParams(q).toString()}`,
      `So_van_ban_den_${q.fromDate.replace(/-/g, '')}_${q.toDate.replace(/-/g, '')}.xlsx`,
    ),
  getPaged: (q: IncomingDocumentQuery) => apiClient.get<PagedResult<IncomingDocumentListItem>>(INCOMING_BASE, clean(q)),
  /** Người xử lý của các văn bản tôi được thấy (ô lọc VT-L01). */
  getHandlers: () => apiClient.get<IncomingAssigneeCandidate[]>(`${INCOMING_BASE}/handlers`),
  getById: (id: string) => apiClient.get<IncomingDocument>(`${INCOMING_BASE}/${id}`),
  findDuplicates: (q: { legalEntityId: string; receivedDate: string; symbol: string; issuingAuthority: string; excludeId?: string }) =>
    apiClient.get<IncomingDocumentDuplicate[]>(`${INCOMING_BASE}/duplicates`, clean(q)),
  register: (payload: SaveIncomingDocumentRequest) => apiClient.post<IncomingDocumentSaved>(INCOMING_BASE, payload),
  update: (id: string, payload: SaveIncomingDocumentRequest) => apiClient.put<IncomingDocumentSaved>(`${INCOMING_BASE}/${id}`, payload),

  // EO-04 — phân công và xử lý
  searchAssignees: (id: string, search: string) =>
    apiClient.get<IncomingAssigneeCandidate[]>(`${INCOMING_BASE}/${id}/assignees`, clean({ search })),
  assign: (id: string, payload: IncomingAssignRequest) => apiClient.post<void>(`${INCOMING_BASE}/${id}/assign`, payload),
  reassign: (id: string, payload: IncomingAssignRequest) => apiClient.post<void>(`${INCOMING_BASE}/${id}/reassign`, payload),
  delegate: (id: string, payload: IncomingAssignRequest) => apiClient.post<void>(`${INCOMING_BASE}/${id}/delegate`, payload),
  changeDue: (id: string, payload: { dueDate: string; reason: string; rowVersionBase64: string | null }) =>
    apiClient.post<void>(`${INCOMING_BASE}/${id}/due`, payload),
  returnBack: (id: string, payload: { reason: string; rowVersionBase64: string | null }) =>
    apiClient.post<void>(`${INCOMING_BASE}/${id}/return`, payload),
  addProgress: (id: string, payload: { note: string; resultAttachmentIds: string[] | null; rowVersionBase64: string | null }) =>
    apiClient.post<void>(`${INCOMING_BASE}/${id}/progress`, payload),
  complete: (id: string, payload: { resultNote: string; resultAttachmentIds: string[]; rowVersionBase64: string | null }) =>
    apiClient.post<void>(`${INCOMING_BASE}/${id}/complete`, payload),
};
