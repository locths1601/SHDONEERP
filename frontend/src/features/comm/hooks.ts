import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { commHubService, commService, publicUnsubscribeService } from './service';
import { commErrorMessage, describeSubmitOutcome, latestVersion } from './helpers';
import type {
  CommBrandDto,
  CommConversationQuery,
  CommMessageQuery,
  CommQuotaDto,
  CommSendRequest,
  CommSenderIdentityDto,
  CommTemplatePreviewRequest,
  CommTemplateQuery,
  SaveCommTemplateDraftRequest,
  SaveCommTemplateRequest,
} from './types';

export const COMM_KEYS = {
  all: ['comm'] as const,
  brands: ['comm', 'brands'] as const,
  unmatched: ['comm', 'brands', 'unmatched'] as const,
  identities: ['comm', 'sender-identities'] as const,
  mergeFields: ['comm', 'merge-fields'] as const,
  templates: ['comm', 'templates'] as const,
  template: (id: string) => ['comm', 'templates', 'detail', id] as const,
  // B5 — hub
  sendOptions: ['comm', 'send-options'] as const,
  sendPreview: ['comm', 'send-preview'] as const,
  messages: ['comm', 'messages'] as const,
  leadMessages: (leadId: string) => ['comm', 'messages', 'lead', leadId] as const,
  message: (id: string) => ['comm', 'messages', 'detail', id] as const,
  conversations: ['comm', 'conversations'] as const,
  conversationMessages: (id: string) => ['comm', 'conversations', 'messages', id] as const,
  quotas: ['comm', 'quotas'] as const,
};

const noRetryOn4xx = (count: number, err: unknown) => {
  const s = (err as { status?: number })?.status;
  return !(s && s >= 400 && s < 500) && count < 1;
};

export const toastCommError = (err: unknown, fallback: string) => {
  const e = (err ?? {}) as { traceId?: string };
  toast.error(commErrorMessage(err, fallback), e.traceId ? { description: `Mã tra cứu: ${e.traceId}` } : undefined);
};

// ------------------------------------------------------------------ thương hiệu

export const useCommBrands = (enabled = true) =>
  useQuery({ queryKey: COMM_KEYS.brands, queryFn: () => commService.getBrands(), staleTime: 60_000, retry: noRetryOn4xx, enabled });

export const useUnmatchedBrandCodes = (enabled = true) =>
  useQuery({ queryKey: COMM_KEYS.unmatched, queryFn: () => commService.getUnmatchedBrandCodes(), staleTime: 60_000, retry: noRetryOn4xx, enabled });

/** Lỗi (409 / 400) do drawer hiển thị — hook không toast lỗi. */
export const useSaveBrand = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string | null; payload: CommBrandDto }) => (id ? commService.updateBrand(id, payload) : commService.createBrand(payload)),
    onSuccess: (_r, v) => {
      toast.success(v.id ? 'Đã lưu thương hiệu' : 'Đã tạo thương hiệu');
      void qc.invalidateQueries({ queryKey: COMM_KEYS.brands });
      void qc.invalidateQueries({ queryKey: COMM_KEYS.identities });
    },
  });
};

// ------------------------------------------------------------------ danh tính gửi

export const useSenderIdentities = (brandCode?: string | null, enabled = true) =>
  useQuery({
    queryKey: [...COMM_KEYS.identities, brandCode ?? null],
    queryFn: () => commService.getSenderIdentities(brandCode),
    staleTime: 30_000,
    retry: noRetryOn4xx,
    enabled,
  });

export const useSaveSenderIdentity = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string | null; payload: CommSenderIdentityDto }) =>
      id ? commService.updateSenderIdentity(id, payload) : commService.createSenderIdentity(payload),
    onSuccess: (_r, v) => {
      toast.success(v.id ? 'Đã lưu danh tính gửi' : 'Đã tạo danh tính gửi');
      void qc.invalidateQueries({ queryKey: COMM_KEYS.identities });
      void qc.invalidateQueries({ queryKey: COMM_KEYS.brands });
    },
  });
};

// ------------------------------------------------------------------ mẫu tin

export const useMergeFields = (enabled = true) =>
  useQuery({ queryKey: COMM_KEYS.mergeFields, queryFn: () => commService.getMergeFields(), staleTime: 1000 * 60 * 30, retry: noRetryOn4xx, enabled });

export const useCommTemplates = (q: CommTemplateQuery, enabled = true) =>
  useQuery({
    queryKey: [...COMM_KEYS.templates, 'list', q],
    queryFn: () => commService.getTemplates(q),
    placeholderData: keepPreviousData,
    retry: noRetryOn4xx,
    enabled,
  });

/** Mẫu SMS đang dùng — cho ô chọn "mẫu dự phòng". */
export const useSmsTemplatesForFallback = (enabled: boolean) =>
  useQuery({
    queryKey: [...COMM_KEYS.templates, 'sms-fallback'],
    queryFn: () => commService.getTemplates({ channel: 'Sms', status: 'Active', pageNumber: 1, pageSize: 100 }),
    staleTime: 60_000,
    retry: noRetryOn4xx,
    enabled,
  });

