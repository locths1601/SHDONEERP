import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { geographyService } from '../services/geographyService';
import {
  ChangeGeographyStatusPayload,
  CreateGeographyCountryPayload,
  CreateGeographySourcePayload,
  CreateGeographyUnitPayload,
  CreateGeographyUnitTypePayload,
  GeographyImportFilter,
  GeographySourceFilter,
  GEOGRAPHY_ERROR_CODES,
  GeographyUnitFilter,
  GeographyUnitTypeFilter,
  MergeGeographyUnitPayload,
  UpdateGeographyCountryPayload,
  UpdateGeographySourcePayload,
  UpdateGeographyUnitPayload,
  UpdateGeographyUnitTypePayload,
} from '../types/geography';

export const GEOGRAPHY_QUERY_KEY = ['system-geography'];

const CONFLICT_MESSAGE = 'Xung đột đồng thời: bản ghi đã bị thay đổi bởi người khác. Vui lòng tải lại dữ liệu.';

/**
 * Phân biệt 2 loại 409 (backend map cả `DUPLICATE_CODE` và `CONCURRENCY_CONFLICT` => HTTP 409,
 * xem `ApiControllerBase.FromResult`):
 * - CONCURRENCY_CONFLICT -> xung đột phiên bản, cần tải lại rồi sửa lại (mở modal 409).
 * - DUPLICATE_CODE -> lỗi nghiệp vụ mã trùng, chỉ cần báo người dùng đổi mã (báo inline tại field `code`).
 */
export const isConcurrencyConflict = (err: any): boolean =>
  err?.code === GEOGRAPHY_ERROR_CODES.concurrencyConflict;

const describeError = (err: any, fallback: string): string => {
  switch (err?.code) {
    case GEOGRAPHY_ERROR_CODES.duplicateCode:
      return 'Mã đã tồn tại trong phạm vi hiện tại. Vui lòng chọn mã khác.';
    case GEOGRAPHY_ERROR_CODES.cyclicHierarchy:
      return 'Thao tác sẽ tạo vòng lặp phân cấp (đơn vị không thể là cha của chính nó hoặc của hậu duệ).';
    case GEOGRAPHY_ERROR_CODES.cannotParentSelf:
      return 'Đơn vị không thể được chọn làm cha của chính nó.';
    case GEOGRAPHY_ERROR_CODES.invalidParentUnit:
      return 'Đơn vị cha không hợp lệ với quốc gia đã chọn.';
    case GEOGRAPHY_ERROR_CODES.unitAlreadyMerged:
      return 'Đơn vị đã được sáp nhập, không thể thao tác lại.';
    default:
      return err?.message || fallback;
  }
};

/** Thông báo lỗi chuẩn: 409 -> thông báo xung đột, 403 -> không đủ quyền, còn lại -> message backend. */
export const toastGeographyError = (err: any, fallback: string): void => {
  if (err?.status === 403) {
    toast.error('Bạn không có quyền thực hiện thao tác này.');
    return;
  }
  if (isConcurrencyConflict(err)) {
    toast.error(CONFLICT_MESSAGE);
    return;
  }
  toast.error(`Lỗi: ${describeError(err, fallback)}`);
};

// ===========================================================================
// Countries
// ===========================================================================

export const useGeographyCountries = (filter: GeographySourceFilter) => {
  return useQuery({
    queryKey: [...GEOGRAPHY_QUERY_KEY, 'countries', filter],
    queryFn: () => geographyService.getCountries(filter),
  });
};

export const useCreateGeographyCountry = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateGeographyCountryPayload) => geographyService.createCountry(payload),
    onSuccess: () => {
      toast.success('Tạo mới quốc gia thành công');
      queryClient.invalidateQueries({ queryKey: GEOGRAPHY_QUERY_KEY });
    },
    onError: (err: any) => toastGeographyError(err, 'Không thể tạo mới quốc gia.'),
  });
};

export const useUpdateGeographyCountry = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateGeographyCountryPayload }) =>
      geographyService.updateCountry(id, payload),
    onSuccess: () => {
      toast.success('Cập nhật thông tin quốc gia thành công');
      queryClient.invalidateQueries({ queryKey: GEOGRAPHY_QUERY_KEY });
    },
    onError: (err: any) => toastGeographyError(err, 'Không thể cập nhật quốc gia.'),
  });
};

export const useActivateGeographyCountry = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ChangeGeographyStatusPayload }) =>
      geographyService.activateCountry(id, payload),
    onSuccess: () => {
      toast.success('Đã kích hoạt lại quốc gia');
      queryClient.invalidateQueries({ queryKey: GEOGRAPHY_QUERY_KEY });
    },
    onError: (err: any) => toastGeographyError(err, 'Không thể kích hoạt quốc gia.'),
  });
};

export const useDeactivateGeographyCountry = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ChangeGeographyStatusPayload }) =>
      geographyService.deactivateCountry(id, payload),
    onSuccess: () => {
      toast.success('Đã ngừng sử dụng quốc gia');
      queryClient.invalidateQueries({ queryKey: GEOGRAPHY_QUERY_KEY });
    },
    onError: (err: any) => toastGeographyError(err, 'Không thể ngừng sử dụng quốc gia.'),
  });
};

