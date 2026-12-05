import { apiClient } from '@/lib/apiClient';
import type { CrmConsultationLogDto } from './types';
import type { CreateTimelineNoteRequest, CrmTimelinePageDto, CrmTimelineQueryParams, CrmTimelineTarget } from './timelineTypes';

const BASE = '/crm';

export const crmTimelineService = {
  /** Cơ hội ưu tiên hơn lead (dòng thời gian của cơ hội = dòng thời gian của lead của nó, phạm vi theo cơ hội). */
  get: (target: CrmTimelineTarget, params: CrmTimelineQueryParams) => {
    const path = target.opportunityId ? `${BASE}/opportunities/${target.opportunityId}/timeline` : `${BASE}/leads/${target.leadId}/timeline`;
    return apiClient.get<CrmTimelinePageDto>(path, {
      types: params.types || undefined,
      before: params.before || undefined,
      pageSize: params.pageSize,
    });
  },
  addNote: (leadId: string, payload: CreateTimelineNoteRequest) =>
    apiClient.post<CrmConsultationLogDto>(`${BASE}/leads/${leadId}/consultation-logs`, payload),
};