export const useCommTemplate = (id: string | null) =>
  useQuery({ queryKey: COMM_KEYS.template(id ?? ''), queryFn: () => commService.getTemplate(id as string), enabled: Boolean(id), retry: noRetryOn4xx });

const useInvalidateTemplate = () => {
  const qc = useQueryClient();
  return (id?: string | null) => {
    void qc.invalidateQueries({ queryKey: [...COMM_KEYS.templates, 'list'] });
    void qc.invalidateQueries({ queryKey: [...COMM_KEYS.templates, 'sms-fallback'] });
    if (id) void qc.invalidateQueries({ queryKey: COMM_KEYS.template(id) });
    void qc.invalidateQueries({ queryKey: COMM_KEYS.brands });
  };
};

/** Tạo mẫu — lỗi do drawer hiển thị. */
export const useCreateTemplate = () => {
  const invalidate = useInvalidateTemplate();
  return useMutation({
    mutationFn: (payload: SaveCommTemplateRequest) => commService.createTemplate(payload),
    onSuccess: (d) => {
      toast.success('Đã tạo mẫu tin', { description: 'Phiên bản 1 đang ở trạng thái Nháp — gửi duyệt khi sẵn sàng.' });
      invalidate(d?.id);
    },
  });
};

export const useUpdateTemplateMeta = () => {
  const invalidate = useInvalidateTemplate();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: SaveCommTemplateRequest }) => commService.updateTemplate(id, payload),
    onSuccess: (_r, v) => {
      toast.success('Đã lưu thông tin mẫu');
      invalidate(v.id);
    },
  });
};

export const useSaveTemplateDraft = () => {
  const invalidate = useInvalidateTemplate();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: SaveCommTemplateDraftRequest }) => commService.saveDraft(id, payload),
    onSuccess: (_r, v) => {
      toast.success('Đã lưu nháp');
      invalidate(v.id);
    },
  });
};

/** Gửi duyệt → tải lại chi tiết để biết đã tự duyệt hay đang chờ người khác duyệt. */
export const useSubmitTemplate = () => {
  const qc = useQueryClient();
  const invalidate = useInvalidateTemplate();
  return useMutation({
    mutationFn: async ({ id, versionNo }: { id: string; versionNo: number }) => {
      await commService.submit(id);
      const fresh = await commService.getTemplate(id);
      qc.setQueryData(COMM_KEYS.template(id), fresh);
      const v = fresh.versions.find((x) => x.versionNo === versionNo) ?? latestVersion(fresh);
      return describeSubmitOutcome(versionNo, v?.status);
    },
    onSuccess: (msg, v) => {
      toast.success(msg);
      invalidate(v.id);
    },
  });
};

export const useApproveTemplateVersion = () => {
  const invalidate = useInvalidateTemplate();
  return useMutation({
    mutationFn: ({ id, versionId }: { id: string; versionId: string; versionNo: number }) => commService.approve(id, versionId),
    onSuccess: (_r, v) => {
      toast.success(`Đã duyệt v${v.versionNo}`, { description: 'Phiên bản này thành bản đang dùng; bản trước chuyển "Đã thay thế".' });
      invalidate(v.id);
    },
  });
};

export const useRejectTemplateVersion = () => {
  const invalidate = useInvalidateTemplate();
  return useMutation({
    mutationFn: ({ id, versionId, reason }: { id: string; versionId: string; versionNo: number; reason: string }) => commService.reject(id, versionId, reason),
    onSuccess: (_r, v) => {
      toast.success(`Đã từ chối v${v.versionNo}`);
      invalidate(v.id);
    },
  });
};

export const useArchiveTemplate = () => {
  const invalidate = useInvalidateTemplate();
  return useMutation({
    mutationFn: ({ id, archived }: { id: string; archived: boolean }) => (archived ? commService.archive(id) : commService.restore(id)),
    onSuccess: (_r, v) => {
      toast.success(v.archived ? 'Đã lưu trữ mẫu' : 'Đã khôi phục mẫu');
      invalidate(v.id);
    },
    onError: (err) => toastCommError(err, 'Không đổi được trạng thái mẫu.'),
  });
};

/** Xem trước (đã debounce ở component). Lỗi hiển thị trong khung xem trước. */
export const useTemplatePreview = (req: CommTemplatePreviewRequest | null) =>
  useQuery({
    queryKey: [...COMM_KEYS.templates, 'preview', req],
    queryFn: () => commService.preview(req as CommTemplatePreviewRequest),
    enabled: Boolean(req && (req.body ?? '').trim()),
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 30_000,
  });

// ================================================================== B5 (FEAT-17) — Communication Hub

