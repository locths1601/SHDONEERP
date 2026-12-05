import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { createTaErrorToast, isTaConcurrencyConflict } from '../../shared';
import { TA_LOG_FORM_ERROR_CODES } from '../constants';
import { taLogService } from '../services/taLogService';
import type { AddTaManualLogRequest, SaveTaEmployeeTimeProfileRequest, TaAttendanceLogQuery, TaEmployeeTimeProfileQuery } from '../types';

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

// ---------------------------------------------------------------- Log chấm công

/** Log chấm công (kể cả log đã hủy). Giữ trang trước trong lúc tải để lưới không chớp. */
export const useTaAttendanceLogs = (q: TaAttendanceLogQuery, enabled = true) =>
  useQuery({
    queryKey: [...TA_LOGS_QUERY_KEY, 'logs', q],
    queryFn: () => taLogService.listLogs(q),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useAddTaLog = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: AddTaManualLogRequest) => taLogService.addLog(payload),
    onSuccess: () => toast.success('Đã thêm log chấm công.'),
    onError: taErrorToast('Không thể thêm log chấm công.'),
    onSettled: () => queryClient.invalidateQueries({ queryKey: TA_LOGS_QUERY_KEY }),
  });
};

export const useVoidTaLog = () => {
  const queryClient = useQueryClient();
  const errorToast = taErrorToast('Không thể hủy log chấm công.', false);
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => taLogService.voidLog(id, { reason }),
    onSuccess: () => toast.success('Đã hủy log chấm công.'),
    // "Người khác vừa hủy log này" do hộp thoại xác nhận xử lý (tải lại rồi báo) — không bật thêm toast lỗi.
    onError: (err: unknown) => {
      if (!isTaConcurrencyConflict(err)) errorToast(err);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: TA_LOGS_QUERY_KEY }),
  });
};
