import { apiClient } from '../../lib/apiClient';
import type {
  Attention,
  MyDay,
  PagedResult,
  PeriodReport,
  PeriodTrendPoint,
  PeriodUserDetail,
  RecurrenceDetail,
  RecurrenceListItem,
  RelationEntityType,
  RelationTarget,
  ResolvedReviewFlow,
  ReviewRule,
  SaveRecurrenceRequest,
  SaveReviewRuleRequest,
  SaveTaskRequest,
  TaskDetail,
  TaskListItem,
  TaskQuery,
  WorkloadRow,
} from './types';

const BASE = '/tasks';

export type TaskAction = 'start' | 'block' | 'unblock' | 'submit' | 'cancel' | 'reopen' | 'delete';

export const workTaskService = {
  // ------------------------------------------------------------ công việc
  getTasks: (query: TaskQuery) => apiClient.get<PagedResult<TaskListItem>>(BASE, query as Record<string, any>),
  getTask: (id: string) => apiClient.get<TaskDetail>(`${BASE}/${id}`),
  getMyDay: (date?: string) => apiClient.get<MyDay>(`${BASE}/my-day`, date ? { date } : undefined),
  getAttention: () => apiClient.get<Attention>(`${BASE}/attention`),
  previewReviewFlow: (params: { assigneeUserId?: string | null; orgUnitId?: string | null; priority?: string }) =>
    apiClient.get<ResolvedReviewFlow>(`${BASE}/review-flow-preview`, params as Record<string, any>),
  createTask: (payload: SaveTaskRequest) => apiClient.post<string>(BASE, payload),
  updateTask: (id: string, payload: SaveTaskRequest) => apiClient.put<string>(`${BASE}/${id}`, payload),
  action: (id: string, action: TaskAction, payload: { note?: string; rowVersion: string }) =>
    apiClient.post<string>(`${BASE}/${id}/${action}`, payload),
  review: (id: string, payload: { accepted: boolean; note?: string; rowVersion: string }) =>
    apiClient.post<string>(`${BASE}/${id}/review`, payload),
  approve: (id: string, payload: { accepted: boolean; note?: string; rowVersion: string }) =>
    apiClient.post<string>(`${BASE}/${id}/approve`, payload),
  addWorkLog: (
    id: string,
    payload: { logDate?: string; hours: number; progressPercent?: number | null; content: string; difficulty?: string; nextPlan?: string }
  ) => apiClient.post<string>(`${BASE}/${id}/work-logs`, payload),

  // ------------------------------------------------------------ đầu mối
  getRelationTypes: () => apiClient.get<RelationEntityType[]>(`${BASE}/relation-types`),
  searchRelationTargets: (entityType: string, q?: string, top = 20) =>
    apiClient.get<RelationTarget[]>(`${BASE}/relation-targets`, { entityType, q, top }),

  // ------------------------------------------------------------ định kỳ
  getRecurrences: (params?: { searchTerm?: string; isActive?: boolean }) =>
    apiClient.get<RecurrenceListItem[]>(`${BASE}/recurrences`, params as Record<string, any>),
  getRecurrence: (id: string) => apiClient.get<RecurrenceDetail>(`${BASE}/recurrences/${id}`),
  previewRecurrence: (payload: SaveRecurrenceRequest, days = 31) =>
    apiClient.post<{ date: string; session: string }[]>(`${BASE}/recurrences/preview?days=${days}`, payload),
  createRecurrence: (payload: SaveRecurrenceRequest) => apiClient.post<string>(`${BASE}/recurrences`, payload),
  updateRecurrence: (id: string, payload: SaveRecurrenceRequest) => apiClient.put<string>(`${BASE}/recurrences/${id}`, payload),
  setRecurrenceActive: (id: string, active: boolean, rowVersion: string) =>
    apiClient.post<string>(`${BASE}/recurrences/${id}/${active ? 'resume' : 'pause'}`, { rowVersion }),
  generateRecurrence: (id: string) =>
    apiClient.post<{ createdCount: number; throughDate: string }>(`${BASE}/recurrences/${id}/generate`),
  deleteRecurrence: (id: string, rowVersion: string) => apiClient.post<string>(`${BASE}/recurrences/${id}/delete`, { rowVersion }),

  // ------------------------------------------------------------ cấu hình rà soát
  getReviewRules: (searchTerm?: string) => apiClient.get<ReviewRule[]>(`${BASE}/review-rules`, { searchTerm }),
  createReviewRule: (payload: SaveReviewRuleRequest) => apiClient.post<string>(`${BASE}/review-rules`, payload),
  updateReviewRule: (id: string, payload: SaveReviewRuleRequest) => apiClient.put<string>(`${BASE}/review-rules/${id}`, payload),
  deleteReviewRule: (id: string, rowVersion: string) => apiClient.post<string>(`${BASE}/review-rules/${id}/delete`, { rowVersion }),

  // ------------------------------------------------------------ báo cáo
  getWorkload: (params: { from?: string; to?: string; orgUnitId?: string; searchTerm?: string }) =>
    apiClient.get<WorkloadRow[]>(`${BASE}/workload`, params),
  getPeriodReport: (params: { periodType: string; anchorDate?: string; orgUnitId?: string; userId?: string }) =>
    apiClient.get<PeriodReport>(`${BASE}/reports/period`, params),
  getPeriodTrend: (params: { periodType: string; anchorDate?: string; orgUnitId?: string; userId?: string; periods?: number }) =>
    apiClient.get<PeriodTrendPoint[]>(`${BASE}/reports/trend`, params),
  getPeriodUserDetail: (userId: string, params: { periodType: string; anchorDate?: string }) =>
    apiClient.get<PeriodUserDetail>(`${BASE}/reports/period/users/${userId}`, params),
};
