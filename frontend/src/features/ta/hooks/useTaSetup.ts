import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { TA_FORM_ERROR_CODES } from '../constants';
import { taSetupService } from '../services/taSetupService';
import type { SaveTaLegalEntitySettingRequest, TaCatalogKey, TaSetupListFilter } from '../types';
import { TA_CONFLICT_MESSAGE, TA_FORBIDDEN_MESSAGE, asTaApiError, isTaConcurrencyConflict, isTaForbidden } from '../utils/errors';

export const TA_SETUP_QUERY_KEY = ['ta-setup'] as const;

export const useTaSetupItems = <K extends TaCatalogKey>(catalog: K, filter: TaSetupListFilter, enabled = true) =>
  useQuery({
    queryKey: [...TA_SETUP_QUERY_KEY, catalog, filter],
    queryFn: () => taSetupService.list(catalog, filter),
    enabled,
  });

/** Các mục đang dùng của một danh mục (mọi phạm vi) — làm lựa chọn tham chiếu; lọc phạm vi ở phía gọi. */
export const useTaActiveItems = <K extends TaCatalogKey>(catalog: K, enabled: boolean) =>
  useQuery({
    queryKey: [...TA_SETUP_QUERY_KEY, catalog, 'active-options'],
    queryFn: () => taSetupService.list(catalog, { includeInactive: false }),
    enabled,
    staleTime: 60 * 1000,
  });

export const useTaLegalEntitySettings = (enabled = true) =>
  useQuery({
    queryKey: [...TA_SETUP_QUERY_KEY, 'legal-entity-settings'],
    queryFn: () => taSetupService.listLegalEntitySettings(),
    enabled,
  });

/**
 * Toast lỗi chung của module TA: lỗi gắn được vào form thì để form hiển thị; 403 báo rõ không có quyền;
 * 409 xung đột phiên bản có thông báo riêng (409 nghiệp vụ như HAS_DEPENDENT_RECORDS dùng thông điệp backend).
 */
export const taErrorToast = (fallback: string, shownInForm = true) => (err: unknown) => {
  const e = asTaApiError(err);
  // Thao tác không có form (xoá, đổi trạng thái) thì luôn phải báo bằng toast.
  if (shownInForm && e.code && TA_FORM_ERROR_CODES.has(e.code)) return;
  if (isTaForbidden(err)) {
    toast.error(TA_FORBIDDEN_MESSAGE);
    return;
  }
  if (isTaConcurrencyConflict(err)) {
    toast.error(TA_CONFLICT_MESSAGE);
    return;
  }
  toast.error(e.message || fallback);
};

export const useSaveTaSetupItem = (catalog: TaCatalogKey) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, payload }: { id?: string; payload: Record<string, unknown> }): Promise<void> => {
      if (id) await taSetupService.update(catalog, id, payload);
      else await taSetupService.create(catalog, payload);
    },
    onSuccess: (_data, variables) => {
      toast.success(variables.id ? 'Đã cập nhật mục thiết lập.' : 'Đã tạo mục thiết lập.');
    },
    onError: taErrorToast('Không thể lưu mục thiết lập.'),
    onSettled: () => queryClient.invalidateQueries({ queryKey: TA_SETUP_QUERY_KEY }),
  });
};

export const useChangeTaSetupStatus = (catalog: TaCatalogKey) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, activate, rowVersionBase64 }: { id: string; activate: boolean; rowVersionBase64: string | null }) =>
      taSetupService.changeStatus(catalog, id, activate, rowVersionBase64),
    onSuccess: (_data, variables) => {
      toast.success(variables.activate ? 'Đã kích hoạt mục thiết lập.' : 'Đã ngừng sử dụng mục thiết lập.');
    },
    // HAS_DEPENDENT_RECORDS (đang được ca / mẫu khác dùng) → toast với thông điệp của backend.
    onError: taErrorToast('Không thể đổi trạng thái.', false),
    onSettled: () => queryClient.invalidateQueries({ queryKey: TA_SETUP_QUERY_KEY }),
  });
};

export const useSaveTaLegalEntitySetting = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ legalEntityId, payload }: { legalEntityId: string; payload: SaveTaLegalEntitySettingRequest }) =>
      taSetupService.saveLegalEntitySetting(legalEntityId, payload),
    onSuccess: () => {
      toast.success('Đã lưu cài đặt chấm công của pháp nhân.');
    },
    onError: taErrorToast('Không thể lưu cài đặt pháp nhân.'),
    onSettled: () => queryClient.invalidateQueries({ queryKey: TA_SETUP_QUERY_KEY }),
  });
};