export const useSendOptions = (target: { leadId?: string | null; opportunityId?: string | null }, channel: string, enabled: boolean) =>
  useQuery({
    queryKey: [...COMM_KEYS.sendOptions, target.leadId ?? null, target.opportunityId ?? null, channel],
    queryFn: () => commHubService.getSendOptions({ leadId: target.opportunityId ? null : target.leadId, opportunityId: target.opportunityId, channel }),
    enabled: enabled && Boolean(target.leadId || target.opportunityId),
    placeholderData: keepPreviousData,
    retry: noRetryOn4xx,
    staleTime: 15_000,
  });

/** Xem trước + kiểm tra (đã debounce ở component). POST nhưng không ghi gì — cache theo body. */
export const useSendPreview = (req: CommSendRequest | null) =>
  useQuery({
    queryKey: [...COMM_KEYS.sendPreview, req],
    queryFn: () => commHubService.preview(req as CommSendRequest),
    enabled: Boolean(req),
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 10_000,
  });

/** Gửi — kết quả Blocked vẫn là thành công HTTP (tin được ghi kèm lý do); component tự hiển thị. */
export const useSendMessage = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (req: CommSendRequest) => commHubService.send(req),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: COMM_KEYS.messages });
      void qc.invalidateQueries({ queryKey: COMM_KEYS.conversations });
      void qc.invalidateQueries({ queryKey: COMM_KEYS.quotas });
      void qc.invalidateQueries({ queryKey: COMM_KEYS.sendPreview });
    },
  });
};

export const useLeadMessages = (leadId: string | null | undefined, pageSize = 20) =>
  useQuery({
    queryKey: [...COMM_KEYS.leadMessages(leadId ?? ''), pageSize],
    queryFn: () => commHubService.getLeadMessages(leadId as string, 1, pageSize),
    enabled: Boolean(leadId),
    retry: noRetryOn4xx,
    staleTime: 15_000,
  });

export const useCommMessages = (q: CommMessageQuery, enabled = true) =>
  useQuery({
    queryKey: [...COMM_KEYS.messages, 'list', q],
    queryFn: () => commHubService.getMessages(q),
    placeholderData: keepPreviousData,
    retry: noRetryOn4xx,
    enabled,
  });

export const useCommMessage = (id: string | null) =>
  useQuery({ queryKey: COMM_KEYS.message(id ?? ''), queryFn: () => commHubService.getMessage(id as string), enabled: Boolean(id), retry: noRetryOn4xx });

export const useConversations = (q: CommConversationQuery, enabled = true) =>
  useQuery({
    queryKey: [...COMM_KEYS.conversations, 'list', q],
    queryFn: () => commHubService.getConversations(q),
    placeholderData: keepPreviousData,
    retry: noRetryOn4xx,
    refetchInterval: 30_000,
    enabled,
  });

export const useConversationMessages = (id: string | null) =>
  useQuery({
    queryKey: COMM_KEYS.conversationMessages(id ?? ''),
    queryFn: () => commHubService.getConversationMessages(id as string),
    enabled: Boolean(id),
    retry: noRetryOn4xx,
    refetchInterval: 20_000,
  });

/** Đánh dấu đã đọc — im lặng khi lỗi (không chặn việc đọc hội thoại). */
export const useMarkConversationRead = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => commHubService.markConversationRead(id),
    onSuccess: () => void qc.invalidateQueries({ queryKey: [...COMM_KEYS.conversations, 'list'] }),
  });
};

export const useAssignConversation = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, leadId }: { id: string; leadId: string; leadLabel: string }) => commHubService.assignConversation(id, leadId),
    onSuccess: (_r, v) => {
      toast.success('Đã gán hội thoại vào lead', { description: v.leadLabel });
      void qc.invalidateQueries({ queryKey: COMM_KEYS.conversations });
    },
  });
};

export const useCommQuotas = (enabled = true) =>
  useQuery({ queryKey: COMM_KEYS.quotas, queryFn: () => commHubService.getQuotas(), retry: noRetryOn4xx, staleTime: 15_000, enabled });

/** Lỗi do drawer hiển thị. */
export const useSaveQuota = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Pick<CommQuotaDto, 'businessUnitId' | 'channel' | 'dailyLimit' | 'warnPercent'>) => commHubService.saveQuota(payload),
    onSuccess: () => {
      toast.success('Đã lưu hạn mức');
      void qc.invalidateQueries({ queryKey: COMM_KEYS.quotas });
    },
  });
};

// ------------------------------------------------------------------ công khai: hủy đăng ký (SCR-PUB-01, không đăng nhập)

export const usePublicUnsubscribe = (token: string | undefined) =>
  useQuery({
    queryKey: ['public', 'unsubscribe', token ?? ''],
    queryFn: () => publicUnsubscribeService.get(token as string),
    enabled: Boolean(token),
    retry: noRetryOn4xx,
    staleTime: Infinity,
  });

export const useConfirmUnsubscribe = (token: string | undefined) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (purposeCodes: string[]) => publicUnsubscribeService.confirm(token as string, purposeCodes),
    onSuccess: (data) => qc.setQueryData(['public', 'unsubscribe', token ?? ''], data),
  });
};
