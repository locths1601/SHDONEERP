import { apiClient } from '@/lib/apiClient';
import type { HrmSetupCatalogKey, HrmSetupItem, HrmSetupListFilter } from '../types';

const BASE_URL = '/hrm/setup';

export const hrmSetupService = {
  list: (catalog: HrmSetupCatalogKey, filter: HrmSetupListFilter, extra?: Record<string, string | undefined>) =>
    apiClient.get<HrmSetupItem[]>(`${BASE_URL}/${catalog}`, {
      legalEntityId: filter.legalEntityId || undefined,
      includeInactive: filter.includeInactive,
      searchTerm: filter.searchTerm || undefined,
      ...extra,
    }),

  create: (catalog: HrmSetupCatalogKey, payload: Record<string, unknown>) =>
    apiClient.post<{ id: string }>(`${BASE_URL}/${catalog}`, payload),

  update: (catalog: HrmSetupCatalogKey, id: string, payload: Record<string, unknown>) =>
    apiClient.put<void>(`${BASE_URL}/${catalog}/${id}`, payload),

  changeStatus: (catalog: HrmSetupCatalogKey, id: string, activate: boolean, rowVersionBase64: string | null) =>
    apiClient.post<void>(`${BASE_URL}/${catalog}/${id}/${activate ? 'activate' : 'deactivate'}`, {
      rowVersionBase64: rowVersionBase64 ?? '',
    }),
};
