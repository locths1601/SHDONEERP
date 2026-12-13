import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { stationeryService } from '../stationeryService';
import type {
  StationeryIssueReportQuery,
  CreateStationeryRequestRequest,
  IssueStationeryRequestRequest,
  SaveStationeryItemRequest,
  StationeryAdjustmentRequest,
  StationeryItemQuery,
  StationeryPurpose,
  StationeryReceiptRequest,
  StationeryRequestQuery,
} from '../types';

export const STATIONERY_KEYS = {
  all: ['eoffice-stationery'] as const,
  legalEntities: (purpose: StationeryPurpose) => ['eoffice-stationery', 'legal-entities', purpose] as const,
  items: (q: StationeryItemQuery) => ['eoffice-stationery', 'items', q] as const,
  groups: (legalEntityId: string) => ['eoffice-stationery', 'groups', legalEntityId] as const,
  movements: (itemId: string) => ['eoffice-stationery', 'movements', itemId] as const,
  requests: (q: StationeryRequestQuery) => ['eoffice-stationery', 'requests', q] as const,
  request: (id: string) => ['eoffice-stationery', 'request', id] as const,
  issueReport: (q: StationeryIssueReportQuery) => ['eoffice-stationery', 'issue-report', q] as const,
};

const noRetryOn4xx = (count: number, err: unknown) => {
  const s = (err as { status?: number })?.status;
  return !(s !== undefined && s >= 400 && s < 500) && count < 1;
};

/** Tồn kho đổi sau mọi thao tác ghi: làm mới toàn bộ dữ liệu VPP (danh mục, đề nghị, lịch sử kho). */
const useInvalidateStationery = () => {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: STATIONERY_KEYS.all });
};

// ------------------------------------------------------------------ đọc

export const useStationeryLegalEntities = (purpose: StationeryPurpose, enabled = true) =>
  useQuery({
    queryKey: STATIONERY_KEYS.legalEntities(purpose),
    queryFn: () => stationeryService.getLegalEntityOptions(purpose),
    staleTime: 5 * 60_000,
    enabled,
    retry: noRetryOn4xx,
  });

export const useStationeryItems = (q: StationeryItemQuery | null) =>
  useQuery({
    queryKey: STATIONERY_KEYS.items(q ?? { pageNumber: 1, pageSize: 50 }),
    queryFn: () => stationeryService.getItems(q!),
    enabled: !!q?.legalEntityId,
    placeholderData: keepPreviousData,
    retry: noRetryOn4xx,
  });

export const useStationeryGroups = (legalEntityId: string | null | undefined) =>
  useQuery({
    queryKey: STATIONERY_KEYS.groups(legalEntityId ?? ''),
    queryFn: () => stationeryService.getGroups(legalEntityId!),
    enabled: !!legalEntityId,
    staleTime: 60_000,
    retry: noRetryOn4xx,
  });

export const useStationeryMovements = (itemId: string | null) =>
  useQuery({
    queryKey: STATIONERY_KEYS.movements(itemId ?? ''),
    queryFn: () => stationeryService.getMovements(itemId!),
    enabled: !!itemId,
    retry: noRetryOn4xx,
  });

export const useStationeryRequests = (q: StationeryRequestQuery, enabled = true) =>
  useQuery({
    queryKey: STATIONERY_KEYS.requests(q),
    queryFn: () => stationeryService.getRequests(q),
    enabled,
    placeholderData: keepPreviousData,
    retry: noRetryOn4xx,
  });

export const useStationeryRequest = (id: string | null) =>
  useQuery({
    queryKey: STATIONERY_KEYS.request(id ?? ''),
    queryFn: () => stationeryService.getRequest(id!),
    enabled: !!id,
    retry: noRetryOn4xx,
  });

// ------------------------------------------------------------------ EO-13 danh mục và kho

export const useSaveStationeryItem = () => {
  const invalidate = useInvalidateStationery();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string | null; payload: SaveStationeryItemRequest }) =>
      id ? stationeryService.updateItem(id, payload).then(() => id) : stationeryService.createItem(payload),
    onSuccess: (_r, { id }) => {
      void invalidate();
      toast.success(id ? 'Đã lưu mặt hàng.' : 'Đã thêm mặt hàng.');
    },
  });
};

