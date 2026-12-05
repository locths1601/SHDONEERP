import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CRM_KEYS, toastCrmError } from './hooks';
import { crmTimelineService } from './timelineService';
import { nextTimelineCursor } from './timelineHelpers';
import type { CrmTimelineTarget } from './timelineTypes';

export const TIMELINE_PAGE_SIZE = 30;

/**
 * Khóa dòng thời gian nằm dưới CRM_KEYS.leads → mọi mutation lead hiện có (giao, đổi trạng thái, ghi nhật ký, sửa) tự làm mới
 * dòng thời gian mà không cần sửa từng hook.
 */
export const TIMELINE_KEYS = {
  all: [...CRM_KEYS.leads, 'timeline'] as const,
  list: (target: CrmTimelineTarget, types?: string) =>
    [...CRM_KEYS.leads, 'timeline', target.opportunityId ? `opp:${target.opportunityId}` : `lead:${target.leadId ?? ''}`, types ?? 'all'] as const,
};

const noRetryOn4xx = (count: number, err: unknown) => {
  const s = (err as { status?: number })?.status;
  return !(s && s >= 400 && s < 500) && count < 1;
};

export const useCrmTimeline = (target: CrmTimelineTarget, types?: string, pageSize = TIMELINE_PAGE_SIZE) =>
  useInfiniteQuery({
    queryKey: TIMELINE_KEYS.list(target, types),
    queryFn: ({ pageParam }) => crmTimelineService.get(target, { types, before: pageParam ?? undefined, pageSize }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => nextTimelineCursor(last) ?? null,
    enabled: Boolean(target.leadId || target.opportunityId),
    retry: noRetryOn4xx,
    staleTime: 15_000,
  });

/** Ghi chú nội bộ / hẹn gọi lại (kênh Note). Làm mới lead + dòng thời gian (cùng gốc CRM_KEYS.leads). */
export const useAddTimelineNote = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ leadId, notes, followUpDateUtc }: { leadId: string; notes: string; followUpDateUtc?: string | null }) =>
      crmTimelineService.addNote(leadId, { channel: 'Note', callOutcome: 'Note', notes, followUpDateUtc: followUpDateUtc ?? null, durationSeconds: null }),
    onSuccess: (_d, v) => {
      toast.success(v.followUpDateUtc ? 'Đã đặt hẹn gọi lại' : 'Đã lưu ghi chú');
      void qc.invalidateQueries({ queryKey: CRM_KEYS.leads });
    },
    onError: (err) => toastCrmError(err, 'Không lưu được ghi chú.', qc, CRM_KEYS.leads),
  });
};
