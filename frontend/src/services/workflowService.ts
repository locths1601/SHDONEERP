import { apiClient } from '../lib/apiClient';
import { PagedData } from '../types/api';

/** Khớp `WorkflowInstanceDto` (GET /api/v1/workflows/instances). */
export interface WorkflowInstanceItem {
  id: string;
  workflowCode: string;
  workflowName: string;
  legalEntityCode?: string | null;
  legalEntityName?: string | null;
  entityType: string;
  entityId: string;
  currentState: string;
  currentStateName?: string | null;
  /** Pending | Approved | Rejected | Cancelled */
  status: string;
  requesterName?: string | null;
  assignedGroupName?: string | null;
  assignedUserName?: string | null;
  startedAtUtc: string;
  completedAtUtc?: string | null;
}

export interface WorkflowInstanceFilter {
  page?: number;
  pageSize?: number;
  workflowCode?: string;
  legalEntityId?: string;
  entityType?: string;
  status?: string;
}

export const workflowService = {
  getInstances: (query: WorkflowInstanceFilter) =>
    apiClient.get<PagedData<WorkflowInstanceItem>>('/workflows/instances', query),
};
