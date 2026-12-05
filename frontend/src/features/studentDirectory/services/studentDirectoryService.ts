import { apiClient } from '../../../lib/apiClient';
import {
  BulkAssignSalesRequest,
  BulkOperationResult,
  BulkQualityCheckRequest,
  BulkQualityCheckResult,
  BulkUpdateStatusRequest,
  CreateStudentRequest,
  LinkExistingStudentRequest,
  SaveUserWorkspaceViewRequest,
  StaffLookupItem,
  StudentAvatarUploadResult,
  StudentBatchRequest,
  StudentBatchResult,
  StudentDirectoryDetail,
  StudentDirectoryDocument,
  StudentDirectoryFilterQuery,
  StudentDirectoryLookupItem,
  StudentDirectoryLookupQuery,
  StudentDirectoryStats,
  StudentDuplicatePair,
  StudentExportRequest,
  StudentImportCommitRequest,
  StudentImportParseResult,
  StudentImportPreviewRequest,
  StudentImportPreviewResult,
  StudentOrgFilters,
  StudentPagedResult,
  StudentQuickView360,
  UpdateStudentRequest,
  UserWorkspaceView,
} from '../types/studentDirectory';

const BASE_ENDPOINT = '/students';
const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3110/api/v1';

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/**
 * Service layer của module Danh bạ Học viên (STUDENT-DIR-01 Enterprise Workspace).
 */
