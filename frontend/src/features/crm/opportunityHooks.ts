import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { crmOpportunityService } from './opportunityService';
import { opportunityErrorMessage } from './opportunityHelpers';
import { CRM_KEYS } from './hooks';
import type {
  ConvertCrmLeadRequest,
  CrmChecklistTemplateDto,
  CrmChecklistUpdateDto,
  CrmOpportunityDto,
  CrmPipelineSimulateRequest,
  CrmStageTransitionPreviewRequest,
  CrmStageTransitionRequest,
  SaveCrmChecklistTemplateRequest,
  UpdateCrmOpportunityRequest,
} from './opportunityTypes';

export const OPPORTUNITY_KEYS = {
  all: ['crm', 'opportunities'] as const,
  detail: (id: string | null | undefined) => ['crm', 'opportunities', 'detail', id] as const,
  byLead: (leadId: string | null | undefined) => ['crm', 'opportunities', 'by-lead', leadId] as const,
  preview: (id: string, rowVersion: string | null | undefined, toStageCode: string) => ['crm', 'opportunities', 'preview', id, rowVersion ?? '', toStageCode] as const,
  templates: ['crm', 'checklist-templates'] as const,
};

/**
 * Toast lỗi cơ hội với mã tra cứu. CRM_PARTY_DECISION_REQUIRED (chốt cần quyết định hồ sơ khách hàng)
 * → kèm nút "Mở Tạo hồ sơ khách hàng" khi caller truyền `onOpenRealize`.
 */
export const toastOpportunityError = (err: unknown, fallback: string, opts?: { onOpenRealize?: () => void }) => {
  const e = (err ?? {}) as { traceId?: string; code?: string };
  const description = e.traceId ? `Mã tra cứu: ${e.traceId}` : undefined;
  if (e.code === 'CRM_PARTY_DECISION_REQUIRED') {
    toast.error(opportunityErrorMessage(err, fallback), {
      description,
      duration: 10_000,
      action: opts?.onOpenRealize ? { label: 'Mở Tạo hồ sơ khách hàng', onClick: opts.onOpenRealize } : undefined,
    });
    return;
  }
  toast.error(opportunityErrorMessage(err, fallback), description ? { description } : undefined);
};

export const useCrmOpportunity = (id: string | null | undefined) =>
  useQuery({ queryKey: OPPORTUNITY_KEYS.detail(id), queryFn: () => crmOpportunityService.get(id as string), enabled: Boolean(id) });

export const useLeadOpportunities = (leadId: string | null | undefined, enabled = true) =>
  useQuery({
    queryKey: OPPORTUNITY_KEYS.byLead(leadId),
    queryFn: () => crmOpportunityService.getByLead(leadId as string),
    enabled: Boolean(leadId) && enabled,
    retry: (count, err) => (err as { status?: number })?.status !== 403 && count < 2,
  });

/** Ghi bản mới nhận từ server vào cache chi tiết + làm mới danh sách liên quan. */
const useApplyOpportunity = () => {
  const qc = useQueryClient();
  return (opp: CrmOpportunityDto) => {
    qc.setQueryData(OPPORTUNITY_KEYS.detail(opp.id), opp);
    void qc.invalidateQueries({ queryKey: OPPORTUNITY_KEYS.byLead(opp.leadId) });
  };
};

/** Lỗi do caller xử lý (409 hiện banner tải lại, lỗi khác toast). */
export const useConvertLead = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ leadId, payload }: { leadId: string; payload: ConvertCrmLeadRequest }) => crmOpportunityService.convertLead(leadId, payload),
    onSuccess: (opp) => {
      toast.success(`Đã tạo cơ hội ${opp?.opportunityCode ?? ''}`.trim());
      qc.setQueryData(OPPORTUNITY_KEYS.detail(opp.id), opp);
      void qc.invalidateQueries({ queryKey: CRM_KEYS.leads });
      void qc.invalidateQueries({ queryKey: OPPORTUNITY_KEYS.all });
    },
  });
};

/** Lỗi do caller xử lý. */
export const useUpdateOpportunity = () => {
  const apply = useApplyOpportunity();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateCrmOpportunityRequest }) => crmOpportunityService.update(id, payload),
    onSuccess: (opp) => apply(opp),
  });
};

export const previewTransition = (id: string, payload: CrmStageTransitionPreviewRequest) => crmOpportunityService.previewTransition(id, payload);

/** Lỗi do caller xử lý (422 gate, 409). */
export const useTransitionOpportunity = () => {
  const apply = useApplyOpportunity();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: CrmStageTransitionRequest }) => crmOpportunityService.transition(id, payload),
    onSuccess: (opp) => {
      apply(opp);
      void qc.removeQueries({ queryKey: ['crm', 'opportunities', 'preview', opp.id] });
    },
  });
};

/** Lỗi do caller xử lý. */
export const useUpdateChecklistItem = () => {
  const apply = useApplyOpportunity();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: CrmChecklistUpdateDto }) => crmOpportunityService.updateChecklistItem(id, payload),
    onSuccess: (opp) => apply(opp),
  });
};

export const useSimulatePipeline = () =>
  useMutation({
    mutationFn: ({ versionId, payload }: { versionId: string; payload: CrmPipelineSimulateRequest }) => crmOpportunityService.simulate(versionId, payload),
    onError: (err) => toastOpportunityError(err, 'Không chạy thử được.'),
  });

// ------------------------------------------------------------------ mẫu checklist

export const useChecklistTemplates = (status?: string, enabled = true) =>
  useQuery({
    queryKey: [...OPPORTUNITY_KEYS.templates, 'list', status ?? ''],
    queryFn: () => crmOpportunityService.getChecklistTemplates(status),
    staleTime: 1000 * 30,
    enabled,
  });

/** Lỗi do caller xử lý (409 banner, DUPLICATE_CODE trong form). */
export const useSaveChecklistTemplate = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string | null; payload: SaveCrmChecklistTemplateRequest }) =>
      id ? crmOpportunityService.updateChecklistTemplate(id, payload) : crmOpportunityService.createChecklistTemplate(payload),
    onSuccess: (_d, v) => {
      toast.success(v.id ? 'Đã lưu mẫu checklist' : 'Đã tạo mẫu checklist');
      void qc.invalidateQueries({ queryKey: OPPORTUNITY_KEYS.templates });
    },
  });
};

export const usePublishChecklistTemplate = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (t: Pick<CrmChecklistTemplateDto, 'id' | 'rowVersion'>) => crmOpportunityService.publishChecklistTemplate(t.id, t.rowVersion),
    onSuccess: (t) => {
      toast.success(`Đã xuất bản ${t.code} v${t.versionNo}`);
      void qc.invalidateQueries({ queryKey: OPPORTUNITY_KEYS.templates });
    },
    onError: (err) => {
      if ((err as { code?: string })?.code === 'CONCURRENCY_CONFLICT') void qc.invalidateQueries({ queryKey: OPPORTUNITY_KEYS.templates });
      toastOpportunityError(err, 'Không xuất bản được mẫu checklist.');
    },
  });
};

export const useNewChecklistTemplateVersion = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => crmOpportunityService.newChecklistTemplateVersion(id),
    onSuccess: (t) => {
      toast.success(`Đã tạo bản nháp ${t.code} v${t.versionNo}`);
      void qc.invalidateQueries({ queryKey: OPPORTUNITY_KEYS.templates });
    },
    onError: (err) => toastOpportunityError(err, 'Không tạo được phiên bản mới.'),
  });
};
