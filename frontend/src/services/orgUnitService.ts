import { apiClient } from '../lib/apiClient';
import {
  OrgUnitTreeItem,
  OrgUnitDetailItem,
  OrgUnitLookupItem,
  CreateOrgUnitRequest,
  UpdateOrgUnitRequest,
  MoveOrgUnitRequest,
} from '../types/organization';

const BASE_URL = '/organization/units';

export const orgUnitService = {
  getTree: (legalEntityId?: string, includeInactive = false) => {
    return apiClient.get<OrgUnitTreeItem[]>(`${BASE_URL}/tree`, {
      legalEntityId: legalEntityId || undefined,
      includeInactive,
    });
  },

  getLookup: (legalEntityId?: string, onlyActive = true) => {
    return apiClient.get<OrgUnitLookupItem[]>(`${BASE_URL}/lookup`, {
      legalEntityId: legalEntityId || undefined,
      onlyActive,
    });
  },

  getById: (id: string) => {
    return apiClient.get<OrgUnitDetailItem>(`${BASE_URL}/${id}`);
  },

  create: (data: CreateOrgUnitRequest) => {
    return apiClient.post<{ id: string }>(BASE_URL, data);
  },

  update: (id: string, data: UpdateOrgUnitRequest) => {
    return apiClient.put<void>(`${BASE_URL}/${id}`, data);
  },

  move: (id: string, data: MoveOrgUnitRequest) => {
    return apiClient.post<void>(`${BASE_URL}/${id}/move`, data);
  },

  delete: (id: string) => {
    return apiClient.delete<void>(`${BASE_URL}/${id}`);
  },
};
