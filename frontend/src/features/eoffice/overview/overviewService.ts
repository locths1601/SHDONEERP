import { apiClient } from '@/lib/apiClient';
import type { EOfficeOverviewCounts } from './types';

export const overviewService = {
  getCounts: () => apiClient.get<EOfficeOverviewCounts>('/eoffice/overview/counts'),
};
