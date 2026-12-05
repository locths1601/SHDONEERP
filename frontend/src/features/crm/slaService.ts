import { apiClient } from '@/lib/apiClient';
import type {
  CrmAssignmentPoolDto,
  CrmLeadSlaDto,
  CrmSlaPolicyDto,
  CrmSlaViolationQuery,
  CrmSlaViolationRowDto,
  SaveCrmAssignmentPoolRequest,
} from './slaTypes';

const BASE = '/crm';

/** FEAT-15 (B2) — SLA lead, chính sách, nhóm phân bổ, báo cáo vi phạm. */
export const crmSlaService = {
  getLeadSla: (leadId: string) => apiClient.get<CrmLeadSlaDto>(`${BASE}/leads/${leadId}/sla`),
  getPolicies: () => apiClient.get<CrmSlaPolicyDto[]>(`${BASE}/sla/policies`),
  savePolicy: (payload: CrmSlaPolicyDto) => apiClient.put<unknown>(`${BASE}/sla/policies`, payload),
  getPools: (businessUnitId?: string | null) =>
    apiClient.get<CrmAssignmentPoolDto[]>(`${BASE}/sla/pools`, businessUnitId ? { businessUnitId } : undefined),
  getPool: (id: string) => apiClient.get<CrmAssignmentPoolDto>(`${BASE}/sla/pools/${id}`),
  createPool: (payload: SaveCrmAssignmentPoolRequest) => apiClient.post<CrmAssignmentPoolDto>(`${BASE}/sla/pools`, payload),
  updatePool: (id: string, payload: SaveCrmAssignmentPoolRequest) => apiClient.put<CrmAssignmentPoolDto>(`${BASE}/sla/pools/${id}`, payload),
  getViolations: (q: CrmSlaViolationQuery) => {
    const params: Record<string, string> = {};
    if (q.businessUnitId) params.businessUnitId = q.businessUnitId;
    if (q.fromDate) params.fromDate = q.fromDate;
    if (q.toDate) params.toDate = q.toDate;
    return apiClient.get<CrmSlaViolationRowDto[]>(`${BASE}/sla/violations`, params);
  },
};
