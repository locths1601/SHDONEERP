import { API_BASE_URL, apiClient } from '@/lib/apiClient';
import type {
  CommBrandDto,
  CommConversationDto,
  CommConversationQuery,
  CommMessageDetailDto,
  CommMessageListItemDto,
  CommMessageQuery,
  CommQuotaDto,
  CommSendOptionsDto,
  CommSendPreviewDto,
  CommSendRequest,
  CommSendResultDto,
  UnsubscribeInfoDto,
  CommMergeFieldDto,
  CommPagedResult,
  CommSenderIdentityDto,
  CommTemplateDetailDto,
  CommTemplateListItemDto,
  CommTemplatePreviewDto,
  CommTemplatePreviewRequest,
  CommTemplateQuery,
  CommUnmatchedBrandCodeDto,
  SaveCommTemplateDraftRequest,
  SaveCommTemplateRequest,
} from './types';

const BASE = '/comm';

/** FEAT-18 (B4) — thương hiệu, danh tính gửi, mẫu tin + phiên bản + duyệt, xem trước. */
export const commService = {
  // thương hiệu
  getBrands: () => apiClient.get<CommBrandDto[]>(`${BASE}/brands`),
  getUnmatchedBrandCodes: () => apiClient.get<CommUnmatchedBrandCodeDto[]>(`${BASE}/brands/unmatched-codes`),
  /** Trả id thương hiệu. */
  createBrand: (payload: CommBrandDto) => apiClient.post<string>(`${BASE}/brands`, payload),
  updateBrand: (id: string, payload: CommBrandDto) => apiClient.put<string>(`${BASE}/brands/${id}`, payload),

  // danh tính gửi
  getSenderIdentities: (brandCode?: string | null) =>
    apiClient.get<CommSenderIdentityDto[]>(`${BASE}/sender-identities`, brandCode ? { brandCode } : undefined),
  createSenderIdentity: (payload: CommSenderIdentityDto) => apiClient.post<string>(`${BASE}/sender-identities`, payload),
  updateSenderIdentity: (id: string, payload: CommSenderIdentityDto) => apiClient.put<string>(`${BASE}/sender-identities/${id}`, payload),

  // mẫu tin
  getMergeFields: () => apiClient.get<CommMergeFieldDto[]>(`${BASE}/merge-fields`),
  getTemplates: (q: CommTemplateQuery) => {
    const params: Record<string, string | number | boolean> = { pageNumber: q.pageNumber, pageSize: q.pageSize };
    if (q.searchTerm) params.searchTerm = q.searchTerm;
    if (q.channel) params.channel = q.channel;
    if (q.brandCode) params.brandCode = q.brandCode;
    if (q.messageClass) params.messageClass = q.messageClass;
    if (q.status) params.status = q.status;
    if (q.pendingApprovalOnly) params.pendingApprovalOnly = true;
    return apiClient.get<CommPagedResult<CommTemplateListItemDto>>(`${BASE}/templates`, params);
  },
  getTemplate: (id: string) => apiClient.get<CommTemplateDetailDto>(`${BASE}/templates/${id}`),
  createTemplate: (payload: SaveCommTemplateRequest) => apiClient.post<CommTemplateDetailDto>(`${BASE}/templates`, payload),
  updateTemplate: (id: string, payload: SaveCommTemplateRequest) => apiClient.put<unknown>(`${BASE}/templates/${id}`, payload),
  /** Trả id phiên bản được sửa / tạo. */
  saveDraft: (id: string, payload: SaveCommTemplateDraftRequest) => apiClient.put<string>(`${BASE}/templates/${id}/draft`, payload),
  submit: (id: string) => apiClient.post<unknown>(`${BASE}/templates/${id}/submit`),
  approve: (id: string, versionId: string) => apiClient.post<unknown>(`${BASE}/templates/${id}/versions/${versionId}/approve`),
  reject: (id: string, versionId: string, reason: string) => apiClient.post<unknown>(`${BASE}/templates/${id}/versions/${versionId}/reject`, { reason }),
  archive: (id: string) => apiClient.post<unknown>(`${BASE}/templates/${id}/archive`),
  restore: (id: string) => apiClient.post<unknown>(`${BASE}/templates/${id}/restore`),
  preview: (payload: CommTemplatePreviewRequest) => apiClient.post<CommTemplatePreviewDto>(`${BASE}/templates/preview`, payload),
};

