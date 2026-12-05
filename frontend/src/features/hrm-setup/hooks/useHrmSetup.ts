import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FIELD_ERROR_CODES } from '../constants';
import { hrmSetupService } from '../services/hrmSetupService';
import type { HrmSetupCatalogKey, HrmSetupListFilter } from '../types';

export const HRM_SETUP_QUERY_KEY = ['hrm-setup'] as const;

export const useHrmSetupItems = (catalog: HrmSetupCatalogKey, filter: HrmSetupListFilter) =>
  useQuery({
    queryKey: [...HRM_SETUP_QUERY_KEY, catalog, filter],
    queryFn: () => hrmSetupService.list(catalog, filter),
  });

/** Các mục đang dùng của một danh mục — làm lựa chọn cho trường 'lookup' (vd. nhóm lý do, nhóm chức danh). */
export const useActiveLookupItems = (catalog: HrmSetupCatalogKey | undefined, enabled: boolean) =>
  useQuery({
    queryKey: [...HRM_SETUP_QUERY_KEY, catalog, 'active-options'],
    queryFn: () => hrmSetupService.list(catalog!, { includeInactive: false }),
    enabled: enabled && Boolean(catalog),
    staleTime: 60 * 1000,
  });

const errorToast = (fallback: string) => (err: any) => {
  if (FIELD_ERROR_CODES.has(err?.code)) return; // form tự hiển thị dưới trường liên quan
  if (err?.status === 409 && err?.code === 'CONCURRENCY_CONFLICT') {
    toast.error('Dữ liệu đã bị người khác thay đổi. Danh sách đã được tải lại, vui lòng thao tác lại.');
    return;
  }
  toast.error(err?.message || fallback);
};

export const useSaveHrmSetupItem = (catalog: HrmSetupCatalogKey) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, payload }: { id?: string; payload: Record<string, unknown> }): Promise<void> => {
      if (id) await hrmSetupService.update(catalog, id, payload);
      else await hrmSetupService.create(catalog, payload);
    },
    onSuccess: (_data, variables) => {
      toast.success(variables.id ? 'Đã cập nhật mục danh mục.' : 'Đã tạo mục danh mục.');
    },
    onError: errorToast('Không thể lưu mục danh mục.'),
    onSettled: () => queryClient.invalidateQueries({ queryKey: HRM_SETUP_QUERY_KEY }),
  });
};

export const useChangeHrmSetupStatus = (catalog: HrmSetupCatalogKey) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, activate, rowVersionBase64 }: { id: string; activate: boolean; rowVersionBase64: string | null }) =>
      hrmSetupService.changeStatus(catalog, id, activate, rowVersionBase64),
    onSuccess: (_data, variables) => {
      toast.success(variables.activate ? 'Đã kích hoạt mục danh mục.' : 'Đã ngừng sử dụng mục danh mục.');
    },
    onError: errorToast('Không thể đổi trạng thái.'),
    onSettled: () => queryClient.invalidateQueries({ queryKey: HRM_SETUP_QUERY_KEY }),
  });
};
