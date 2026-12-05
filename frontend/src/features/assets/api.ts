import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiClient } from '@/lib/apiClient';
import { notifyMutationError } from '@/lib/mutationError';
import type { PagedData } from '@/types/api';
import type {
  AssetCategory,
  AssetClearanceItem,
  AssetClearanceQuery,
  AssetDashboardSummary,
  AssetDetail,
  AssetListItem,
  AssetListQuery,
  AssetRequestDetail,
  AssetRequestListItem,
  AssetRequestListQuery,
  MyAssetsOverview,
} from './types';

export const ASSET_PERMISSIONS = {
  catalogView: 'asset.catalog.view',
  catalogManage: 'asset.catalog.manage',
  itemView: 'asset.item.view',
  itemCreate: 'asset.item.create',
  itemEdit: 'asset.item.edit',
  allocationExecute: 'asset.allocation.execute',
  clearanceManage: 'asset.clearance.manage',
  financialView: 'asset.financial.view',
  selfView: 'asset.self.view',
  requestView: 'asset.request.view',
  requestCreate: 'asset.request.create',
  requestApprove: 'asset.request.approve',
} as const;

export function isConcurrencyConflict(err: unknown): boolean {
  const e = (err && typeof err === 'object' ? err : {}) as { status?: number; statusCode?: number; code?: string };
  return e.status === 409 || e.statusCode === 409 || e.code === 'CONCURRENCY_CONFLICT';
}

export interface CreateAssetPayload {
  ownerLegalEntityId: string;
  managingBranchId?: string | null;
  categoryId: string;
  assetCode?: string | null;
  name: string;
  modelName?: string | null;
  manufacturer?: string | null;
  serialNumber?: string | null;
  condition: string;
  totalQty: number;
  currentLocationText?: string | null;
  purchaseDate?: string | null;
  invoiceNumber?: string | null;
  originalCost: number;
  usefulLifeMonths?: number | null;
  warrantyEndDate?: string | null;
  notes?: string | null;
}

export interface UpdateAssetPayload {
  managingBranchId?: string | null;
  name: string;
  modelName?: string | null;
  manufacturer?: string | null;
  serialNumber?: string | null;
  condition: string;
  currentLocationText?: string | null;
  purchaseDate?: string | null;
  invoiceNumber?: string | null;
  originalCost?: number | null;
  netBookValue?: number | null;
  usefulLifeMonths?: number | null;
  warrantyEndDate?: string | null;
  notes?: string | null;
  rowVersionBase64: string;
}

export interface AllocateAssetPayload {
  assetId: string;
  custodianType: 'Employee' | 'OrgUnit' | 'LocationRoom';
  custodianEmployeeId?: string | null;
  custodianOrgUnitId?: string | null;
  locationName?: string | null;
  allocationType: 'Assigned' | 'TemporaryLoan';
  quantity: number;
  expectedReturnDate?: string | null;
  conditionAtHandover?: string | null;
  note?: string | null;
  rowVersionBase64: string;
}

export interface ReturnAssetPayload {
  allocationId: string;
  quantity: number;
  returnCondition: string;
  moveToMaintenance: boolean;
  markAsLost: boolean;
  compensationAmount?: number | null;
  note?: string | null;
  rowVersionBase64: string;
}

export interface TransferAssetPayload {
  allocationId: string;
  toCustodianType: 'Employee' | 'OrgUnit' | 'LocationRoom';
  toEmployeeId?: string | null;
  toOrgUnitId?: string | null;
  toLocationName?: string | null;
  quantity: number;
  note?: string | null;
  rowVersionBase64: string;
}

export interface ChangeAssetStatusPayload {
  targetStatus: string;
  condition?: string | null;
  note?: string | null;
  rowVersionBase64: string;
}

export interface ResolveClearancePayload {
  resolutionStatus: 'ReturnedGood' | 'ReturnedDamaged' | 'Compensated' | 'Waived';
  compensationAmount?: number | null;
  note?: string | null;
  rowVersionBase64: string;
}

