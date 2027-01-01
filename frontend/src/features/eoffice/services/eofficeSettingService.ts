import { apiClient } from '@/lib/apiClient';
import type { EOfficeLegalEntitySetting, SaveEOfficeLegalEntitySettingRequest } from '../types';

const BASE_URL = '/eoffice/settings';

export const eofficeSettingService = {
  listLegalEntitySettings: () => apiClient.get<EOfficeLegalEntitySetting[]>(`${BASE_URL}/legal-entities`),

  saveLegalEntitySetting: (legalEntityId: string, payload: SaveEOfficeLegalEntitySettingRequest) =>
    apiClient.put<void>(`${BASE_URL}/legal-entities/${legalEntityId}`, payload),
};
