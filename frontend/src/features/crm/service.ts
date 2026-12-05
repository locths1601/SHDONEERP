import { apiClient } from '@/lib/apiClient';
import type {
  AssignCrmLeadRequest,
  ChangeCrmIntakeStatusRequest,
  CreateConsultationLogRequest,
  CreateCrmLeadRequest,
  CrmAssignableUserDto,
  CrmConsultationLogDto,
  CrmIntakeDto,
  CrmLeadActionRequest,
  CrmLeadDetailDto,
  CrmLeadListItemDto,
  CrmLeadQuery,
  CrmLostReasonDto,
  CrmProgramDto,
  PagedResult,
  SaveCrmIntakeRequest,
  SaveCrmProgramRequest,
  UpdateCrmLeadRequest,
  CreateCrmPipelineRequest,
  CrmPipelineDiffDto,
  CrmPipelineDto,
  CrmPipelineTemplateDto,
  CrmPipelineValidationResultDto,
  CrmPipelineVersionActionRequest,
  CrmPipelineVersionDocumentDto,
  SaveCrmPipelineVersionRequest,
  UpdateCrmPipelineRequest,
} from './types';

const BASE = '/crm';

export const crmService = {
  // ------------------------------------------------------------ chương trình & kỳ
  getPrograms: (params?: { status?: string; businessUnitId?: string }) =>
    apiClient.get<CrmProgramDto[]>(`${BASE}/programs`, params),
  getProgram: (id: string) => apiClient.get<CrmProgramDto>(`${BASE}/programs/${id}`),
  createProgram: (payload: SaveCrmProgramRequest) => apiClient.post<CrmProgramDto>(`${BASE}/programs`, payload),
  updateProgram: (id: string, payload: SaveCrmProgramRequest) => apiClient.put<CrmProgramDto>(`${BASE}/programs/${id}`, payload),

  getIntakes: (programId: string, selectableOnly = false) =>
    apiClient.get<CrmIntakeDto[]>(`${BASE}/programs/${programId}/intakes`, { selectableOnly }),
  createIntake: (programId: string, payload: SaveCrmIntakeRequest) =>
    apiClient.post<CrmIntakeDto>(`${BASE}/programs/${programId}/intakes`, payload),
  updateIntake: (id: string, payload: SaveCrmIntakeRequest) => apiClient.put<CrmIntakeDto>(`${BASE}/intakes/${id}`, payload),
  changeIntakeStatus: (id: string, payload: ChangeCrmIntakeStatusRequest) =>
    apiClient.post<CrmIntakeDto>(`${BASE}/intakes/${id}/status`, payload),

  // ------------------------------------------------------------ lead
  getLeads: (query: CrmLeadQuery) => apiClient.get<PagedResult<CrmLeadListItemDto>>(`${BASE}/leads`, query as unknown as Record<string, unknown>),
  getLead: (id: string) => apiClient.get<CrmLeadDetailDto>(`${BASE}/leads/${id}`),
  createLead: (payload: CreateCrmLeadRequest) => apiClient.post<CrmLeadDetailDto>(`${BASE}/leads`, payload),
  updateLead: (id: string, payload: UpdateCrmLeadRequest) => apiClient.put<CrmLeadDetailDto>(`${BASE}/leads/${id}`, payload),
  assignLead: (id: string, payload: AssignCrmLeadRequest) => apiClient.post<CrmLeadDetailDto>(`${BASE}/leads/${id}/assign`, payload),
  executeAction: (id: string, payload: CrmLeadActionRequest) => apiClient.post<CrmLeadDetailDto>(`${BASE}/leads/${id}/actions`, payload),
  addConsultationLog: (id: string, payload: CreateConsultationLogRequest) =>
    apiClient.post<CrmConsultationLogDto>(`${BASE}/leads/${id}/consultation-logs`, payload),
  getAssignableUsers: (businessUnitId: string, branchId?: string | null) =>
    apiClient.get<CrmAssignableUserDto[]>(`${BASE}/leads/assignable-users`, { businessUnitId, branchId: branchId || undefined }),
  getLostReasons: () => apiClient.get<CrmLostReasonDto[]>(`${BASE}/lost-reasons`),

  // ------------------------------------------------------------ pipeline (A2 — FEAT-12)
  getPipelineTemplates: () => apiClient.get<CrmPipelineTemplateDto[]>(`${BASE}/pipeline-templates`),
  getPipelines: (params?: { businessUnitId?: string; status?: string }) => apiClient.get<CrmPipelineDto[]>(`${BASE}/pipelines`, params),
  getPipeline: (id: string) => apiClient.get<CrmPipelineDto>(`${BASE}/pipelines/${id}`),
  createPipeline: (payload: CreateCrmPipelineRequest) => apiClient.post<CrmPipelineDto>(`${BASE}/pipelines`, payload),
  updatePipeline: (id: string, payload: UpdateCrmPipelineRequest) => apiClient.put<CrmPipelineDto>(`${BASE}/pipelines/${id}`, payload),
  createPipelineDraft: (pipelineId: string) => apiClient.post<CrmPipelineVersionDocumentDto>(`${BASE}/pipelines/${pipelineId}/drafts`),
  getPipelineVersion: (versionId: string) => apiClient.get<CrmPipelineVersionDocumentDto>(`${BASE}/pipeline-versions/${versionId}`),
  savePipelineVersion: (versionId: string, payload: SaveCrmPipelineVersionRequest) =>
    apiClient.put<CrmPipelineVersionDocumentDto>(`${BASE}/pipeline-versions/${versionId}`, payload),
  discardPipelineDraft: (versionId: string) => apiClient.delete<unknown>(`${BASE}/pipeline-versions/${versionId}`),
  validatePipelineVersion: (versionId: string) => apiClient.post<CrmPipelineValidationResultDto>(`${BASE}/pipeline-versions/${versionId}/validate`),
  pipelineVersionAction: (versionId: string, action: 'submit' | 'reject' | 'publish', payload: CrmPipelineVersionActionRequest) =>
    apiClient.post<CrmPipelineVersionDocumentDto>(`${BASE}/pipeline-versions/${versionId}/${action}`, payload),
  getPipelineDiff: (versionId: string, againstVersionId?: string | null) =>
    apiClient.get<CrmPipelineDiffDto>(`${BASE}/pipeline-versions/${versionId}/diff`, againstVersionId ? { against: againstVersionId } : undefined),
};