export interface CreateAssetRequestPayload {
  legalEntityId?: string | null;
  branchId?: string | null;
  requestType: 'NewAllocation' | 'TemporaryLoan' | 'Replacement';
  targetEmployeeId?: string | null;
  targetOrgUnitId?: string | null;
  neededByDate?: string | null;
  returnByDate?: string | null;
  reason: string;
  submitImmediately: boolean;
  items: Array<{
    categoryId: string;
    preferredModelName?: string | null;
    requestedQty: number;
    notes?: string | null;
  }>;
}

export interface FulfillAssetRequestPayload {
  requestItemId: string;
  assetId: string;
  quantity: number;
  conditionAtHandover?: string | null;
  note?: string | null;
  assetRowVersionBase64: string;
  requestRowVersionBase64: string;
}

const KEYS = {
  all: ['assets'] as const,
  categories: ['assets', 'categories'] as const,
  dashboard: (le?: string) => ['assets', 'dashboard', le ?? 'all'] as const,
  list: (q: AssetListQuery) => ['assets', 'list', q] as const,
  detail: (id: string) => ['assets', 'detail', id] as const,
  my: ['assets', 'my'] as const,
  clearances: (q: AssetClearanceQuery) => ['assets', 'clearances', q] as const,
  requests: (q: AssetRequestListQuery) => ['assets', 'requests', q] as const,
  requestDetail: (id: string) => ['assets', 'request-detail', id] as const,
};

export function useAssetCategories(includeInactive = false) {
  return useQuery({
    queryKey: [...KEYS.categories, includeInactive],
    queryFn: async () => (await apiClient.get<AssetCategory[]>('/assets/categories', { includeInactive })) ?? [],
    staleTime: 5 * 60_000,
  });
}

export function useAssetDashboard(legalEntityId?: string, enabled = true) {
  return useQuery({
    queryKey: KEYS.dashboard(legalEntityId),
    queryFn: () => apiClient.get<AssetDashboardSummary>('/assets/dashboard', { legalEntityId: legalEntityId || undefined }),
    enabled,
  });
}

export function useAssetList(query: AssetListQuery) {
  return useQuery({
    queryKey: KEYS.list(query),
    queryFn: () =>
      apiClient.get<PagedData<AssetListItem>>('/assets', {
        ...query,
        legalEntityId: query.legalEntityId || undefined,
        branchId: query.branchId || undefined,
        categoryId: query.categoryId || undefined,
        status: query.status || undefined,
        trackingMode: query.trackingMode || undefined,
        searchTerm: query.searchTerm || undefined,
      }),
  });
}

export function useAssetDetail(id: string | null) {
  return useQuery({
    queryKey: KEYS.detail(id ?? ''),
    queryFn: () => apiClient.get<AssetDetail>(`/assets/${id}`),
    enabled: Boolean(id),
  });
}

export function useMyAssets() {
  return useQuery({
    queryKey: KEYS.my,
    queryFn: () => apiClient.get<MyAssetsOverview>('/my-assets'),
  });
}

export function useAssetClearances(query: AssetClearanceQuery) {
  return useQuery({
    queryKey: KEYS.clearances(query),
    queryFn: () =>
      apiClient.get<PagedData<AssetClearanceItem>>('/assets/clearances', {
        ...query,
        legalEntityId: query.legalEntityId || undefined,
        clearanceStatus: query.clearanceStatus || undefined,
        searchTerm: query.searchTerm || undefined,
      }),
  });
}

export function useAssetRequests(query: AssetRequestListQuery) {
  return useQuery({
    queryKey: KEYS.requests(query),
    queryFn: () =>
      apiClient.get<PagedData<AssetRequestListItem>>('/assets/requests', {
        ...query,
        legalEntityId: query.legalEntityId || undefined,
        status: query.status || undefined,
        requestType: query.requestType || undefined,
        searchTerm: query.searchTerm || undefined,
      }),
  });
}

