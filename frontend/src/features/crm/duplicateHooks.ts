import { useEffect, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { crmDuplicateService } from './duplicateService';
import { buildDuplicateCheckRequest } from './duplicateHelpers';
import { CRM_KEYS } from './hooks';
import { OPPORTUNITY_KEYS } from './opportunityHooks';
import type { CrmLeadMergeRequest } from './duplicateTypes';

/**
 * byLead đặt dưới CRM_KEYS.leads để mọi invalidate lead cũng làm mới gợi ý trùng. Bản so sánh hợp nhất cố ý
 * nằm ngoài — tránh gọi lại preview cho lead vừa bị hợp nhất (đã ẩn) ngay khi invalidate sau hợp nhất.
 */
export const CRM_DUPLICATE_KEYS = {
  check: ['crm', 'lead-duplicate-check'] as const,
  byLead: (leadId: string | null | undefined) => [...CRM_KEYS.leads, 'duplicates', leadId] as const,
  mergePreview: (leadIds: string[], survivorId: string | null) => ['crm', 'lead-merge-preview', [...leadIds].sort().join(','), survivorId] as const,
};

export const DUPLICATE_CHECK_DEBOUNCE_MS = 400;

/**
 * Kiểm tra trùng khi tạo lead (FEAT-34): tự chạy ~0,4 giây sau khi ngừng gõ SĐT / email hoặc đổi khối,
 * chỉ khi SĐT hợp lệ hoặc email đúng dạng. Giữ kết quả trước trong lúc gọi lại để panel không nháy.
 */
export const useLeadDuplicateCheck = (
  input: { businessUnitId?: string | null; phone?: string | null; email?: string | null; excludeLeadId?: string | null },
  enabled = true
) => {
  const request = buildDuplicateCheckRequest(input);
  const serialized = request ? JSON.stringify(request) : '';
  const [debounced, setDebounced] = useState(serialized);

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(serialized), DUPLICATE_CHECK_DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [serialized]);

  const active = enabled && Boolean(debounced);
  const query = useQuery({
    queryKey: [...CRM_DUPLICATE_KEYS.check, debounced],
    queryFn: () => crmDuplicateService.checkLead(JSON.parse(debounced)),
    enabled: active,
    placeholderData: keepPreviousData,
    staleTime: 15 * 1000,
    retry: false,
  });

  return {
    ...query,
    data: active && serialized ? query.data : undefined,
    /** Đang chờ ngừng gõ hoặc đang gọi API. */
    isChecking: enabled && Boolean(serialized) && (serialized !== debounced || query.isFetching),
  };
};

/** Gợi ý trùng / liên kết của một lead (thẻ "Trùng lặp & liên kết"). */
export const useLeadDuplicates = (leadId: string | null | undefined) =>
  useQuery({
    queryKey: CRM_DUPLICATE_KEYS.byLead(leadId),
    queryFn: () => crmDuplicateService.getLeadDuplicates(leadId as string),
    enabled: Boolean(leadId),
    staleTime: 30 * 1000,
    retry: false,
  });

/** Bản so sánh hợp nhất; đổi lead giữ lại → gọi lại với survivorId (lỗi chặn có thể đổi). */
export const useLeadMergePreview = (leadIds: string[], survivorId: string | null, enabled: boolean) =>
  useQuery({
    queryKey: CRM_DUPLICATE_KEYS.mergePreview(leadIds, survivorId),
    queryFn: () => crmDuplicateService.previewMerge({ leadIds, survivorId }),
    enabled: enabled && leadIds.length >= 2 && leadIds.length <= 3,
    placeholderData: keepPreviousData,
    retry: false,
  });

/** Hợp nhất lead. Lỗi (403 / 422 / 409) do dialog hiển thị ngay trong form — hook không toast lỗi. */
export const useMergeLeads = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CrmLeadMergeRequest) => crmDuplicateService.merge(payload),
    onSuccess: (res) => {
      const merged = res?.mergedCodes?.length ? res.mergedCodes.join(', ') : 'các lead đã chọn';
      toast.success(`Đã hợp nhất ${merged} vào ${res?.survivorCode ?? 'lead giữ lại'}`, {
        description: `Chuyển ${res?.movedTouchpoints ?? 0} touchpoint, ${res?.movedConsultationLogs ?? 0} nhật ký tư vấn, ${res?.movedOpportunities ?? 0} cơ hội.`,
      });
      void qc.invalidateQueries({ queryKey: CRM_KEYS.leads });
      void qc.invalidateQueries({ queryKey: OPPORTUNITY_KEYS.all });    },
  });
};
