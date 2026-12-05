import { apiClient } from '@/lib/apiClient';
import type { PagedData } from '@/types/api';
import type {
  CreateLeaveRequestPayload,
  CreateMyLeaveRequestPayload,
  MyLeaveRequestQuery,
  TaLeaveRequestDetail,
  TaLeaveRequestListItem,
  TaLeaveRequestQuery,
  TaLeaveRequestResult,
  TaLeaveTypeOption,
  TaRequestAttachment,
  TaRequestCancelPayload,
  TaRequestDecisionPayload,
  TaRequestInboxItem,
} from '../types';

const HR_URL = '/ta/leave-requests';
const ME_URL = '/me/ta';

const fileForm = (file: File): FormData => {
  const form = new FormData();
  form.append('file', file);
  return form;
};

/** Đơn nghỉ — đường HR (mỗi endpoint có quyền `ta.leave_request.*` riêng). */
export const taLeaveRequestService = {
  list: (q: TaLeaveRequestQuery) => apiClient.get<PagedData<TaLeaveRequestListItem>>(HR_URL, { ...q }),
  get: (id: string) => apiClient.get<TaLeaveRequestDetail>(`${HR_URL}/${id}`),
  leaveTypeOptions: (employeeId: string) => apiClient.get<TaLeaveTypeOption[]>(`${HR_URL}/leave-type-options`, { employeeId }),
  create: (payload: CreateLeaveRequestPayload) => apiClient.post<TaLeaveRequestResult>(HR_URL, payload),
  uploadAttachment: (employeeId: string, file: File) =>
    apiClient.upload<TaRequestAttachment>(`${HR_URL}/attachments?employeeId=${encodeURIComponent(employeeId)}`, fileForm(file)),
  submit: (id: string, rowVersionBase64: string) => apiClient.post<TaLeaveRequestResult>(`${HR_URL}/${id}/submit`, { rowVersionBase64 }),
  approve: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${HR_URL}/${id}/approve`, payload),
  reject: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${HR_URL}/${id}/reject`, payload),
  cancel: (id: string, payload: TaRequestCancelPayload) => apiClient.post<void>(`${HR_URL}/${id}/cancel`, payload),
};

/** Đơn TA — tự phục vụ: đơn của chính mình và đơn được giao cho mình duyệt. Không endpoint nào nhận mã nhân viên. */
export const myTaRequestService = {
  listLeave: (q: MyLeaveRequestQuery) => apiClient.get<PagedData<TaLeaveRequestListItem>>(`${ME_URL}/leave-requests`, { ...q }),
  getLeave: (id: string) => apiClient.get<TaLeaveRequestDetail>(`${ME_URL}/leave-requests/${id}`),
  leaveTypeOptions: () => apiClient.get<TaLeaveTypeOption[]>(`${ME_URL}/leave-type-options`),
  createLeave: (payload: CreateMyLeaveRequestPayload) => apiClient.post<TaLeaveRequestResult>(`${ME_URL}/leave-requests`, payload),
  uploadAttachment: (file: File) => apiClient.upload<TaRequestAttachment>(`${ME_URL}/request-attachments`, fileForm(file)),
  submitLeave: (id: string, rowVersionBase64: string) => apiClient.post<TaLeaveRequestResult>(`${ME_URL}/leave-requests/${id}/submit`, { rowVersionBase64 }),
  cancelLeave: (id: string, payload: TaRequestCancelPayload) => apiClient.post<void>(`${ME_URL}/leave-requests/${id}/cancel`, payload),
  approvals: () => apiClient.get<TaRequestInboxItem[]>(`${ME_URL}/approvals`),
  approveLeave: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${ME_URL}/approvals/leave-requests/${id}/approve`, payload),
  rejectLeave: (id: string, payload: TaRequestDecisionPayload) => apiClient.post<void>(`${ME_URL}/approvals/leave-requests/${id}/reject`, payload),
};