export function useAssetRequestDetail(id: string | null) {
  return useQuery({
    queryKey: KEYS.requestDetail(id ?? ''),
    queryFn: () => apiClient.get<AssetRequestDetail>(`/assets/requests/${id}`),
    enabled: Boolean(id),
  });
}

export function useAssetMutations() {
  const qc = useQueryClient();
  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: KEYS.all });
  };

  const createAsset = useMutation({
    mutationFn: (payload: CreateAssetPayload) => apiClient.post<string>('/assets', payload),
    onSuccess: () => {
      invalidateAll();
      toast.success('Đã nhập kho tài sản mới.');
    },
    onError: (e) => notifyMutationError(e, 'Không thể tạo tài sản.'),
  });

  const updateAsset = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateAssetPayload }) =>
      apiClient.put<void>(`/assets/${id}`, payload),
    onSuccess: () => {
      invalidateAll();
      toast.success('Đã cập nhật hồ sơ tài sản.');
    },
    onError: (e) => notifyMutationError(e, 'Không thể cập nhật tài sản.'),
  });

  const changeStatus = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ChangeAssetStatusPayload }) =>
      apiClient.post<void>(`/assets/${id}/status`, payload),
    onSuccess: () => {
      invalidateAll();
      toast.success('Đã chuyển trạng thái tài sản.');
    },
    onError: (e) => notifyMutationError(e, 'Không thể chuyển trạng thái tài sản.'),
  });

  const allocate = useMutation({
    mutationFn: (payload: AllocateAssetPayload) => apiClient.post('/assets/allocate', payload),
    onSuccess: () => {
      invalidateAll();
      toast.success('Đã cấp phát tài sản và ghi nhận phiếu bàn giao.');
    },
    onError: (e) => notifyMutationError(e, 'Không thể cấp phát tài sản.'),
  });

  const returnAsset = useMutation({
    mutationFn: (payload: ReturnAssetPayload) => apiClient.post('/assets/return', payload),
    onSuccess: () => {
      invalidateAll();
      toast.success('Đã thu hồi tài sản.');
    },
    onError: (e) => notifyMutationError(e, 'Không thể thu hồi tài sản.'),
  });

  const transfer = useMutation({
    mutationFn: (payload: TransferAssetPayload) => apiClient.post('/assets/transfer', payload),
    onSuccess: () => {
      invalidateAll();
      toast.success('Đã điều chuyển tài sản.');
    },
    onError: (e) => notifyMutationError(e, 'Không thể điều chuyển tài sản.'),
  });

  const confirmMyAllocation = useMutation({
    mutationFn: ({ allocationId, note, rowVersionBase64 }: { allocationId: string; note?: string; rowVersionBase64: string }) =>
      apiClient.post<void>(`/my-assets/allocations/${allocationId}/confirm`, { note, rowVersionBase64 }),
    onSuccess: () => {
      invalidateAll();
      toast.success('Đã ký xác nhận nhận bàn giao tài sản.');
    },
    onError: (e) => notifyMutationError(e, 'Không thể xác nhận bàn giao.'),
  });

  const disputeMyAllocation = useMutation({
    mutationFn: ({ allocationId, reason, rowVersionBase64 }: { allocationId: string; reason: string; rowVersionBase64: string }) =>
      apiClient.post<void>(`/my-assets/allocations/${allocationId}/dispute`, { reason, rowVersionBase64 }),
    onSuccess: () => {
      invalidateAll();
      toast.success('Đã gửi khiếu nại sai lệch cho bộ phận Hành chính / IT.');
    },
    onError: (e) => notifyMutationError(e, 'Không thể gửi khiếu nại.'),
  });

  const syncClearances = useMutation({
    mutationFn: (legalEntityId?: string) =>
      apiClient.post<{ createdCount: number }>(`/assets/clearances/sync${legalEntityId ? `?legalEntityId=${legalEntityId}` : ''}`, {}),
    onSuccess: (res) => {
      invalidateAll();
      toast.success(res.createdCount > 0 ? `Đã đồng bộ ${res.createdCount} tài sản cần thu hồi.` : 'Dữ liệu thu hồi đã đồng bộ.');
    },
    onError: (e) => notifyMutationError(e, 'Không thể đồng bộ hồ sơ nghỉ việc.'),
  });

  const resolveClearance = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ResolveClearancePayload }) =>
      apiClient.post<void>(`/assets/clearances/${id}/resolve`, payload),
    onSuccess: () => {
      invalidateAll();
      toast.success('Đã xử lý thu hồi tài sản nghỉ việc.');
    },
    onError: (e) => notifyMutationError(e, 'Không thể xử lý clearance.'),
  });

  const createRequest = useMutation({
    mutationFn: (payload: CreateAssetRequestPayload) => apiClient.post<string>('/assets/requests', payload),
    onSuccess: (_, vars) => {
      invalidateAll();
      toast.success(vars.submitImmediately ? 'Đã gửi phiếu đề xuất cấp phát chờ phê duyệt.' : 'Đã lưu nháp phiếu đề xuất.');
    },
    onError: (e) => notifyMutationError(e, 'Không thể tạo phiếu đề xuất.'),
  });

  const submitRequest = useMutation({
    mutationFn: ({ id, rowVersionBase64 }: { id: string; rowVersionBase64: string }) =>
      apiClient.post<void>(`/assets/requests/${id}/submit`, { rowVersionBase64 }),
    onSuccess: () => {
      invalidateAll();
      toast.success('Đã gửi duyệt phiếu đề xuất.');
    },
    onError: (e) => notifyMutationError(e, 'Không thể gửi duyệt phiếu.'),
  });

  const approveRequest = useMutation({
    mutationFn: ({ id, note, rowVersionBase64 }: { id: string; note?: string; rowVersionBase64: string }) =>
      apiClient.post<void>(`/assets/requests/${id}/approve`, { note, rowVersionBase64 }),
    onSuccess: () => {
      invalidateAll();
      toast.success('Đã phê duyệt phiếu đề xuất cấp phát.');
    },
    onError: (e) => notifyMutationError(e, 'Không thể phê duyệt phiếu.'),
  });

  const rejectRequest = useMutation({
    mutationFn: ({ id, note, rowVersionBase64 }: { id: string; note: string; rowVersionBase64: string }) =>
      apiClient.post<void>(`/assets/requests/${id}/reject`, { note, rowVersionBase64 }),
    onSuccess: () => {
      invalidateAll();
      toast.success('Đã từ chối phiếu đề xuất.');
    },
    onError: (e) => notifyMutationError(e, 'Không thể từ chối phiếu.'),
  });

  const cancelRequest = useMutation({
    mutationFn: ({ id, note, rowVersionBase64 }: { id: string; note?: string; rowVersionBase64: string }) =>
      apiClient.post<void>(`/assets/requests/${id}/cancel`, { note, rowVersionBase64 }),
    onSuccess: () => {
      invalidateAll();
      toast.success('Đã hủy phiếu đề xuất.');
    },
    onError: (e) => notifyMutationError(e, 'Không thể hủy phiếu.'),
  });

  const fulfillRequestItem = useMutation({
    mutationFn: ({ requestId, payload }: { requestId: string; payload: FulfillAssetRequestPayload }) =>
      apiClient.post(`/assets/requests/${requestId}/fulfill`, payload),
    onSuccess: () => {
      invalidateAll();
      toast.success('Đã xuất kho cấp phát tài sản theo phiếu đề xuất.');
    },
    onError: (e) => notifyMutationError(e, 'Không thể xuất kho cấp phát theo phiếu.'),
  });

  return {
    createAsset,
    updateAsset,
    changeStatus,
    allocate,
    returnAsset,
    transfer,
    confirmMyAllocation,
    disputeMyAllocation,
    syncClearances,
    resolveClearance,
    createRequest,
    submitRequest,
    approveRequest,
    rejectRequest,
    cancelRequest,
    fulfillRequestItem,
  };
}
