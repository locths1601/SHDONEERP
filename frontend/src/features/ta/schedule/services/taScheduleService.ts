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
  TaOverrideImportPattern,
  TaOverrideImportPreview,
  TaOverrideImportRowsRequest,
  TaResolvedScheduleDay,
  TaRosterQuery,
  TaRosterRequest,
  TaRosterRequestsQuery,
  TaRosterRow,
  TaRosterSummary,
  TaRosterSummaryQuery,
  TaScheduleAssignment,
  TaScheduleAssignmentQuery,
  UpdateTaDailyOverrideRequest,
  UpdateTaScheduleAssignmentRequest,
} from '../types';
import { OVERRIDE_IMPORT_TEMPLATE_NAME } from '../constants';

const BASE_URL = '/ta/schedule';
const IMPORT_URL = `${BASE_URL}/daily-overrides/import`;
const GRID_URL = `${BASE_URL}/daily-overrides/grid`;

const employeeIdsQuery = (ids: readonly string[] | undefined): string => {
  if (!ids?.length) return '';
  const params = new URLSearchParams();
  for (const id of ids) params.append('employeeIds', id);
  return `?${params.toString()}`;
};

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

  // ---------------------------------------------------------------- Nhập đổi ca bằng lưới (T39, quyền ta.schedule.import)
  /** Mẫu ngày người gọi được dùng khi nhập (danh sách chọn của lưới). */
  listOverrideImportPatterns: () => apiClient.get<TaOverrideImportPattern[]>(`${IMPORT_URL}/patterns`),

  /** Kiểm tra các ô đã sửa — không ghi gì. `rowNumber` của kết quả = vị trí trong `rows`. */
  previewOverrideImportRows: (payload: TaOverrideImportRowsRequest) =>
    apiClient.post<TaOverrideImportPreview>(`${IMPORT_URL}/rows/preview`, payload),

  /** Lưu các ô đã sửa; máy chủ kiểm tra lại và chỉ ghi khi mọi ô hợp lệ. */
  commitOverrideImportRows: (payload: TaOverrideImportRowsRequest) =>
    apiClient.post<TaOverrideImportCommitResult>(`${IMPORT_URL}/rows/commit`, payload),

  // ---------------------------------------------------------------- Sửa ca trực tiếp trên Bảng phân ca (quyền ta.schedule.edit)
  // Cùng kiểu request / response với lưới nhập; máy chủ kiểm `ta.schedule.edit` theo pháp nhân của từng nhân viên.
  /** Mẫu ngày người gọi được dùng khi sửa trên lưới. */
  listOverrideGridPatterns: () => apiClient.get<TaOverrideImportPattern[]>(`${GRID_URL}/patterns`),

  /** Kiểm tra các ô đã sửa — không ghi gì. */
  previewOverrideGrid: (payload: TaOverrideImportRowsRequest) => apiClient.post<TaOverrideImportPreview>(`${GRID_URL}/preview`, payload),

  /** Lưu các ô đã sửa; máy chủ kiểm tra lại và chỉ ghi khi mọi ô hợp lệ. */
  commitOverrideGrid: (payload: TaOverrideImportRowsRequest) =>
    apiClient.post<TaOverrideImportCommitResult>(`${GRID_URL}/commit`, payload),

  // ---------------------------------------------------------------- Lịch đã resolve
  getResolved: (employeeId: string, fromDate: string, toDate: string) =>
    apiClient.get<TaResolvedScheduleDay[]>(`${BASE_URL}/resolved`, { employeeId, fromDate, toDate }),

  // ---------------------------------------------------------------- Bảng phân ca (nhân viên × ngày)
  /** `employeeIds` đi thành nhiều tham số lặp lại (`?employeeIds=a&employeeIds=b`) — ASP.NET gắn vào `List<Guid>`. */
  getRoster: ({ employeeIds, ...q }: TaRosterQuery) =>
    apiClient.get<PagedData<TaRosterRow>>(`${BASE_URL}/roster${employeeIdsQuery(employeeIds)}`, { ...q }),

  /** Đơn nghỉ / công tác / OT / trễ-sớm (Submitted | Approved) của các nhân viên trên trang, một dòng / (đơn, ngày). */
  getRosterRequests: ({ employeeIds, ...q }: TaRosterRequestsQuery) =>
    apiClient.get<TaRosterRequest[]>(`${BASE_URL}/roster/requests${employeeIdsQuery(employeeIds)}`, { ...q }),

  /** Dòng tổng theo ngày cho toàn bộ tập đã lọc (cùng bộ lọc với `getRoster`). */
  getRosterSummary: ({ employeeIds, ...q }: TaRosterSummaryQuery) =>
    apiClient.get<TaRosterSummary>(`${BASE_URL}/roster/summary${employeeIdsQuery(employeeIds)}`, { ...q }),
};
