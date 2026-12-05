import { apiClient } from '@/lib/apiClient';
import type { PagedData } from '@/types/api';
import type { SaveTaApprovalLevelRulePayload, TaApprovalLevelRule, TaApprovalLevelRuleQuery } from '../types';

const URL = '/ta/approval-levels';

/** Cấp duyệt bổ sung theo điều kiện (T29). Xem: ta.setup.view; thêm / sửa / xóa: ta.setup.manage tại pháp nhân của quy tắc. */
export const taApprovalLevelService = {
  list: (q: TaApprovalLevelRuleQuery) => apiClient.get<PagedData<TaApprovalLevelRule>>(URL, { ...q }),
  create: (payload: SaveTaApprovalLevelRulePayload) => apiClient.post<string>(URL, payload),
  update: (id: string, payload: SaveTaApprovalLevelRulePayload) => apiClient.put<void>(`${URL}/${id}`, payload),
  /** Phiên bản dòng đi ở query `rowVersion` (DELETE không có thân). */
  remove: (id: string, rowVersionBase64: string | null) =>
    apiClient.delete<void>(rowVersionBase64 ? `${URL}/${id}?rowVersion=${encodeURIComponent(rowVersionBase64)}` : `${URL}/${id}`),
};
