import { apiClient } from '@/lib/apiClient';
import type { PagedData } from '@/types/api';
import type {
  BulkUpsertTaDailyOverridesRequest,
  BulkUpsertTaDailyOverridesResult,
  CreateTaScheduleAssignmentRequest,
  TaDailyOverride,
  TaDailyOverrideQuery,
  TaResolvedScheduleDay,
  TaRosterQuery,
  TaRosterRow,
  TaScheduleAssignment,
  TaScheduleAssignmentQuery,
  UpdateTaDailyOverrideRequest,
  UpdateTaScheduleAssignmentRequest,
} from '../types';

const BASE_URL = '/ta/schedule';

export const taScheduleService = {
  // ---------------------------------------------------------------- Gán lịch
  listAssignments: (q: TaScheduleAssignmentQuery) =>
    apiClient.get<PagedData<TaScheduleAssignment>>(`${BASE_URL}/assignments`, { ...q }),

  createAssignment: (payload: CreateTaScheduleAssignmentRequest) =>
    apiClient.post<{ id: string }>(`${BASE_URL}/assignments`, payload),

  updateAssignment: (id: string, payload: UpdateTaScheduleAssignmentRequest) =>
    apiClient.put<void>(`${BASE_URL}/assignments/${id}`, payload),

  deleteAssignment: (id: string, rowVersionBase64: string | null) =>
    apiClient.delete<void>(`${BASE_URL}/assignments/${id}?rowVersion=${encodeURIComponent(rowVersionBase64 ?? '')}`),

  // ---------------------------------------------------------------- Đổi ca theo ngày
  listDailyOverrides: (q: TaDailyOverrideQuery) =>
    apiClient.get<PagedData<TaDailyOverride>>(`${BASE_URL}/daily-overrides`, { ...q }),

  bulkUpsertDailyOverrides: (payload: BulkUpsertTaDailyOverridesRequest) =>
    apiClient.post<BulkUpsertTaDailyOverridesResult>(`${BASE_URL}/daily-overrides/bulk`, payload),

  updateDailyOverride: (id: string, payload: UpdateTaDailyOverrideRequest) =>
    apiClient.put<void>(`${BASE_URL}/daily-overrides/${id}`, payload),

  deleteDailyOverride: (id: string, rowVersionBase64: string | null) =>
    apiClient.delete<void>(`${BASE_URL}/daily-overrides/${id}?rowVersion=${encodeURIComponent(rowVersionBase64 ?? '')}`),

  // ---------------------------------------------------------------- Lịch đã resolve
  getResolved: (employeeId: string, fromDate: string, toDate: string) =>
    apiClient.get<TaResolvedScheduleDay[]>(`${BASE_URL}/resolved`, { employeeId, fromDate, toDate }),

  // ---------------------------------------------------------------- Bảng phân ca (nhân viên × ngày)
  getRoster: (q: TaRosterQuery) => apiClient.get<PagedData<TaRosterRow>>(`${BASE_URL}/roster`, { ...q }),
};
