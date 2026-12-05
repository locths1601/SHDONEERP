import { apiClient } from '@/lib/apiClient';
import type { TaPeriodApproval, TaPeriodApprovalDecisionPayload, TaPeriodApprovalEmployee, TaPeriodApprovalSyncResult } from '../types';

const PERIODS = '/ta/periods';
const MINE = '/me/ta/timecard-approvals';

/**
 * Bảng công đơn vị (T35). Phía HR (`/ta/periods/...`): xem cần `ta.timecard.view`, cập nhật đơn vị / gửi duyệt lại cần
 * `ta.period.manage`. Hộp duyệt (`/me/ta/timecard-approvals`): chỉ cần đăng nhập — máy chủ chỉ cho người được giao hoặc người
 * có `ta.timecard.approve` tại pháp nhân của kỳ.
 */
export const taPeriodApprovalService = {
  listByPeriod: (periodId: string) => apiClient.get<TaPeriodApproval[]>(`${PERIODS}/${periodId}/approvals`),
  sync: (periodId: string) => apiClient.post<TaPeriodApprovalSyncResult>(`${PERIODS}/${periodId}/approvals/sync`, {}),
  resubmit: (id: string, rowVersionBase64: string) => apiClient.post<void>(`${PERIODS}/approvals/${id}/resubmit`, { rowVersionBase64 }),
  inbox: () => apiClient.get<TaPeriodApproval[]>(MINE),
  getById: (id: string) => apiClient.get<TaPeriodApproval>(`${MINE}/${id}`),
  employees: (id: string) => apiClient.get<TaPeriodApprovalEmployee[]>(`${MINE}/${id}/employees`),
  approve: (id: string, payload: TaPeriodApprovalDecisionPayload) => apiClient.post<void>(`${MINE}/${id}/approve`, payload),
  reject: (id: string, payload: TaPeriodApprovalDecisionPayload) => apiClient.post<void>(`${MINE}/${id}/reject`, payload),
};