const clean = (o: object): Record<string, string | number> => {
  const out: Record<string, string | number> = {};
  Object.entries(o).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') out[k] = v as string | number;
  });
  return out;
};

/** FEAT-17 (B5) — Communication Hub: gửi 1-1, nhật ký gửi, hộp thư khách, hạn mức. */
export const commHubService = {
  getSendOptions: (p: { leadId?: string | null; opportunityId?: string | null; channel?: string | null }) =>
    apiClient.get<CommSendOptionsDto>(`${BASE}/send-options`, clean(p)),
  /** Xem trước + kiểm tra từng bước (không lưu). */
  preview: (payload: CommSendRequest) => apiClient.post<CommSendPreviewDto>(`${BASE}/messages/preview`, payload),
  /** Tin bị chặn vẫn được ghi (status Blocked) — không phải lỗi HTTP. */
  send: (payload: CommSendRequest) => apiClient.post<CommSendResultDto>(`${BASE}/messages`, payload),
  getLeadMessages: (leadId: string, pageNumber = 1, pageSize = 20) =>
    apiClient.get<CommPagedResult<CommMessageListItemDto>>(`${BASE}/leads/${leadId}/messages`, { pageNumber, pageSize }),
  getMessages: (q: CommMessageQuery) => apiClient.get<CommPagedResult<CommMessageListItemDto>>(`${BASE}/messages`, clean(q)),
  getMessage: (id: string) => apiClient.get<CommMessageDetailDto>(`${BASE}/messages/${id}`),

  // hộp thư khách (Zalo OA)
  getConversations: (q: CommConversationQuery) => apiClient.get<CommPagedResult<CommConversationDto>>(`${BASE}/conversations`, clean(q)),
  getConversationMessages: (id: string) => apiClient.get<CommMessageListItemDto[]>(`${BASE}/conversations/${id}/messages`),
  markConversationRead: (id: string) => apiClient.post<unknown>(`${BASE}/conversations/${id}/read`),
  assignConversation: (id: string, leadId: string) => apiClient.post<unknown>(`${BASE}/conversations/${id}/assign`, { leadId }),

  // hạn mức
  getQuotas: () => apiClient.get<CommQuotaDto[]>(`${BASE}/quotas`),
  saveQuota: (payload: Pick<CommQuotaDto, 'businessUnitId' | 'channel' | 'dailyLimit' | 'warnPercent'>) => apiClient.put<string>(`${BASE}/quotas`, payload),
};

/**
 * SCR-PUB-01 — endpoint công khai: gọi KHÔNG kèm token (apiClient tự gắn Bearer và chuyển trang /login khi 401 —
 * trang công khai không được phụ thuộc phiên đăng nhập của trình duyệt).
 */
const publicRequest = async <T>(path: string, init?: RequestInit): Promise<T> => {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      credentials: 'omit',
    });
  } catch {
    const e = new Error('Không kết nối được máy chủ. Vui lòng thử lại sau.') as Error & { code?: string };
    e.code = 'NETWORK_ERROR';
    throw e;
  }
  const json = (await res.json().catch(() => null)) as { success?: boolean; data?: T; error?: { code?: string; message?: string }; traceId?: string } | null;
  if (!res.ok || !json?.success) {
    const e = new Error(json?.error?.message || 'Không xử lý được yêu cầu.') as Error & { status?: number; code?: string; traceId?: string };
    e.status = res.status;
    e.code = json?.error?.code;
    e.traceId = json?.traceId;
    throw e;
  }
  return json.data as T;
};

export const publicUnsubscribeService = {
  get: (token: string) => publicRequest<UnsubscribeInfoDto>(`/public/unsubscribe/${encodeURIComponent(token)}`),
  confirm: (token: string, purposeCodes: string[]) =>
    publicRequest<UnsubscribeInfoDto>(`/public/unsubscribe/${encodeURIComponent(token)}`, { method: 'POST', body: JSON.stringify({ purposeCodes }) }),
};
