import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { toastCrmError } from './hooks';
import { crmOpportunityViewService, savedViewService } from './viewService';
import type { OpportunityQueryParams, SaveSavedViewRequest, SavedViewDto } from './viewTypes';

export const VIEW_KEYS = {
  savedViews: ['system', 'saved-views'] as const,
  savedViewList: (workspaceKey: string, contextId?: string | null) => ['system', 'saved-views', workspaceKey, contextId ?? null] as const,
  boardPipelines: ['crm', 'opportunities', 'board-pipelines'] as const,
  board: (params: OpportunityQueryParams) => ['crm', 'opportunities', 'board', params] as const,
  boardAll: ['crm', 'opportunities', 'board'] as const,
  list: (params: OpportunityQueryParams) => ['crm', 'opportunities', 'list', params] as const,
  listAll: ['crm', 'opportunities', 'list'] as const,
  listFields: (pipelineId: string | null | undefined) => ['crm', 'pipelines', 'list-fields', pipelineId] as const,
};

const noRetryOn403 = (count: number, err: unknown) => (err as { status?: number })?.status !== 403 && count < 2;

// ------------------------------------------------------------------ saved views

export const useSavedViews = (workspaceKey: string, contextId?: string | null, enabled = true) =>
  useQuery({
    queryKey: VIEW_KEYS.savedViewList(workspaceKey, contextId),
    queryFn: () => savedViewService.list(workspaceKey, contextId),
    staleTime: 1000 * 60,
    // Đổi pipeline (contextId) không làm view đang áp dụng "biến mất" trong lúc tải.
    placeholderData: keepPreviousData,
    retry: noRetryOn403,
    enabled,
  });

/** Tạo / cập nhật view. Lỗi do caller xử lý (409 → banner tải lại trong hộp thoại). */
export const useSaveSavedView = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string | null; payload: SaveSavedViewRequest }) =>
      id ? savedViewService.update(id, payload) : savedViewService.create(payload),
    onSuccess: (_v, vars) => {
      toast.success(vars.id ? 'Đã lưu view' : `Đã tạo view “${vars.payload.name}”`);
      void qc.invalidateQueries({ queryKey: VIEW_KEYS.savedViews });
    },
  });
};

export const useDeleteSavedView = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (view: SavedViewDto) => savedViewService.remove(view.id),
    onSuccess: (_d, view) => {
      toast.success(`Đã xoá view “${view.name}”`);
      void qc.invalidateQueries({ queryKey: VIEW_KEYS.savedViews });
    },
    onError: (err) => toastCrmError(err, 'Không xoá được view.', qc, VIEW_KEYS.savedViews),
  });
};

/** Cập nhật nhanh (đặt mặc định / đổi tên) trên view của chính mình — giữ nguyên các trường khác. */
export const toSaveRequest = (view: SavedViewDto, patch: Partial<SaveSavedViewRequest> = {}): SaveSavedViewRequest => ({
  workspaceKey: view.workspaceKey,
  name: view.name,
  description: view.description ?? null,
  viewType: view.viewType === 'Kanban' ? 'Kanban' : 'List',
  configJson: view.configJson,
  contextId: view.contextId ?? null,
  visibility: (['Private', 'Branch', 'BusinessUnit', 'Global'].includes(view.visibility) ? view.visibility : 'Private') as SaveSavedViewRequest['visibility'],
  visibilityBusinessUnitId: view.visibilityBusinessUnitId ?? null,
  visibilityBranchId: view.visibilityBranchId ?? null,
  isDefault: view.isDefault,
  isPinned: view.isPinned,
  displayOrder: view.displayOrder,
  rowVersion: view.rowVersion ?? null,
  ...patch,
});

// ------------------------------------------------------------------ board & list cơ hội

export const useBoardPipelines = () =>
  useQuery({
    queryKey: VIEW_KEYS.boardPipelines,
    queryFn: () => crmOpportunityViewService.getBoardPipelines(),
    staleTime: 1000 * 60 * 5,
    retry: noRetryOn403,
  });

export const PER_STAGE_LIMIT = 50;

export const useOpportunityBoard = (params: OpportunityQueryParams | null) =>
  useQuery({
    queryKey: VIEW_KEYS.board(params ?? {}),
    queryFn: () => crmOpportunityViewService.getBoard({ ...(params as OpportunityQueryParams), perStageLimit: PER_STAGE_LIMIT }),
    enabled: Boolean(params?.pipelineId),
    placeholderData: keepPreviousData,
    retry: noRetryOn403,
  });

/** Lát tiếp theo của một cột (stageCode + offset) — caller nối vào cache bằng appendColumnSlice. */
export const fetchBoardColumnSlice = (params: OpportunityQueryParams, stageCode: string, offset: number) =>
  crmOpportunityViewService.getBoard({ ...params, perStageLimit: PER_STAGE_LIMIT, stageCode, offset });

export const useOpportunityList = (params: OpportunityQueryParams, enabled = true) =>
  useQuery({
    queryKey: VIEW_KEYS.list(params),
    queryFn: () => crmOpportunityViewService.getList(params),
    placeholderData: keepPreviousData,
    retry: noRetryOn403,
    enabled,
  });

export const usePipelineListFields = (pipelineId: string | null | undefined) =>
  useQuery({
    queryKey: VIEW_KEYS.listFields(pipelineId),
    queryFn: () => crmOpportunityViewService.getListFields(pipelineId as string),
    enabled: Boolean(pipelineId),
    staleTime: 1000 * 60 * 5,
  });
