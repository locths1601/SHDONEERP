import { apiClient } from '@/lib/apiClient';
import { downloadApiFile } from '@/features/hrm-offboarding/api';
import type { PagedData } from '@/types/api';
import type {
  BulkUpsertTaDailyOverridesRequest,
  BulkUpsertTaDailyOverridesResult,
  CreateTaScheduleAssignmentRequest,
  TaDailyOverride,
  TaDailyOverrideQuery,
  TaOverrideImportCommitResult,
  TaOverrideImportPreview,
  TaResolvedScheduleDay,
  TaRosterQuery,
  TaRosterRow,
  TaScheduleAssignment,
  TaScheduleAssignmentQuery,
  UpdateTaDailyOverrideRequest,
  UpdateTaScheduleAssignmentRequest,
} from '../types';
import { OVERRIDE_IMPORT_TEMPLATE_NAME } from '../constants';

const BASE_URL = '/ta/schedule';
const IMPORT_URL = `${BASE_URL}/daily-overrides/import`;

const fileForm = (file: File): FormData => {
  const form = new FormData();
  form.append('file', file);
  return form;
};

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

  // ---------------------------------------------------------------- Nhập đổi ca từ Excel (quyền ta.schedule.import)
  downloadOverrideImportTemplate: () => downloadApiFile(`${IMPORT_URL}/template`, OVERRIDE_IMPORT_TEMPLATE_NAME),

  /** Đọc và kiểm tra tệp — không ghi gì. */
  previewOverrideImport: (file: File) => apiClient.upload<TaOverrideImportPreview>(`${IMPORT_URL}/preview`, fileForm(file)),

  /** Lưu chính tệp đã xem trước; máy chủ kiểm tra lại và chỉ ghi khi cả tệp hợp lệ. */
  commitOverrideImport: (file: File) => apiClient.upload<TaOverrideImportCommitResult>(`${IMPORT_URL}/commit`, fileForm(file)),

  // ---------------------------------------------------------------- Lịch đã resolve
  getResolved: (employeeId: string, fromDate: string, toDate: string) =>
    apiClient.get<TaResolvedScheduleDay[]>(`${BASE_URL}/resolved`, { employeeId, fromDate, toDate }),

  // ---------------------------------------------------------------- Bảng phân ca (nhân viên × ngày)
  getRoster: (q: TaRosterQuery) => apiClient.get<PagedData<TaRosterRow>>(`${BASE_URL}/roster`, { ...q }),
};
