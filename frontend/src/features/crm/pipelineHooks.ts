import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { crmService } from './service';
import { crmErrorMessage } from './crmHelpers';
import { pipelineErrorMessage } from './pipelineHelpers';
import type { CreateCrmPipelineRequest, CrmPipelineVersionActionRequest, SaveCrmPipelineVersionRequest, UpdateCrmPipelineRequest } from './types';

export const PIPELINE_KEYS = {
  all: ['crm', 'pipelines'] as const,
  templates: ['crm', 'pipeline-templates'] as const,
  versions: ['crm', 'pipeline-versions'] as const,
  diff: ['crm', 'pipeline-diff'] as const,
};

/** Toast lỗi pipeline: ưu tiên thông điệp đặc thù (CRM_PIPELINE_*), rồi crmErrorMessage. */
export const toastPipelineError = (err: unknown, fallback: string) => {
  const e = (err ?? {}) as { traceId?: string };
  toast.error(pipelineErrorMessage(err) ?? crmErrorMessage(err, fallback), e.traceId ? { description: `Mã tra cứu: ${e.traceId}` } : undefined);
};

export const useCrmPipelineTemplates = (enabled = true) =>
  useQuery({ queryKey: PIPELINE_KEYS.templates, queryFn: () => crmService.getPipelineTemplates(), staleTime: 1000 * 60 * 30, enabled });

export const useCrmPipelines = (params?: { businessUnitId?: string; status?: string }) =>
  useQuery({ queryKey: [...PIPELINE_KEYS.all, 'list', params ?? {}], queryFn: () => crmService.getPipelines(params) });

export const useCrmPipeline = (id: string | null | undefined) =>
  useQuery({ queryKey: [...PIPELINE_KEYS.all, 'detail', id], queryFn: () => crmService.getPipeline(id as string), enabled: Boolean(id) });

export const useCrmPipelineVersion = (versionId: string | null | undefined) =>
  useQuery({
    queryKey: [...PIPELINE_KEYS.versions, versionId],
    queryFn: () => crmService.getPipelineVersion(versionId as string),
    enabled: Boolean(versionId),
    // Tài liệu đang sửa: không tự refetch khi focus cửa sổ để không làm "nhảy" form.
    refetchOnWindowFocus: false,
  });

export const useCrmPipelineDiff = (versionId: string | null | undefined, againstVersionId: string | null | undefined, enabled: boolean) =>
  useQuery({
    queryKey: [...PIPELINE_KEYS.diff, versionId, againstVersionId ?? null],
    queryFn: () => crmService.getPipelineDiff(versionId as string, againstVersionId),
    enabled: Boolean(versionId) && enabled,
  });

/** Lỗi do caller xử lý (DUPLICATE_CODE hiển thị trong form). */
export const useSaveCrmPipeline = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, create, update }: { id?: string | null; create?: CreateCrmPipelineRequest; update?: UpdateCrmPipelineRequest }) =>
      id && update ? crmService.updatePipeline(id, update) : crmService.createPipeline(create as CreateCrmPipelineRequest),
    onSuccess: (_d, v) => {
      toast.success(v.id ? 'Đã cập nhật pipeline' : 'Đã tạo pipeline');
      void qc.invalidateQueries({ queryKey: PIPELINE_KEYS.all });
    },
  });
};

export const useCreatePipelineDraft = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (pipelineId: string) => crmService.createPipelineDraft(pipelineId),
    onSuccess: () => {
      toast.success('Đã tạo bản nháp mới từ phiên bản đang chạy');
      void qc.invalidateQueries({ queryKey: PIPELINE_KEYS.all });
    },
  });
};

/** Lưu nháp: caller xử lý CONCURRENCY_CONFLICT (banner tải lại) và lỗi khác (toast). */
export const useSavePipelineVersion = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ versionId, payload }: { versionId: string; payload: SaveCrmPipelineVersionRequest }) => crmService.savePipelineVersion(versionId, payload),
    onSuccess: (doc) => {
      qc.setQueryData([...PIPELINE_KEYS.versions, doc.versionId], doc);
      void qc.invalidateQueries({ queryKey: PIPELINE_KEYS.all });
      void qc.invalidateQueries({ queryKey: PIPELINE_KEYS.diff });
    },
  });
};

export const useValidatePipelineVersion = () =>
  useMutation({
    mutationFn: (versionId: string) => crmService.validatePipelineVersion(versionId),
    onError: (err) => toastPipelineError(err, 'Không kiểm tra được cấu hình.'),
  });

export const usePipelineVersionAction = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ versionId, action, payload }: { versionId: string; action: 'submit' | 'reject' | 'publish'; payload: CrmPipelineVersionActionRequest }) =>
      crmService.pipelineVersionAction(versionId, action, payload),
    onSuccess: (doc, v) => {
      toast.success(v.action === 'submit' ? 'Đã gửi duyệt' : v.action === 'publish' ? `Đã xuất bản phiên bản v${doc.versionNo}` : 'Đã từ chối — bản trở về Nháp');
      qc.setQueryData([...PIPELINE_KEYS.versions, doc.versionId], doc);
      void qc.invalidateQueries({ queryKey: PIPELINE_KEYS.all });
      void qc.invalidateQueries({ queryKey: PIPELINE_KEYS.versions });
    },
  });
};

export const useDiscardPipelineDraft = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (versionId: string) => crmService.discardPipelineDraft(versionId),
    onSuccess: (_d, versionId) => {
      toast.success('Đã xóa bản nháp');
      qc.removeQueries({ queryKey: [...PIPELINE_KEYS.versions, versionId] });
      void qc.invalidateQueries({ queryKey: PIPELINE_KEYS.all });
    },
    onError: (err) => toastPipelineError(err, 'Không xóa được bản nháp.'),
  });
};

/**
 * Bảo vệ thay đổi chưa lưu khi rời trang (app dùng BrowserRouter nên không có useBlocker):
 * - đóng tab / tải lại → hộp thoại beforeunload của trình duyệt;
 * - bấm link nội bộ (menu, breadcrumb) → chặn ở pha capture và gọi `onBlockedNavigation(href)` để trang hỏi xác nhận.
 * Giới hạn: nút Back của trình duyệt không chặn được.
 */
export const useUnsavedChangesGuard = (isDirty: boolean, onBlockedNavigation: (href: string) => void) => {
  const cb = useRef(onBlockedNavigation);
  cb.current = onBlockedNavigation;

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const href = `${url.pathname}${url.search}${url.hash}`;
      if (href === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;
      e.preventDefault();
      e.stopPropagation();
      cb.current(href);
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [isDirty]);
};
