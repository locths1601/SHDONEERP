import { apiClient } from '@/lib/apiClient';
import type {
  CrmDuplicateCheckRequest,
  CrmDuplicateCheckResultDto,
  CrmLeadDuplicateHintDto,
  CrmLeadMergePreviewDto,
  CrmLeadMergePreviewRequest,
  CrmLeadMergeRequest,
  CrmLeadMergeResultDto,
} from './duplicateTypes';

const BASE = '/crm/leads';

/** FEAT-34 — kiểm tra trùng, gợi ý trùng trên record, xem trước & hợp nhất lead. */
export const crmDuplicateService = {
  checkLead: (payload: CrmDuplicateCheckRequest) => apiClient.post<CrmDuplicateCheckResultDto>(`${BASE}/duplicates/check`, payload),
  getLeadDuplicates: (leadId: string) => apiClient.get<CrmLeadDuplicateHintDto[]>(`${BASE}/${leadId}/duplicates`),
  previewMerge: (payload: CrmLeadMergePreviewRequest) => apiClient.post<CrmLeadMergePreviewDto>(`${BASE}/merge/preview`, payload),
  merge: (payload: CrmLeadMergeRequest) => apiClient.post<CrmLeadMergeResultDto>(`${BASE}/merge`, payload),
};