// ===========================================================================
// Units
// ===========================================================================

export const useGeographyUnits = (filter: GeographyUnitFilter, options?: { enabled?: boolean }) => {
  return useQuery({
    queryKey: [...GEOGRAPHY_QUERY_KEY, 'units', filter],
    queryFn: () => geographyService.getUnits(filter),
    enabled: options?.enabled ?? true,
  });
};

export const useGeographyUnitById = (id: string | null) => {
  return useQuery({
    queryKey: [...GEOGRAPHY_QUERY_KEY, 'units', 'detail', id],
    queryFn: () => geographyService.getUnitById(id!),
    enabled: Boolean(id),
  });
};

export const useGeographyCountryById = (id: string | null) => {
  return useQuery({
    queryKey: [...GEOGRAPHY_QUERY_KEY, 'countries', 'detail', id],
    queryFn: () => geographyService.getCountryById(id!),
    enabled: Boolean(id),
  });
};

export const useGeographyUnitTree = (countryId?: string, asOf?: string) => {
  return useQuery({
    queryKey: [...GEOGRAPHY_QUERY_KEY, 'units', 'tree', countryId ?? null, asOf ?? null],
    queryFn: () => geographyService.getUnitTree(countryId, asOf),
  });
};

export const useGeographyUnitHistory = (id: string | null, page: number, pageSize: number) => {
  return useQuery({
    queryKey: [...GEOGRAPHY_QUERY_KEY, 'units', 'history', id, page, pageSize],
    queryFn: () => geographyService.getUnitHistory(id!, page, pageSize),
    enabled: Boolean(id),
  });
};

export const useResolveGeographyUnit = (id: string | null, asOf?: string) => {
  return useQuery({
    queryKey: [...GEOGRAPHY_QUERY_KEY, 'units', 'resolve', id, asOf ?? null],
    queryFn: () => geographyService.resolveUnitAsOf(id!, asOf),
    enabled: Boolean(id),
  });
};

export const useCreateGeographyUnit = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateGeographyUnitPayload) => geographyService.createUnit(payload),
    onSuccess: () => {
      toast.success('Tạo mới đơn vị địa lý thành công');
      queryClient.invalidateQueries({ queryKey: GEOGRAPHY_QUERY_KEY });
    },
    onError: (err: any) => toastGeographyError(err, 'Không thể tạo mới đơn vị địa lý.'),
  });
};

export const useUpdateGeographyUnit = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateGeographyUnitPayload }) =>
      geographyService.updateUnit(id, payload),
    onSuccess: () => {
      toast.success('Cập nhật đơn vị địa lý thành công');
      queryClient.invalidateQueries({ queryKey: GEOGRAPHY_QUERY_KEY });
    },
    onError: (err: any) => toastGeographyError(err, 'Không thể cập nhật đơn vị địa lý.'),
  });
};

export const useMergeGeographyUnit = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: MergeGeographyUnitPayload }) =>
      geographyService.mergeUnit(id, payload),
    onSuccess: () => {
      toast.success('Sáp nhập đơn vị địa lý thành công');
      queryClient.invalidateQueries({ queryKey: GEOGRAPHY_QUERY_KEY });
    },
    onError: (err: any) => toastGeographyError(err, 'Không thể sáp nhập đơn vị địa lý.'),
  });
};

export const useActivateGeographyUnit = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ChangeGeographyStatusPayload }) =>
      geographyService.activateUnit(id, payload),
    onSuccess: () => {
      toast.success('Đã kích hoạt lại đơn vị địa lý');
      queryClient.invalidateQueries({ queryKey: GEOGRAPHY_QUERY_KEY });
    },
    onError: (err: any) => toastGeographyError(err, 'Không thể kích hoạt đơn vị địa lý.'),
  });
};

export const useDeactivateGeographyUnit = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ChangeGeographyStatusPayload }) =>
      geographyService.deactivateUnit(id, payload),
    onSuccess: () => {
      toast.success('Đã ngừng sử dụng đơn vị địa lý');
      queryClient.invalidateQueries({ queryKey: GEOGRAPHY_QUERY_KEY });
    },
    onError: (err: any) => toastGeographyError(err, 'Không thể ngừng sử dụng đơn vị địa lý.'),
  });
};

// ===========================================================================
// Unit types
// ===========================================================================

export const useGeographyUnitTypes = (filter: GeographyUnitTypeFilter) => {
  return useQuery({
    queryKey: [...GEOGRAPHY_QUERY_KEY, 'unit-types', filter],
    queryFn: () => geographyService.getUnitTypes(filter),
  });
};

export const useCreateGeographyUnitType = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateGeographyUnitTypePayload) => geographyService.createUnitType(payload),
    onSuccess: () => {
      toast.success('Tạo mới loại đơn vị địa lý thành công');
      queryClient.invalidateQueries({ queryKey: GEOGRAPHY_QUERY_KEY });
    },
    onError: (err: any) => toastGeographyError(err, 'Không thể tạo mới loại đơn vị địa lý.'),
  });
};