export const studentDirectoryService = {
  // ------------------------------------------------------------------
  // READ
  // ------------------------------------------------------------------

  getPaged: async (query: StudentDirectoryFilterQuery): Promise<StudentPagedResult> => {
    const params: Record<string, any> = {
      pageNumber: query.pageNumber ?? 1,
      pageSize: query.pageSize ?? 20,
      sortBy: query.sortBy || 'FullName',
      sortOrder: query.sortOrder || 'ASC',
    };

    if (query.searchTerm) params.searchTerm = query.searchTerm;
    if (query.status) params.status = query.status;
    if (query.legalEntityId) params.legalEntityId = query.legalEntityId;
    if (query.businessUnitId) params.businessUnitId = query.businessUnitId;
    if (query.branchId) params.branchId = query.branchId;
    if (query.gender) params.gender = query.gender;
    if (query.ageMin !== undefined) params.ageMin = query.ageMin;
    if (query.ageMax !== undefined) params.ageMax = query.ageMax;
    if (query.salesOwnerEmployeeId) params.salesOwnerEmployeeId = query.salesOwnerEmployeeId;
    if (query.hasSalesOwner !== undefined) params.hasSalesOwner = query.hasSalesOwner;
    if (query.createdFrom) params.createdFrom = query.createdFrom;
    if (query.createdTo) params.createdTo = query.createdTo;
    if (query.updatedFrom) params.updatedFrom = query.updatedFrom;
    if (query.updatedTo) params.updatedTo = query.updatedTo;
    if (query.dataQualityFilter) params.dataQualityFilter = query.dataQualityFilter;

    return apiClient.get<StudentPagedResult>(BASE_ENDPOINT, params);
  },

  getStats: async (query: StudentDirectoryFilterQuery = {}): Promise<StudentDirectoryStats> => {
    const params: Record<string, any> = {};
    if (query.searchTerm) params.searchTerm = query.searchTerm;
    if (query.status) params.status = query.status;
    if (query.legalEntityId) params.legalEntityId = query.legalEntityId;
    if (query.businessUnitId) params.businessUnitId = query.businessUnitId;
    if (query.branchId) params.branchId = query.branchId;
    if (query.gender) params.gender = query.gender;
    if (query.ageMin !== undefined) params.ageMin = query.ageMin;
    if (query.ageMax !== undefined) params.ageMax = query.ageMax;
    if (query.salesOwnerEmployeeId) params.salesOwnerEmployeeId = query.salesOwnerEmployeeId;
    if (query.hasSalesOwner !== undefined) params.hasSalesOwner = query.hasSalesOwner;
    if (query.createdFrom) params.createdFrom = query.createdFrom;
    if (query.createdTo) params.createdTo = query.createdTo;
    if (query.updatedFrom) params.updatedFrom = query.updatedFrom;
    if (query.updatedTo) params.updatedTo = query.updatedTo;
    if (query.dataQualityFilter) params.dataQualityFilter = query.dataQualityFilter;

    return apiClient.get<StudentDirectoryStats>(`${BASE_ENDPOINT}/stats`, params);
  },

  getOrgFilters: async (): Promise<StudentOrgFilters> => {
    return apiClient.get<StudentOrgFilters>(`${BASE_ENDPOINT}/org-filters`);
  },

  getQuickView360: async (partyId: string): Promise<StudentQuickView360> => {
    return apiClient.get<StudentQuickView360>(`${BASE_ENDPOINT}/${partyId}/quick-view`);
  },

  getDuplicates: async (params?: { legalEntityId?: string; severity?: string }): Promise<StudentDuplicatePair[]> => {
    return apiClient.get<StudentDuplicatePair[]>(`${BASE_ENDPOINT}/duplicates`, params);
  },

  getById: async (partyId: string): Promise<StudentDirectoryDetail> => {
    return apiClient.get<StudentDirectoryDetail>(`${BASE_ENDPOINT}/${partyId}`);
  },

  lookupStaff: async (
    paramOrTerm?: string | {
      searchTerm?: string;
      isSalesman?: boolean;
      roleType?: string;
      branchId?: string;
      legalEntityId?: string;
    }
  ): Promise<StaffLookupItem[]> => {
    const queryParams: Record<string, any> = {};
    if (typeof paramOrTerm === 'string') {
      if (paramOrTerm) queryParams.searchTerm = paramOrTerm;
    } else if (paramOrTerm) {
      if (paramOrTerm.searchTerm) queryParams.searchTerm = paramOrTerm.searchTerm;
      if (paramOrTerm.isSalesman !== undefined) queryParams.isSalesman = paramOrTerm.isSalesman;
      if (paramOrTerm.roleType) queryParams.roleType = paramOrTerm.roleType;
      if (paramOrTerm.branchId) queryParams.branchId = paramOrTerm.branchId;
      if (paramOrTerm.legalEntityId) queryParams.legalEntityId = paramOrTerm.legalEntityId;
    }
    return apiClient.get<StaffLookupItem[]>(`${BASE_ENDPOINT}/staff-lookup`, queryParams);
  },

  lookup: async (query: StudentDirectoryLookupQuery): Promise<StudentDirectoryLookupItem[]> => {
    const params: Record<string, any> = { limit: query.limit ?? 20 };
    if (query.searchTerm) params.searchTerm = query.searchTerm;

    return apiClient.get<StudentDirectoryLookupItem[]>(`${BASE_ENDPOINT}/lookup`, params);
  },

  getDocuments: async (partyId: string): Promise<StudentDirectoryDocument[]> => {
    return apiClient.get<StudentDirectoryDocument[]>(`${BASE_ENDPOINT}/${partyId}/documents`);
  },

  // ------------------------------------------------------------------
  // WORKSPACE VIEWS
  // ------------------------------------------------------------------

  getWorkspaceViews: async (workspaceKey = 'STUDENT_DIRECTORY'): Promise<UserWorkspaceView[]> => {
    return apiClient.get<UserWorkspaceView[]>(`${BASE_ENDPOINT}/views`, { workspaceKey });
  },

  createWorkspaceView: async (
    payload: SaveUserWorkspaceViewRequest,
    workspaceKey = 'STUDENT_DIRECTORY'
  ): Promise<UserWorkspaceView> => {
    return apiClient.post<UserWorkspaceView>(`${BASE_ENDPOINT}/views`, {
      ...payload,
      workspaceKey,
    });
  },

  updateWorkspaceView: async (
    id: string,
    payload: SaveUserWorkspaceViewRequest,
    workspaceKey = 'STUDENT_DIRECTORY'
  ): Promise<UserWorkspaceView> => {
    return apiClient.put<UserWorkspaceView>(`${BASE_ENDPOINT}/views/${id}`, {
      ...payload,
      workspaceKey,
    });
  },

  deleteWorkspaceView: async (id: string): Promise<void> => {
    return apiClient.delete<void>(`${BASE_ENDPOINT}/views/${id}`);
  },

  // ------------------------------------------------------------------
  // BULK OPERATIONS
  // ------------------------------------------------------------------

  bulkAssignSales: async (payload: BulkAssignSalesRequest): Promise<BulkOperationResult> => {
    return apiClient.post<BulkOperationResult>(`${BASE_ENDPOINT}/bulk-assign-sales`, payload);
  },

  bulkUpdateStatus: async (payload: BulkUpdateStatusRequest): Promise<BulkOperationResult> => {
    return apiClient.post<BulkOperationResult>(`${BASE_ENDPOINT}/bulk-status`, payload);
  },

  bulkQualityCheck: async (payload: BulkQualityCheckRequest): Promise<BulkQualityCheckResult> => {
    return apiClient.post<BulkQualityCheckResult>(`${BASE_ENDPOINT}/bulk-quality-check`, payload);
  },

  // ------------------------------------------------------------------
  // IMPORT & EXPORT
  // ------------------------------------------------------------------

  exportStudents: async (payload: StudentExportRequest): Promise<void> => {
    const token = localStorage.getItem('shd_access_token');
    const response = await fetch(`${BASE_URL}${BASE_ENDPOINT}/export`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      let errorMessage = 'Xuất dữ liệu thất bại.';
      try {
        const errorJson = await response.json();
        if (errorJson.error?.message) errorMessage = errorJson.error.message;
      } catch {
        // use default
      }
      throw new Error(errorMessage);
    }

    const blob = await response.blob();
    const disposition = response.headers.get('content-disposition');
    const match = disposition?.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/);
    const ext = payload.format === 'csv' ? 'csv' : 'xlsx';
    const timestamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const fileName = match?.[1]?.replace(/['"]/g, '') || `danh-sach-hoc-vien-${timestamp}.${ext}`;
    triggerBlobDownload(blob, fileName);
  },

  downloadImportTemplate: async (): Promise<void> => {
    const token = localStorage.getItem('shd_access_token');
    const response = await fetch(`${BASE_URL}${BASE_ENDPOINT}/import/template`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });

    if (!response.ok) {
      throw new Error('Không thể tải biểu mẫu nhập học viên.');
    }

    const blob = await response.blob();
    triggerBlobDownload(blob, 'mau-nhap-hoc-vien-shd.xlsx');
  },

  parseImportFile: async (file: File): Promise<StudentImportParseResult> => {
    const formData = new FormData();
    formData.append('file', file);
    return apiClient.upload<StudentImportParseResult>(`${BASE_ENDPOINT}/import/parse`, formData);
  },

  previewImport: async (payload: StudentImportPreviewRequest): Promise<StudentImportPreviewResult> => {
    return apiClient.post<StudentImportPreviewResult>(`${BASE_ENDPOINT}/import/preview`, payload);
  },

  commitImport: async (payload: StudentImportCommitRequest): Promise<StudentBatchResult> => {
    return apiClient.post<StudentBatchResult>(`${BASE_ENDPOINT}/import/commit`, payload);
  },

  // ------------------------------------------------------------------
  // WRITE
  // ------------------------------------------------------------------

  create: async (payload: CreateStudentRequest): Promise<string> => {
    return apiClient.post<string>(BASE_ENDPOINT, payload);
  },

  update: async (partyId: string, payload: UpdateStudentRequest): Promise<void> => {
    return apiClient.put<void>(`${BASE_ENDPOINT}/${partyId}`, payload);
  },

  linkExisting: async (payload: LinkExistingStudentRequest): Promise<string> => {
    return apiClient.post<string>(`${BASE_ENDPOINT}/link-existing`, payload);
  },

  batchCreate: async (payload: StudentBatchRequest): Promise<StudentBatchResult> => {
    return apiClient.post<StudentBatchResult>(`${BASE_ENDPOINT}/batch`, payload);
  },

  batchUpdate: async (payload: StudentBatchRequest): Promise<StudentBatchResult> => {
    return apiClient.put<StudentBatchResult>(`${BASE_ENDPOINT}/batch`, payload);
  },

  // ------------------------------------------------------------------
  // TÀI LIỆU
  // ------------------------------------------------------------------

  uploadDocuments: async (partyId: string, files: File[]): Promise<StudentDirectoryDocument[]> => {
    const formData = new FormData();
    files.forEach((file) => formData.append('files', file));

    return apiClient.upload<StudentDirectoryDocument[]>(
      `${BASE_ENDPOINT}/${partyId}/documents`,
      formData
    );
  },

  unlinkDocument: async (documentId: string): Promise<void> => {
    return apiClient.delete<void>(`${BASE_ENDPOINT}/documents/${documentId}`);
  },

  // ------------------------------------------------------------------
  // ẢNH ĐẠI DIỆN (AVATAR)
  // ------------------------------------------------------------------

  uploadAvatar: async (partyId: string, file: File): Promise<StudentAvatarUploadResult> => {
    const formData = new FormData();
    formData.append('file', file);
    return apiClient.upload<StudentAvatarUploadResult>(`${BASE_ENDPOINT}/${partyId}/avatar`, formData);
  },

  deleteAvatar: async (partyId: string): Promise<void> => {
    return apiClient.delete<void>(`${BASE_ENDPOINT}/${partyId}/avatar`);
  },

  getAvatarUrl: (partyId: string): string => {
    const token = localStorage.getItem('shd_access_token');
    return `${BASE_URL}/students/${partyId}/avatar${token ? `?token=${encodeURIComponent(token)}` : ''}`;
  },

  downloadDocument: async (documentId: string, fileName: string): Promise<void> => {
    const token = localStorage.getItem('shd_access_token');

    const response = await fetch(`${BASE_URL}/students/documents/${documentId}/download`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });

    if (!response.ok) {
      const error = new Error('Không tải được tài liệu.');
      (error as any).status = response.status;
      throw error;
    }

    const blob = await response.blob();
    triggerBlobDownload(blob, fileName);
  },
};
