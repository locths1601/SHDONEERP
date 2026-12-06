import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { eofficeSettingService } from '../services/eofficeSettingService';
import type { SaveEOfficeLegalEntitySettingRequest } from '../types';

export const EOFFICE_SETTING_KEYS = {
  all: ['eoffice-settings'] as const,
  legalEntities: ['eoffice-settings', 'legal-entities'] as const,
};

const noRetryOn4xx = (count: number, err: unknown) => {
  const s = (err as { status?: number })?.status;
  return !(s === 403 || s === 404) && count < 1;
};

export const useEOfficeLegalEntitySettings = () =>
  useQuery({
    queryKey: EOFFICE_SETTING_KEYS.legalEntities,
    queryFn: () => eofficeSettingService.listLegalEntitySettings(),
    retry: noRetryOn4xx,
  });

/** Lỗi lưu (403, 409, kiểm tra dữ liệu) hiển thị trong ngăn kéo qua `MutationErrorBanner`, không bắn toast. */
export const useSaveEOfficeLegalEntitySetting = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ legalEntityId, payload }: { legalEntityId: string; payload: SaveEOfficeLegalEntitySettingRequest }) =>
      eofficeSettingService.saveLegalEntitySetting(legalEntityId, payload),
    onSuccess: () => {
      toast.success('Đã lưu cài đặt Văn phòng số của pháp nhân.');
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: EOFFICE_SETTING_KEYS.all }),
  });
};