export const useUpdateGeographyUnitType = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateGeographyUnitTypePayload }) =>
      geographyService.updateUnitType(id, payload),
    onSuccess: () => {
      toast.success('Cập nhật loại đơn vị địa lý thành công');
      queryClient.invalidateQueries({ queryKey: GEOGRAPHY_QUERY_KEY });
    },
    onError: (err: any) => toastGeographyError(err, 'Không thể cập nhật loại đơn vị địa lý.'),
  });
};

export const useActivateGeographyUnitType = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ChangeGeographyStatusPayload }) =>
      geographyService.activateUnitType(id, payload),
    onSuccess: () => {
      toast.success('Đã kích hoạt lại loại đơn vị địa lý');
      queryClient.invalidateQueries({ queryKey: GEOGRAPHY_QUERY_KEY });
    },
    onError: (err: any) => toastGeographyError(err, 'Không thể kích hoạt loại đơn vị địa lý.'),
  });
};

export const useDeactivateGeographyUnitType = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ChangeGeographyStatusPayload }) =>
      geographyService.deactivateUnitType(id, payload),
    onSuccess: () => {
      toast.success('Đã ngừng sử dụng loại đơn vị địa lý');
      queryClient.invalidateQueries({ queryKey: GEOGRAPHY_QUERY_KEY });
    },
    onError: (err: any) => toastGeographyError(err, 'Không thể ngừng sử dụng loại đơn vị địa lý.'),
  });
};

// ===========================================================================
// Sources
// ===========================================================================

export const useGeographySources = (filter: GeographySourceFilter) => {
  return useQuery({
    queryKey: [...GEOGRAPHY_QUERY_KEY, 'sources', filter],
    queryFn: () => geographyService.getSources(filter),
  });
};

export const useCreateGeographySource = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateGeographySourcePayload) => geographyService.createSource(payload),
    onSuccess: () => {
      toast.success('Tạo mới nguồn dữ liệu địa giới thành công');
      queryClient.invalidateQueries({ queryKey: GEOGRAPHY_QUERY_KEY });
    },
    onError: (err: any) => toastGeographyError(err, 'Không thể tạo mới nguồn dữ liệu địa giới.'),
  });
};

export const useUpdateGeographySource = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateGeographySourcePayload }) =>
      geographyService.updateSource(id, payload),
    onSuccess: () => {
      toast.success('Cập nhật nguồn dữ liệu địa giới thành công');
      queryClient.invalidateQueries({ queryKey: GEOGRAPHY_QUERY_KEY });
    },
    onError: (err: any) => toastGeographyError(err, 'Không thể cập nhật nguồn dữ liệu địa giới.'),
  });
};

export const useActivateGeographySource = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ChangeGeographyStatusPayload }) =>
      geographyService.activateSource(id, payload),
    onSuccess: () => {
      toast.success('Đã kích hoạt lại nguồn dữ liệu địa giới');
      queryClient.invalidateQueries({ queryKey: GEOGRAPHY_QUERY_KEY });
    },
    onError: (err: any) => toastGeographyError(err, 'Không thể kích hoạt nguồn dữ liệu địa giới.'),
  });
};

export const useDeactivateGeographySource = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ChangeGeographyStatusPayload }) =>
      geographyService.deactivateSource(id, payload),
    onSuccess: () => {
      toast.success('Đã ngừng sử dụng nguồn dữ liệu địa giới');
      queryClient.invalidateQueries({ queryKey: GEOGRAPHY_QUERY_KEY });
    },
    onError: (err: any) => toastGeographyError(err, 'Không thể ngừng sử dụng nguồn dữ liệu địa giới.'),
  });
};

// ===========================================================================
// Imports
// ===========================================================================

export const useGeographyImportBatches = (filter: GeographyImportFilter) => {
  return useQuery({
    queryKey: [...GEOGRAPHY_QUERY_KEY, 'imports', filter],
    queryFn: () => geographyService.getImportBatches(filter),
  });
};

export const useGeographyImportBatch = (batchId: string | null) => {
  return useQuery({
    queryKey: [...GEOGRAPHY_QUERY_KEY, 'imports', 'detail', batchId],
    queryFn: () => geographyService.getImportBatch(batchId!),
    enabled: Boolean(batchId),
  });
};

export const usePreviewGeographyImport = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ file, sourceId }: { file: File; sourceId?: string }) =>
      geographyService.previewImport(file, sourceId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...GEOGRAPHY_QUERY_KEY, 'imports'] });
    },
    onError: (err: any) => toastGeographyError(err, 'Không thể kiểm tra tệp import.'),
  });
};

export const useCommitGeographyImport = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (batchId: string) => geographyService.commitImport(batchId),
    onSuccess: (result) => {
      toast.success(
        `Commit thành công: ${result.createdCount} tạo mới, ${result.updateCount} cập nhật, ${result.unchangedCount} không đổi.`
      );
      queryClient.invalidateQueries({ queryKey: GEOGRAPHY_QUERY_KEY });
    },
    onError: (err: any) => toastGeographyError(err, 'Không thể commit dữ liệu import.'),
  });
};
