import { apiClient } from '@/lib/apiClient';
import type {
  DuplicateCheckRequest,
  DuplicateCheckResponse,
  PartyDuplicateRule,
  SavePartyDuplicateRuleRequest,
} from './types';

const BASE_URL = '/party';

export const partyDuplicateService = {
  check: (request: DuplicateCheckRequest) =>
    apiClient.post<DuplicateCheckResponse>(`${BASE_URL}/duplicate-check`, request),

  listRules: () => apiClient.get<PartyDuplicateRule[]>(`${BASE_URL}/duplicate-rules`),

  createRule: (payload: SavePartyDuplicateRuleRequest) =>
    apiClient.post<{ id: string }>(`${BASE_URL}/duplicate-rules`, payload),

  updateRule: (id: string, payload: SavePartyDuplicateRuleRequest) =>
    apiClient.put<void>(`${BASE_URL}/duplicate-rules/${id}`, payload),

  setOverride: (id: string, legalEntityId: string, action: 'Block' | 'Warn' | null, rowVersionBase64?: string | null) =>
    apiClient.put<void>(`${BASE_URL}/duplicate-rules/${id}/override`, { legalEntityId, action, rowVersionBase64 }),
};
