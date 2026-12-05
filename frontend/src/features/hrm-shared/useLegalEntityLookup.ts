import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/apiClient';

export interface LegalEntityOption { id: string; name: string }

/** Danh sách pháp nhân người dùng xem được (bộ lọc của các màn HRM) — một truy vấn dùng chung, cache 5 phút. */
export const useLegalEntityLookup = () =>
  useQuery({
    queryKey: ['lookup-legal-entities'],
    queryFn: async () => (await apiClient.get<LegalEntityOption[]>('/organization/legal-entities/lookup')) || [],
    staleTime: 5 * 60_000,
  });
