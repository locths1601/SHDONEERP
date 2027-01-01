import { apiClient } from '@/lib/apiClient';
import { downloadApiFile } from '@/features/hrm-offboarding/api';
import type {
  StationeryImportCommitResult,
  StationeryIssueReportQuery,
  StationeryIssueReportRow,
  StationeryImportPreview,
  CreateStationeryRequestRequest,
  CreateStationeryRequestResult,
  IssueStationeryRequestRequest,
  PagedResult,
  SaveStationeryItemRequest,
  StationeryAdjustmentRequest,
  StationeryItem,
  StationeryItemQuery,
  StationeryLegalEntityOption,
  StationeryMovement,
  StationeryPurpose,
  StationeryReceiptRequest,
  StationeryRequestDetail,
  StationeryRequestListItem,
  StationeryRequestQuery,
  StationeryStockResult,
} from './types';

const fileForm = (file: File): FormData => {
  const form = new FormData();
  form.append('file', file);
  return form;
};

export const STATIONERY_BASE = '/eoffice/stationery';

const clean = (params: object) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));

export const stationeryService = {
  getLegalEntityOptions: (purpose: StationeryPurpose) =>
    apiClient.get<StationeryLegalEntityOption[]>(`${STATIONERY_BASE}/legal-entity-options`, { purpose }),

  // EO-13 — danh mục và kho
  getItems: (q: StationeryItemQuery) => apiClient.get<PagedResult<StationeryItem>>(`${STATIONERY_BASE}/items`, clean(q)),
  getGroups: (legalEntityId: string) => apiClient.get<{ name: string }[]>(`${STATIONERY_BASE}/groups`, { legalEntityId }),
  getMovements: (itemId: string, pageNumber = 1, pageSize = 50) =>
    apiClient.get<PagedResult<StationeryMovement>>(`${STATIONERY_BASE}/items/${itemId}/movements`, { pageNumber, pageSize }),
  createItem: (payload: SaveStationeryItemRequest) => apiClient.post<string>(`${STATIONERY_BASE}/items`, payload),
  updateItem: (id: string, payload: SaveStationeryItemRequest) => apiClient.put<void>(`${STATIONERY_BASE}/items/${id}`, payload),
  receive: (id: string, payload: StationeryReceiptRequest) =>
    apiClient.post<StationeryStockResult>(`${STATIONERY_BASE}/items/${id}/receipts`, payload),
  adjust: (id: string, payload: StationeryAdjustmentRequest) =>
    apiClient.post<StationeryStockResult>(`${STATIONERY_BASE}/items/${id}/adjustments`, payload),

  // EO-14 — đề nghị
  getRequests: (q: StationeryRequestQuery) =>
    apiClient.get<PagedResult<StationeryRequestListItem>>(`${STATIONERY_BASE}/requests`, clean(q)),
  getRequest: (id: string) => apiClient.get<StationeryRequestDetail>(`${STATIONERY_BASE}/requests/${id}`),
  createRequest: (payload: CreateStationeryRequestRequest) =>
    apiClient.post<CreateStationeryRequestResult>(`${STATIONERY_BASE}/requests`, payload),
  cancelRequest: (id: string, rowVersionBase64: string | null) =>
    apiClient.post<void>(`${STATIONERY_BASE}/requests/${id}/cancel`, { rowVersionBase64 }),
  rejectRequest: (id: string, reason: string, rowVersionBase64: string | null) =>
    apiClient.post<void>(`${STATIONERY_BASE}/requests/${id}/reject`, { reason, rowVersionBase64 }),
  issueRequest: (id: string, payload: IssueStationeryRequestRequest) =>
    apiClient.post<void>(`${STATIONERY_BASE}/requests/${id}/issue`, payload),
  // HC-V01: nhập danh mục từ Excel (eoffice.stationery.import) vào kho của một pháp nhân.
  downloadImportTemplate: () => downloadApiFile(`${STATIONERY_BASE}/items/import/template`, 'Mau_nhap_danh_muc_VPP.xlsx'),
  previewImport: (legalEntityId: string, file: File) =>
    apiClient.upload<StationeryImportPreview>(`${STATIONERY_BASE}/items/import/preview?legalEntityId=${encodeURIComponent(legalEntityId)}`, fileForm(file)),
  commitImport: (legalEntityId: string, file: File) =>
    apiClient.upload<StationeryImportCommitResult>(`${STATIONERY_BASE}/items/import/commit?legalEntityId=${encodeURIComponent(legalEntityId)}`, fileForm(file)),
  // HC-V06: báo cáo cấp phát (xem: quản lý kho / duyệt cấp / xuất; xuất Excel: eoffice.stationery.export).
  getIssueReport: (q: StationeryIssueReportQuery) => apiClient.get<StationeryIssueReportRow[]>(`${STATIONERY_BASE}/reports/issues`, { ...q }),
  exportIssueReport: (q: StationeryIssueReportQuery) =>
    downloadApiFile(
      `${STATIONERY_BASE}/reports/issues/export?${new URLSearchParams({ ...q }).toString()}`,
      `Bao_cao_cap_phat_VPP_${q.fromMonth}_${q.toMonth}.xlsx`,
    ),
};
