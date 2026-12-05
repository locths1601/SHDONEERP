import { apiClient } from '../lib/apiClient';
import {
  EmployeeItem,
  EmployeeLookup,
  EmployeeFilterQuery,
  EmployeeDetail360Response,
  WorkAssignmentItem,
  CreateEmployeeAddressRequest,
  CompensationPackage,
  OnboardEmployeeRequest,
  EmployeeCodePreview,
  EmployeeAsOfDateDto,
} from '../types/employee';
import { PagedData } from '../types/api';

const BASE_URL = '/hrm/employees';

export const employeeService = {
  getPaged: (params?: EmployeeFilterQuery) => {
    return apiClient.get<PagedData<EmployeeItem>>(BASE_URL, params);
  },

  getById: (id: string) => {
    return apiClient.get<EmployeeItem>(`${BASE_URL}/${id}`);
  },

  getLookup: (params?: {
    isSalesman?: boolean;
    roleType?: string;
    branchId?: string;
    legalEntityId?: string;
    onlyActive?: boolean;
  }) => {
    return apiClient.get<EmployeeLookup[]>(`${BASE_URL}/lookup`, params);
  },

  /** Mã nhân viên dự kiến theo công thức (chưa cấp số — chỉ cấp khi hoàn tất tiếp nhận). */
  getCodePreview: (params: { legalEntityId?: string; branchId?: string; hireDate?: string }) => {
    return apiClient.get<EmployeeCodePreview>('/hrm/employee-code/preview', {
      legalEntityId: params.legalEntityId || undefined,
      branchId: params.branchId || undefined,
      hireDate: params.hireDate || undefined,
    });
  },

  /** Tiếp nhận trọn gói: lỗi ở bất kỳ phần nào thì không lưu gì. */
  onboard: (data: OnboardEmployeeRequest) => {
    return apiClient.post<{ id: string }>(`${BASE_URL}/onboarding`, data);
  },

  /** rowVersion (từ danh sách) có giá trị thì backend trả 409 nếu hồ sơ vừa bị người khác sửa. */
  delete: (id: string, rowVersion?: string | null) => {
    return apiClient.delete<void>(`${BASE_URL}/${id}${rowVersion ? `?rowVersion=${encodeURIComponent(rowVersion)}` : ''}`);
  },

  // Các API ghi cũ (POST /, PUT /{id}, /assignments, /contracts, /amendments, /compensation, /terminate) đã bị khóa
  // ở backend (410 HRM_LEGACY_ENDPOINT_DISABLED) — dùng Ghi nhận thay đổi / Hồ sơ nhân sự / Nghỉ việc.

  // -------------------------------------------------------------
  // HRM 360° & Lifecycle APIs
  // -------------------------------------------------------------
  getDetail360: (id: string) => {
    return apiClient.get<EmployeeDetail360Response>(`${BASE_URL}/${id}/360`);
  },

  getAssignments: (id: string) => {
    return apiClient.get<WorkAssignmentItem[]>(`${BASE_URL}/${id}/assignments`);
  },

  addAddress: (id: string, data: CreateEmployeeAddressRequest) => {
    return apiClient.post<{ id: string }>(`${BASE_URL}/${id}/addresses`, data);
  },

  getCompensation: (id: string) => {
    return apiClient.get<CompensationPackage[]>(`${BASE_URL}/${id}/compensation`);
  },

  getAsOfDate: (params: { asOfDate: string; legalEntityId?: string; departmentName?: string }) => {
    return apiClient.get<EmployeeAsOfDateDto[]>(`${BASE_URL}/as-of-date`, params);
  },

  getContracts: (params?: { legalEntityId?: string; searchTerm?: string }) => {
    return apiClient.get<import('../types/employee').EnterpriseContractItem[]>(`${BASE_URL}/contracts`, params);
  },

  getCompensationSummary: (params?: { legalEntityId?: string }) => {
    return apiClient.get<import('../types/employee').EnterpriseCompensationItem[]>(`${BASE_URL}/compensation/summary`, params);
  },

  getLifecycleEvents: (params?: { legalEntityId?: string; eventCode?: string }) => {
    return apiClient.get<import('../types/employee').EnterpriseLifecycleEventItem[]>(`${BASE_URL}/lifecycle-events`, params);
  },
};


