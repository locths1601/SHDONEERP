import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { crmMigrationService } from './migrationService';
import { PIPELINE_KEYS } from './pipelineHooks';
import { OPPORTUNITY_KEYS } from './opportunityHooks';
import { VIEW_KEYS } from './viewHooks';
import type { CrmPipelineMigrationRequest } from './migrationTypes';

/** Đặt dưới PIPELINE_KEYS.all để mọi invalidate pipeline (xuất bản phiên bản mới…) cũng làm mới danh sách nguồn. */
export const MIGRATION_KEYS = {
  sources: (pipelineId: string | null | undefined) => [...PIPELINE_KEYS.all, 'migrations', pipelineId] as const,
};

const noRetryOn4xx = (count: number, err: unknown) => {
  const s = (err as { status?: number })?.status;
  return !(s && s >= 400 && s < 500) && count < 1;
};

export const usePipelineMigrationSources = (pipelineId: string | null | undefined, enabled = true) =>
  useQuery({
    queryKey: MIGRATION_KEYS.sources(pipelineId),
    queryFn: () => crmMigrationService.getSources(pipelineId as string),
    enabled: Boolean(pipelineId) && enabled,
    staleTime: 60 * 1000,
    retry: noRetryOn4xx,
  });

/** Chạy thử: không đổi dữ liệu → không invalidate. Lỗi do drawer hiển thị. */
export const usePipelineMigrationDryRun = () =>
  useMutation({
    mutationFn: ({ pipelineId, payload }: { pipelineId: string; payload: CrmPipelineMigrationRequest }) => crmMigrationService.run(pipelineId, { ...payload, dryRun: true }),
  });

/** Chạy thật: làm mới danh sách pipeline, board / list / chi tiết cơ hội. Lỗi (422 / 403) do drawer hiển thị. */
export const useExecutePipelineMigration = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ pipelineId, payload }: { pipelineId: string; payload: CrmPipelineMigrationRequest }) => crmMigrationService.run(pipelineId, { ...payload, dryRun: false }),
    onSuccess: (res) => {
      if (res.failed > 0) toast.warning(`Đã chuyển ${res.migrated}/${res.totalOpen} cơ hội sang v${res.toVersionNo}`, { description: `${res.failed} cơ hội lỗi — xem chi tiết trong ngăn kéo.` });
      else toast.success(`Đã chuyển ${res.migrated} cơ hội từ v${res.fromVersionNo} sang v${res.toVersionNo}`);
      void qc.invalidateQueries({ queryKey: PIPELINE_KEYS.all });
      void qc.invalidateQueries({ queryKey: PIPELINE_KEYS.versions });
      // ['crm','opportunities'] bao gồm board, list, board-pipelines, chi tiết cơ hội.
      void qc.invalidateQueries({ queryKey: OPPORTUNITY_KEYS.all });
      void qc.invalidateQueries({ queryKey: VIEW_KEYS.boardAll });
      void qc.invalidateQueries({ queryKey: VIEW_KEYS.listAll });
      void qc.invalidateQueries({ queryKey: VIEW_KEYS.boardPipelines });
    },
  });
};