export const useReceiveStationery = () => {
  const invalidate = useInvalidateStationery();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: StationeryReceiptRequest }) => stationeryService.receive(id, payload),
    onSuccess: (r) => {
      void invalidate();
      toast.success(`Đã nhập ${r.delta}. Tồn: ${r.onHand}.`);
    },
  });
};

export const useAdjustStationery = () => {
  const invalidate = useInvalidateStationery();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: StationeryAdjustmentRequest }) => stationeryService.adjust(id, payload),
    onSuccess: (r) => {
      void invalidate();
      toast.success(`Đã điều chỉnh ${r.delta > 0 ? '+' : ''}${r.delta}. Tồn: ${r.onHand}.`);
    },
  });
};

// ------------------------------------------------------------------ EO-14 đề nghị

export const useCreateStationeryRequest = () => {
  const invalidate = useInvalidateStationery();
  return useMutation({
    mutationFn: (payload: CreateStationeryRequestRequest) => stationeryService.createRequest(payload),
    onSuccess: (r) => {
      void invalidate();
      if (r.shortageWarnings.length > 0)
        toast.warning('Đã gửi đề nghị. Một số mặt hàng vượt tồn, Hành chính có thể cấp ít hơn.', { description: r.shortageWarnings.join(' ') });
      else toast.success('Đã gửi đề nghị.');
    },
  });
};

export const useCancelStationeryRequest = () => {
  const invalidate = useInvalidateStationery();
  return useMutation({
    mutationFn: ({ id, rowVersionBase64 }: { id: string; rowVersionBase64: string | null }) => stationeryService.cancelRequest(id, rowVersionBase64),
    onSuccess: () => {
      void invalidate();
      toast.success('Đã hủy đề nghị.');
    },
  });
};

export const useRejectStationeryRequest = () => {
  const invalidate = useInvalidateStationery();
  return useMutation({
    mutationFn: ({ id, reason, rowVersionBase64 }: { id: string; reason: string; rowVersionBase64: string | null }) =>
      stationeryService.rejectRequest(id, reason, rowVersionBase64),
    onSuccess: () => {
      void invalidate();
      toast.success('Đã từ chối đề nghị.');
    },
  });
};

export const useIssueStationeryRequest = () => {
  const invalidate = useInvalidateStationery();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: IssueStationeryRequestRequest }) => stationeryService.issueRequest(id, payload),
    onSuccess: () => {
      void invalidate();
      toast.success('Đã cấp văn phòng phẩm và trừ tồn kho.');
    },
  });
};

// ------------------------------------------------------------------ HC-V01 nhập danh mục từ Excel

export const useDownloadStationeryImportTemplate = () =>
  useMutation({
    mutationFn: () => stationeryService.downloadImportTemplate(),
    onError: (e) => toast.error((e as { message?: string })?.message ?? 'Không tải được file mẫu.'),
  });

export const usePreviewStationeryImport = () =>
  useMutation({ mutationFn: ({ legalEntityId, file }: { legalEntityId: string; file: File }) => stationeryService.previewImport(legalEntityId, file) });

export const useCommitStationeryImport = () => {
  const invalidate = useInvalidateStationery();
  return useMutation({
    mutationFn: ({ legalEntityId, file }: { legalEntityId: string; file: File }) => stationeryService.commitImport(legalEntityId, file),
    onSuccess: (r) => {
      void invalidate();
      toast.success(`Đã nhập danh mục: thêm ${r?.created ?? 0}, cập nhật ${r?.updated ?? 0} mặt hàng.`);
    },
  });
};

// ------------------------------------------------------------------ HC-V06 báo cáo cấp phát

export const useStationeryIssueReport = (q: StationeryIssueReportQuery | null) =>
  useQuery({
    queryKey: STATIONERY_KEYS.issueReport(q ?? { legalEntityId: '', fromMonth: '', toMonth: '' }),
    queryFn: () => stationeryService.getIssueReport(q!),
    enabled: !!q,
    placeholderData: keepPreviousData,
    retry: noRetryOn4xx,
  });

export const useExportStationeryIssueReport = () =>
  useMutation({
    mutationFn: (q: StationeryIssueReportQuery) => stationeryService.exportIssueReport(q),
    onError: (e) => toast.error((e as { message?: string })?.message ?? 'Không xuất được báo cáo.'),
  });
