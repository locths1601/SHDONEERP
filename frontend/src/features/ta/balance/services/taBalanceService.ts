import { apiClient } from '@/lib/apiClient';
import { downloadApiFile } from '@/features/hrm-offboarding/api';
import type { PagedData } from '@/types/api';
import { ENTITLEMENT_IMPORT_TEMPLATE_NAME } from '../constants';
import type {
  CreateTaLeaveEntitlementPayload,
  TaBalanceLeaveType,
  TaEntitlementImportCommitResult,
  TaEntitlementImportPreview,
  TaLeaveBalanceQuery,
  TaLeaveBalanceRow,
  TaLeaveEntitlement,
  UpdateTaLeaveEntitlementPayload,
} from '../types';

const HR_URL = '/ta/leave-balances';
const ENTITLEMENT_URL = `${HR_URL}/entitlements`;
const IMPORT_URL = `${ENTITLEMENT_URL}/import`;

const fileForm = (file: File): FormData => {
  const form = new FormData();
  form.append('file', file);
  return form;
};

/** Quỹ phép — đường HR. Mỗi nhóm endpoint có quyền riêng: xem / khai báo / nhập. */
export const taLeaveBalanceService = {
  // ---------------------------------------------------------------- Xem (ta.leave_balance.view)
  list: (q: TaLeaveBalanceQuery) => apiClient.get<PagedData<TaLeaveBalanceRow>>(HR_URL, { ...q }),
  leaveTypes: (legalEntityId?: string) => apiClient.get<TaBalanceLeaveType[]>(`${HR_URL}/leave-types`, { legalEntityId }),
  entitlements: (employeeId: string, leaveTypeId: string, year: number) =>
    apiClient.get<TaLeaveEntitlement[]>(ENTITLEMENT_URL, { employeeId, leaveTypeId, year }),

  // ---------------------------------------------------------------- Khai báo / sửa (ta.leave_balance.edit)
  createEntitlement: (payload: CreateTaLeaveEntitlementPayload) => apiClient.post<string>(ENTITLEMENT_URL, payload),
  updateEntitlement: (id: string, payload: UpdateTaLeaveEntitlementPayload) => apiClient.put<void>(`${ENTITLEMENT_URL}/${id}`, payload),

  // ---------------------------------------------------------------- Nhập từ Excel (ta.leave_balance.import)
  downloadImportTemplate: () => downloadApiFile(`${IMPORT_URL}/template`, ENTITLEMENT_IMPORT_TEMPLATE_NAME),
  /** Đọc và kiểm tra tệp, trả từng dòng kèm lỗi; không ghi gì. */
  previewImport: (file: File) => apiClient.upload<TaEntitlementImportPreview>(`${IMPORT_URL}/preview`, fileForm(file)),
  /** Gửi lại CHÍNH tệp đã xem trước; máy chủ kiểm tra lại và chỉ ghi khi cả tệp hợp lệ. */
  commitImport: (file: File) => apiClient.upload<TaEntitlementImportCommitResult>(`${IMPORT_URL}/commit`, fileForm(file)),
};

/** Quỹ phép của tôi — tự phục vụ: không gửi mã nhân viên, backend lấy nhân viên từ tài khoản đăng nhập. */
export const myTaLeaveBalanceService = {
  list: (year?: number) => apiClient.get<TaLeaveBalanceRow[]>('/me/ta/leave-balance', { year }),
};
