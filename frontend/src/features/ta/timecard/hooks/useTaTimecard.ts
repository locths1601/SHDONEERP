import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { createTaErrorToast, isTaConcurrencyConflict } from '../../shared';
import { TA_TIMECARD_FORM_ERROR_CODES, TA_TIMECARD_QUERY_KEY } from '../constants';
import { taTimecardService } from '../services/taTimecardService';
import type { RecalculateTaTimecardRequest } from '../types';
import { describeCalcRun, validateTimecardRange } from '../utils/timecard';

const TIMECARD_DAYS_QUERY_KEY = [...TA_TIMECARD_QUERY_KEY, 'days'] as const;

/** Toast lỗi của khu vực bảng công: lỗi của lệnh tính lại mà màn hình đã hiện trong banner thì không bật thêm toast. */
const taErrorToast = createTaErrorToast(TA_TIMECARD_FORM_ERROR_CODES);

/** Các dòng bảng công của một nhân viên — chỉ gọi khi đã chọn nhân viên và khoảng ngày hợp lệ (≤ 62 ngày). */
export const useTimecardDays = (employeeId: string | undefined, fromDate: string, toDate: string) =>
  useQuery({
    queryKey: [...TIMECARD_DAYS_QUERY_KEY, employeeId, fromDate, toDate],
    queryFn: () => taTimecardService.getDays(employeeId!, fromDate, toDate),
    enabled: Boolean(employeeId) && validateTimecardRange(fromDate, toDate) === null,
  });

/**
 * Tính lại bảng công. Xong thì làm mới các dòng đang xem và báo số ngày đã tính; gặp xung đột phiên bản (409) cũng
 * làm mới vì dữ liệu đang xem đã cũ.
 */
export const useRecalculateTimecard = () => {
  const queryClient = useQueryClient();
  const invalidateDays = () => queryClient.invalidateQueries({ queryKey: TIMECARD_DAYS_QUERY_KEY });
  const reportError = taErrorToast('Không thể tính lại bảng công.');
  return useMutation({
    mutationFn: (payload: RecalculateTaTimecardRequest) => taTimecardService.recalculate(payload),
    onSuccess: (run) => {
      const notice = describeCalcRun(run);
      toast[notice.kind](notice.message);
      // Trả promise để nút "Tính lại" giữ trạng thái bận tới khi lưới đã có dữ liệu mới.
      return invalidateDays();
    },
    onError: (err) => {
      if (isTaConcurrencyConflict(err)) void invalidateDays();
      reportError(err);
    },
  });
};
