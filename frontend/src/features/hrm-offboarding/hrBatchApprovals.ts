import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/apiClient';

/**
 * Hộp "Chờ tôi duyệt" → tab "Đợt biến động" (spec HRM_BULK_ACTION_P0 §4).
 * `GET /hrm/actions/batches?status=…&awaitingMyApproval=true` — API mới chỉ trả đợt người gọi duyệt được và thêm `canApprove`.
 * API cũ bỏ qua `awaitingMyApproval` và không có `canApprove` → FE lọc theo `canApprove` khi có, nếu không thì hiện mọi đợt chờ duyệt
 * kèm ghi chú (`scopeUnknown`). Duyệt / từ chối vẫn ở `BatchDetailDrawer` (endpoint `batches/{id}/approve|reject`).
 */
export interface PendingBatchRow {
  id: string;
  batchCode: string;
  title: string;
  legalEntityName: string;
  decisionTypeName: string;
  systemAction: string;
  effectiveDate: string;
  status: string;
  totalRequested: number;
  estimatedPayrollDelta?: number | null;
  createdByUserId?: string | null;
  createdByName?: string | null;
  createdAtUtc: string;
  /** Chỉ có ở API mới. */
  canApprove?: boolean;
}

interface Paged<T> { items: T[]; totalItems: number }

/**
 * Trạng thái "chờ duyệt" của đợt. CSDL hiện lưu `Submitted` (CK_Hrm_HrActionBatches_Status); spec §4 ghi `PendingApproval`.
 * Gửi `Submitted` để chạy đúng với cả API cũ lẫn mới (API mới coi `PendingApproval` là bí danh nếu có).
 */
export const PENDING_BATCH_STATUS = 'Submitted';

export interface PendingBatchesResult {
  rows: PendingBatchRow[];
  /** API cũ: không biết đợt nào bạn thực sự được duyệt (không có `canApprove`). */
  scopeUnknown: boolean;
}

/** Lọc phía FE khi API bỏ qua `awaitingMyApproval`. Tách riêng để kiểm thử. */
export const selectAwaitingMyApproval = (items: PendingBatchRow[]): PendingBatchesResult => {
  const hasFlag = items.some((i) => typeof i.canApprove === 'boolean');
  if (hasFlag) return { rows: items.filter((i) => i.canApprove === true), scopeUnknown: false };
  return { rows: items, scopeUnknown: items.length > 0 };
};

export const PENDING_BATCHES_QUERY_KEY = ['hrm-batches', 'awaiting-my-approval'] as const;

/** Query key bắt đầu bằng `hrm-batches` → tự tải lại khi `useBatchDecision` duyệt / trả lại xong. */
export const usePendingHrBatches = (enabled = true) =>
  useQuery({
    queryKey: PENDING_BATCHES_QUERY_KEY,
    enabled,
    queryFn: async () => {
      const res = await apiClient.get<Paged<PendingBatchRow>>('/hrm/actions/batches', {
        status: PENDING_BATCH_STATUS,
        awaitingMyApproval: true,
        page: 1,
        pageSize: 100,
      });
      return selectAwaitingMyApproval(res?.items ?? []);
    },
  });
