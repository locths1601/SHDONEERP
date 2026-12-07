import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/apiClient';

/** Khớp `HomeOverviewDto` (backend `Modules/MyWork/HomeOverviewService.cs`, SP migration 0186). */
export interface HomeCountItem {
  label: string;
  count: number;
  sortOrder: number;
}

export interface HrHeadcountOverview {
  summary: {
    total: number;
    maleCount: number;
    femaleCount: number;
    otherGenderCount: number;
    unknownGenderCount: number;
    activeCount: number;
    probationCount: number;
    onLeaveCount: number;
    joinedThisMonthCount: number;
    averageAge: number | null;
  };
  byDepartment: HomeCountItem[];
  byAgeBand: HomeCountItem[];
  trend: { monthStart: string; hiredCount: number; leftCount: number }[];
}

export type CrmLeadStatus = 'New' | 'Assigned' | 'Contacted' | 'Qualified' | 'Recycled' | 'Converted' | 'Lost' | 'Disqualified';

export interface CrmOverview {
  summary: {
    openLeadCount: number;
    newLeadsThisMonth: number;
    newLeadsPrevMonth: number;
    myOpenLeadCount: number;
    openOpportunityCount: number;
    openPipelineValue: number;
    wonThisMonth: number;
    lostThisMonth: number;
    winRate90Days: number | null;
  };
  leadsByStatus: { status: CrmLeadStatus; count: number; sortOrder: number }[];
  trend: { monthStart: string; newLeadCount: number; wonCount: number }[];
}

/** Khối nào null = người dùng không có quyền xem phân hệ đó (giao diện ẩn khối). */
export interface HomeOverview {
  hr: HrHeadcountOverview | null;
  crm: CrmOverview | null;
}

export const homeOverviewService = {
  get: () => apiClient.get<HomeOverview>('/me/home-overview'),
};

export const HOME_OVERVIEW_QUERY_KEY = ['home', 'overview'] as const;

export const useHomeOverview = () =>
  useQuery({
    queryKey: HOME_OVERVIEW_QUERY_KEY,
    queryFn: homeOverviewService.get,
    staleTime: 5 * 60_000,
  });
