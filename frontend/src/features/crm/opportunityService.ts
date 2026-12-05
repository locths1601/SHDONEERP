import { apiClient } from '@/lib/apiClient';
import type {
  ConvertCrmLeadRequest,
  CrmChecklistTemplateDto,
  CrmChecklistUpdateDto,
  CrmOpportunityDto,
  CrmOpportunityListItemDto,
  CrmPipelineSimulateRequest,
  CrmStageGatePreviewDto,
  CrmStageTransitionPreviewRequest,
  CrmStageTransitionRequest,
  SaveCrmChecklistTemplateRequest,
  UpdateCrmOpportunityRequest,
} from './opportunityTypes';

const BASE = '/crm';

/** CRM A3 — cơ hội, stage gating, checklist, simulator. */
export const crmOpportunityService = {
  convertLead: (leadId: string, payload: ConvertCrmLeadRequest) => apiClient.post<CrmOpportunityDto>(`${BASE}/leads/${leadId}/convert`, payload),
  getByLead: (leadId: string) => apiClient.get<CrmOpportunityListItemDto[]>(`${BASE}/opportunities`, { leadId }),
  get: (id: string) => apiClient.get<CrmOpportunityDto>(`${BASE}/opportunities/${id}`),
  update: (id: string, payload: UpdateCrmOpportunityRequest) => apiClient.put<CrmOpportunityDto>(`${BASE}/opportunities/${id}`, payload),
  previewTransition: (id: string, payload: CrmStageTransitionPreviewRequest) =>
    apiClient.post<CrmStageGatePreviewDto>(`${BASE}/opportunities/${id}/stage-transitions/preview`, payload),
  transition: (id: string, payload: CrmStageTransitionRequest) => apiClient.post<CrmOpportunityDto>(`${BASE}/opportunities/${id}/stage-transitions`, payload),
  updateChecklistItem: (id: string, payload: CrmChecklistUpdateDto) => apiClient.post<CrmOpportunityDto>(`${BASE}/opportunities/${id}/checklist-items`, payload),
  simulate: (pipelineVersionId: string, payload: CrmPipelineSimulateRequest) =>
    apiClient.post<CrmStageGatePreviewDto>(`${BASE}/pipeline-versions/${pipelineVersionId}/simulate`, payload),

  // ------------------------------------------------------------ mẫu checklist (SCR-CRM-12)
  getChecklistTemplates: (status?: string) =>
    apiClient.get<CrmChecklistTemplateDto[]>(`${BASE}/checklist-templates`, status ? { status } : undefined),
  getChecklistTemplate: (id: string) => apiClient.get<CrmChecklistTemplateDto>(`${BASE}/checklist-templates/${id}`),
  createChecklistTemplate: (payload: SaveCrmChecklistTemplateRequest) => apiClient.post<CrmChecklistTemplateDto>(`${BASE}/checklist-templates`, payload),
  updateChecklistTemplate: (id: string, payload: SaveCrmChecklistTemplateRequest) =>
    apiClient.put<CrmChecklistTemplateDto>(`${BASE}/checklist-templates/${id}`, payload),
  publishChecklistTemplate: (id: string, rowVersion?: string | null) =>
    apiClient.post<CrmChecklistTemplateDto>(`${BASE}/checklist-templates/${id}/publish`, { rowVersion: rowVersion ?? null }),
  newChecklistTemplateVersion: (id: string) => apiClient.post<CrmChecklistTemplateDto>(`${BASE}/checklist-templates/${id}/new-version`),
};
