import { apiClient } from '@/lib/apiClient';
import type {
  ConsentPurposeDto,
  CrmConsentEvidenceDto,
  CrmHouseholdDto,
  CrmLeadConsentsDto,
  CrmParticipantSaveResultDto,
  CrmRealizePartiesRequest,
  CrmRealizePreviewDto,
  CrmRealizeResultDto,
  RecordCrmConsentRequest,
  SaveCrmParticipantRequest,
} from './householdTypes';

const LEADS = '/crm/leads';
const OPPORTUNITIES = '/crm/opportunities';

/** Sprint A5 — gia đình học sinh, đồng ý liên lạc trên lead, tạo hồ sơ khách hàng khi chốt. */
export const crmHouseholdService = {
  getHousehold: (leadId: string) => apiClient.get<CrmHouseholdDto>(`${LEADS}/${leadId}/participants`),
  addParticipant: (leadId: string, payload: SaveCrmParticipantRequest) =>
    apiClient.post<CrmParticipantSaveResultDto>(`${LEADS}/${leadId}/participants`, payload),
  updateParticipant: (leadId: string, participantId: string, payload: SaveCrmParticipantRequest) =>
    apiClient.put<CrmParticipantSaveResultDto>(`${LEADS}/${leadId}/participants/${participantId}`, payload),
  removeParticipant: (leadId: string, participantId: string, rowVersion?: string | null) =>
    apiClient.delete<CrmHouseholdDto>(
      `${LEADS}/${leadId}/participants/${participantId}${rowVersion ? `?rowVersion=${encodeURIComponent(rowVersion)}` : ''}`
    ),

  getConsents: (leadId: string) => apiClient.get<CrmLeadConsentsDto>(`${LEADS}/${leadId}/consents`),
  recordConsents: (leadId: string, payload: RecordCrmConsentRequest) => apiClient.post<CrmLeadConsentsDto>(`${LEADS}/${leadId}/consents`, payload),
  uploadConsentEvidence: (leadId: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return apiClient.upload<CrmConsentEvidenceDto>(`${LEADS}/${leadId}/consents/evidence`, form);
  },

  /** Danh mục mục đích xử lý dữ liệu (crm.consent.view). */
  getPurposes: (includeInactive = false) => apiClient.get<ConsentPurposeDto[]>('/privacy/purposes', includeInactive ? { includeInactive: true } : undefined),

  previewRealize: (opportunityId: string) => apiClient.get<CrmRealizePreviewDto>(`${OPPORTUNITIES}/${opportunityId}/realize-parties`),
  realize: (opportunityId: string, payload: CrmRealizePartiesRequest) =>
    apiClient.post<CrmRealizeResultDto>(`${OPPORTUNITIES}/${opportunityId}/realize-parties`, payload),
};
