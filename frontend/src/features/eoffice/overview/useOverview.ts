import { useQuery } from '@tanstack/react-query';
import { overviewService } from './overviewService';

export const OVERVIEW_KEYS = { counts: ['eoffice', 'overview', 'counts'] as const };

const noRetryOn4xx = (count: number, err: unknown) => {
  const s = (err as { status?: number })?.status;
  return !(s !== undefined && s >= 400 && s < 500) && count < 1;
};

export const useEOfficeOverviewCounts = () =>
  useQuery({ queryKey: OVERVIEW_KEYS.counts, queryFn: overviewService.getCounts, staleTime: 30_000, retry: noRetryOn4xx });
