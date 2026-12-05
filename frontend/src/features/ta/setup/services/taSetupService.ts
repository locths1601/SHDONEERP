import { apiClient } from '@/lib/apiClient';
import type {
  SaveTaLegalEntitySettingRequest,
  TaCatalogItemMap,
  TaCatalogKey,
  TaLegalEntitySetting,
  TaSetupListFilter,
  TaShiftSimulationRequest,
  TaShiftSimulationResult,
} from '../types';

const BASE_URL = '/ta/setup';

export const taSetupService = {
  list: <K extends TaCatalogKey>(catalog: K, filter: TaSetupListFilter) =>
    apiClient.get<TaCatalogItemMap[K][]>(`${BASE_URL}/${catalog}`, {
      legalEntityId: filter.legalEntityId || undefined,
      includeInactive: filter.includeInactive,
      searchTerm: filter.searchTerm || undefined,
    }),

  create: (catalog: TaCatalogKey, payload: Record<string, unknown>) =>
    apiClient.post<{ id: string }>(`${BASE_URL}/${catalog}`, payload),

  update: (catalog: TaCatalogKey, id: string, payload: Record<string, unknown>) =>
    apiClient.put<void>(`${BASE_URL}/${catalog}/${id}`, payload),

  changeStatus: (catalog: TaCatalogKey, id: string, activate: boolean, rowVersionBase64: string | null) =>
    apiClient.post<void>(`${BASE_URL}/${catalog}/${id}/${activate ? 'activate' : 'deactivate'}`, {
      rowVersionBase64: rowVersionBase64 ?? '',
    }),

  listLegalEntitySettings: () => apiClient.get<TaLegalEntitySetting[]>(`${BASE_URL}/legal-entity-settings`),

  saveLegalEntitySetting: (legalEntityId: string, payload: SaveTaLegalEntitySettingRequest) =>
    apiClient.put<void>(`${BASE_URL}/legal-entity-settings/${legalEntityId}`, payload),

  /** Giả lập một ngày trên ca đã lưu (POST nhưng không ghi gì — thân yêu cầu là danh sách). */
  simulateShift: (shiftId: string, body: TaShiftSimulationRequest) =>
    apiClient.post<TaShiftSimulationResult>(`${BASE_URL}/shifts/${shiftId}/simulate`, body),
};
