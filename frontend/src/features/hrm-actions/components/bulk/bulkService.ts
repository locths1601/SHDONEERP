/**
 * Service + hook cho kịch bản và bản nháp đợt biến động hàng loạt (HRM_BULK_ACTION_P0_SPEC §1, §3).
 * API mới có thể chưa chạy (bản API cũ trả 404 thân rỗng) → hook trả `unavailable` để UI tự lùi (fallback),
 * không chặn người dùng.
 */
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/apiClient';
import type { BulkHrActionPreviewRequest } from '../../api';
import {
  FALLBACK_BULK_SCENARIOS,
  isEndpointMissing,
  type BulkScenario,
  type BulkWizardForm,
  type StepId,
} from './bulkModel';

export interface BulkDraftSummary {
  id: string;
  title: string;
  decisionTypeId?: string | null;
  decisionTypeName?: string | null;
  systemAction?: string | null;
  step: number;
  rowCount: number;
  updatedAtUtc: string;
}

export interface BulkDraft extends Omit<BulkDraftSummary, 'decisionTypeName'> {
  payloadJson: string;
  /** byte[] serialize thành base64. */
  rowVersion: string;
}

export interface SaveBulkDraftBody {
  title: string;
  decisionTypeId?: string | null;
  systemAction?: string | null;
  step: number;
  rowCount: number;
  payloadJson: string;
}

/** Nội dung `payloadJson` do FE quản lý. */
export interface BulkDraftPayload {
  version: 1;
  request: BulkHrActionPreviewRequest;
  ui: { form: BulkWizardForm; step: StepId; peopleTab?: string };
}

const BASE = '/hrm/actions/bulk';

export const bulkDraftService = {
  scenarios: () => apiClient.get<BulkScenario[]>(`${BASE}/scenarios`),
  listMine: () => apiClient.get<BulkDraftSummary[]>(`${BASE}/drafts`),
  get: (id: string) => apiClient.get<BulkDraft>(`${BASE}/drafts/${id}`),
  create: (body: SaveBulkDraftBody) => apiClient.post<BulkDraft>(`${BASE}/drafts`, body),
  update: (id: string, body: SaveBulkDraftBody & { rowVersion: string }) => apiClient.put<BulkDraft>(`${BASE}/drafts/${id}`, body),
  /** DELETE trả 204 không thân → apiClient ném SyntaxError khi đọc JSON: coi là thành công. */
  remove: async (id: string) => {
    try {
      await apiClient.delete<void>(`${BASE}/drafts/${id}`);
    } catch (err) {
      const e = err as { status?: number; name?: string };
      if (e.status === undefined && e.name === 'SyntaxError') return;
      throw err;
    }
  },
};

export const BULK_DRAFTS_KEY = ['hrm-actions', 'bulk-drafts'] as const;

/** Kịch bản từ backend; API cũ → bảng dự phòng cục bộ. */
export function useBulkScenarios(enabled: boolean) {
  const q = useQuery({
    queryKey: ['hrm-actions', 'bulk-scenarios'],
    queryFn: async (): Promise<{ items: BulkScenario[]; fromFallback: boolean }> => {
      try {
        const items = await bulkDraftService.scenarios();
        return items?.length ? { items, fromFallback: false } : { items: FALLBACK_BULK_SCENARIOS, fromFallback: true };
      } catch (err) {
        if (isEndpointMissing(err)) return { items: FALLBACK_BULK_SCENARIOS, fromFallback: true };
        throw err;
      }
    },
    enabled,
    staleTime: 10 * 60_000,
    retry: false,
  });
  return {
    scenarios: q.data?.items ?? (q.isError ? FALLBACK_BULK_SCENARIOS : []),
    fromFallback: q.data?.fromFallback ?? q.isError,
    isLoading: q.isLoading,
  };
}

/** Nháp của tôi; `unavailable` = API nháp chưa có (bản cũ) → ẩn tính năng nháp, không báo lỗi chặn. */
export function useMyBulkDrafts(enabled: boolean) {
  const q = useQuery({
    queryKey: BULK_DRAFTS_KEY,
    queryFn: async (): Promise<{ items: BulkDraftSummary[]; unavailable: boolean }> => {
      try {
        return { items: (await bulkDraftService.listMine()) ?? [], unavailable: false };
      } catch (err) {
        if (isEndpointMissing(err)) return { items: [], unavailable: true };
        throw err;
      }
    },
    enabled,
    staleTime: 0,
    retry: false,
  });
  return {
    drafts: q.data?.items ?? [],
    unavailable: q.data?.unavailable ?? false,
    isLoading: q.isLoading,
    isError: q.isError,
    error: q.error,
    refetch: q.refetch,
  };
}

export function parseDraftPayload(json: string): BulkDraftPayload | null {
  try {
    const p = JSON.parse(json) as BulkDraftPayload;
    if (p && p.version === 1 && p.ui?.form) return p;
  } catch {
    /* nháp hỏng → bỏ qua */
  }
  return null;
}
