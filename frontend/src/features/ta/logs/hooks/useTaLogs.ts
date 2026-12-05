import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { createTaErrorToast } from '../../shared';
import { TA_LOG_FORM_ERROR_CODES } from '../constants';
import { taLogService } from '../services/taLogService';
import type { SaveTaEmployeeTimeProfileRequest, TaEmployeeTimeProfileQuery } from '../types';

export const TA_LOGS_QUERY_KEY = ['ta-logs'] as const;

/** Toast lỗi của khu vực log chấm công: lỗi gắn được vào form thì để form hiển thị. */
const taErrorToast = createTaErrorToast(TA_LOG_FORM_ERROR_CODES);

/** Hồ sơ chấm công (mỗi dòng một nhân viên). Giữ trang trước trong lúc tải để lưới không chớp. */
export const useTaProfiles = (q: TaEmployeeTimeProfileQuery, enabled = true) =>
  useQuery({
    queryKey: [...TA_LOGS_QUERY_KEY, 'profiles', q],
    queryFn: () => taLogService.listProfiles(q),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useSaveTaProfile = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ employeeId, payload }: { employeeId: string; payload: SaveTaEmployeeTimeProfileRequest }) =>
      taLogService.saveProfile(employeeId, payload),
    onSuccess: () => toast.success('Đã lưu hồ sơ chấm công.'),
    onError: taErrorToast('Không thể lưu hồ sơ chấm công.'),
    // Cả khi lỗi: 409 nghĩa là danh sách đang cũ → tải lại để "Tải lại mới nhất" có phiên bản mới.
    onSettled: () => queryClient.invalidateQueries({ queryKey: TA_LOGS_QUERY_KEY }),
  });
};
