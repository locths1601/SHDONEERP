import { apiClient } from '@/lib/apiClient';
import type { PagedResult } from './types';
import type {
  CrmBoardDto,
  CrmBoardPipelineOptionDto,
  CrmListFieldOptionDto,
  CrmOpportunityRowDto,
  OpportunityQueryParams,
  SavedViewDto,
  SaveSavedViewRequest,
} from './viewTypes';

const VIEWS = '/system/saved-views';
const CRM = '/crm';

/** Góc nhìn đã lưu dùng chung (CR-SYS-01). */
export const savedViewService = {
  list: (workspaceKey: string, contextId?: string | null) =>
    apiClient.get<SavedViewDto[]>(VIEWS, { workspaceKey, contextId: contextId || undefined }),
  create: (payload: SaveSavedViewRequest) => apiClient.post<SavedViewDto>(VIEWS, payload),
  update: (id: string, payload: SaveSavedViewRequest) => apiClient.put<SavedViewDto>(`${VIEWS}/${id}`, payload),
  remove: (id: string) => apiClient.delete<unknown>(`${VIEWS}/${id}`),
};

/** CRM A4 — board / list cơ hội (FEAT-26). Danh sách theo lead (`?leadId=`) vẫn ở opportunityService. */
export const crmOpportunityViewService = {
  getBoardPipelines: () => apiClient.get<CrmBoardPipelineOptionDto[]>(`${CRM}/opportunities/board-pipelines`),
  getBoard: (params: OpportunityQueryParams) => apiClient.get<CrmBoardDto>(`${CRM}/opportunities/board`, params),
  getList: (params: OpportunityQueryParams) => apiClient.get<PagedResult<CrmOpportunityRowDto>>(`${CRM}/opportunities`, params),
  getListFields: (pipelineId: string) => apiClient.get<CrmListFieldOptionDto[]>(`${CRM}/pipelines/${pipelineId}/list-fields`),
};
