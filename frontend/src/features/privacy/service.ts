import { API_BASE_URL, apiClient } from '@/lib/apiClient';
import { useAuthStore } from '@/stores/authStore';
import { fileNameFromDisposition } from './helpers';
import type {
  ConsentEventDto,
  ConsentPurposeDto,
  ConsentReconciliationQuery,
  ConsentReconciliationRowDto,
  ContactPointConsentsDto,
  ContactPointType,
  PrivacyNoticeDto,
  PrivacySettingDto,
  SaveConsentPurposeRequest,
  SavePrivacyNoticeRequest,
} from './types';

const BASE = '/privacy';

/**
 * Tải tệp nhị phân từ API (apiClient chỉ đọc phong bì JSON). Lỗi phong bì `{ error: { code, message } }`
 * được đọc ra để màn gọi báo toast; giữ `status` / `code` / `traceId` như lỗi của apiClient.
 */
async function downloadApiFile(path: string, fallbackName: string): Promise<void> {
  const token = useAuthStore.getState().accessToken ?? localStorage.getItem('shd_access_token');
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  } catch {
    const err = new Error('Không thể kết nối đến máy chủ. Vui lòng thử lại.');
    (err as Error & { code?: string }).code = 'NETWORK_ERROR';
    throw err;
  }
  if (!res.ok) {
    let message = res.status === 403 ? 'Bạn không có quyền xuất bằng chứng (cần privacy.consent.export).' : res.status === 404 ? 'Không tìm thấy dữ liệu.' : 'Không tải được tệp.';
    let code: string | undefined;
    let traceId: string | undefined;
    try {
      const json = await res.json();
      message = json?.error?.message || message;
      code = json?.error?.code;
      traceId = json?.traceId;
    } catch {
      /* thân lỗi không phải JSON */
    }
    const err = new Error(message) as Error & { status?: number; code?: string; traceId?: string };
    err.status = res.status;
    err.code = code;
    err.traceId = traceId;
    throw err;
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileNameFromDisposition(res.headers.get('content-disposition')) || fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** SCR-CRM-11 — quản trị đồng ý & quyền riêng tư. */
export const privacyService = {
  getPurposes: (includeInactive = true) => apiClient.get<ConsentPurposeDto[]>(`${BASE}/purposes`, { includeInactive }),
  createPurpose: (payload: SaveConsentPurposeRequest) => apiClient.post<ConsentPurposeDto>(`${BASE}/purposes`, payload),
  updatePurpose: (id: string, payload: SaveConsentPurposeRequest) => apiClient.put<ConsentPurposeDto>(`${BASE}/purposes/${id}`, payload),

  getNotices: (params?: { legalEntityId?: string | null; status?: string | null }) => apiClient.get<PrivacyNoticeDto[]>(`${BASE}/notices`, params ?? {}),
  createNotice: (payload: SavePrivacyNoticeRequest) => apiClient.post<PrivacyNoticeDto>(`${BASE}/notices`, payload),
  updateNotice: (id: string, payload: SavePrivacyNoticeRequest) => apiClient.put<PrivacyNoticeDto>(`${BASE}/notices/${id}`, payload),
  publishNotice: (id: string, rowVersion: string | null | undefined) => apiClient.post<PrivacyNoticeDto>(`${BASE}/notices/${id}/publish`, { rowVersion: rowVersion ?? null }),

  lookupByContactPoint: (type: ContactPointType, value: string) => apiClient.get<ContactPointConsentsDto>(`${BASE}/consents`, { type, value }),
  getBySubject: (subjectType: string, subjectId: string) =>
    apiClient.get<ConsentEventDto[]>(`${BASE}/consents/subjects/${encodeURIComponent(subjectType)}/${subjectId}`),
  exportEvidence: (subjectType: string, subjectId: string) =>
    downloadApiFile(
      `${BASE}/consents/subjects/${encodeURIComponent(subjectType)}/${subjectId}/evidence-export`,
      `consent-evidence-${subjectType}-${subjectId}.json`
    ),

  getReconciliation: (query: ConsentReconciliationQuery) => apiClient.get<ConsentReconciliationRowDto[]>(`${BASE}/reports/reconciliation`, query),

  getSettings: () => apiClient.get<PrivacySettingDto[]>(`${BASE}/settings`),
  saveSetting: (payload: PrivacySettingDto) => apiClient.put<PrivacySettingDto>(`${BASE}/settings`, payload),
};
