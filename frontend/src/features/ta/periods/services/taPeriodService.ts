import { apiClient } from '@/lib/apiClient';
import type { PagedData } from '@/types/api';
import type { CreateTaPeriodPayload, TaPeriod, TaPeriodCreated, TaPeriodProposal, TaPeriodQuery, TransitionTaPeriodPayload } from '../types';

const URL = '/ta/periods';

/**
 * Kỳ công. Đọc cần `ta.timecard.view`; kỳ đề xuất, tạo kỳ và chuyển trạng thái cần `ta.period.manage`
 * (máy chủ kiểm lại theo pháp nhân).
 */
export const taPeriodService = {
  list: (q: TaPeriodQuery) => apiClient.get<PagedData<TaPeriod>>(URL, { ...q }),
  getById: (id: string) => apiClient.get<TaPeriod>(`${URL}/${id}`),
  proposal: (legalEntityId: string) => apiClient.get<TaPeriodProposal>(`${URL}/proposal`, { legalEntityId }),
  create: (payload: CreateTaPeriodPayload) => apiClient.post<TaPeriodCreated>(URL, payload),
  transition: (id: string, payload: TransitionTaPeriodPayload) => apiClient.post<void>(`${URL}/${id}/transition`, payload),
};
