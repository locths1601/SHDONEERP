import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { createTaErrorToast, isTaConcurrencyConflict } from '../../shared';
import { TA_TIMECARD_FORM_ERROR_CODES, TA_TIMECARD_QUERY_KEY } from '../constants';
import { taTimecardService } from '../services/taTimecardService';
import type { RecalculateTaTimecardRequest, StartTaCalcRunRequest, TaCalcRunQuery, TaTimecardGridQuery } from '../types';
import { calcRunPollInterval } from '../utils/calcRuns';
import { describeCalcRun, validateTimecardRange } from '../utils/timecard';

const TIMECARD_DAYS_QUERY_KEY = [...TA_TIMECARD_QUERY_KEY, 'days'] as const;

/** Toast lỗi của khu vực bảng công: lỗi của lệnh tính lại mà màn hình đã hiện trong banner thì không bật thêm toast. */
const taErrorToast = createTaErrorToast(TA_TIMECARD_FORM_ERROR_CODES);

/**
 * Lưới bảng công (nhân viên × ngày). Giữ dữ liệu trang / tháng trước trong lúc tải (`isPlaceholderData`) để lưới không chớp.
 */
export const useTimecardGrid = (q: TaTimecardGridQuery) =>
  useQuery({
    queryKey: [...TA_TIMECARD_QUERY_KEY, 'grid', q],
    queryFn: () => taTimecardService.getGrid(q),
    placeholderData: keepPreviousData,
    enabled: validateTimecardRange(q.fromDate, q.toDate) === null,
  });

/**
 * Chi tiết một ngày công. `debug` = true là một truy vấn RIÊNG (server kiểm quyền ta.timecard.manage) — chỉ bật khi người
 * dùng mở tab Debug. Không tự thử lại: 403 / 404 là câu trả lời, không phải sự cố.
 */
export const useTimecardDayDetail = (employeeId: string | undefined, date: string | undefined, options: { debug?: boolean; enabled?: boolean } = {}) =>
  useQuery({
    queryKey: [...TA_TIMECARD_QUERY_KEY, 'day', employeeId, date, options.debug ? 'debug' : 'detail'],
    queryFn: () => taTimecardService.getDay(employeeId!, date!, Boolean(options.debug)),
    enabled: Boolean(employeeId && date) && options.enabled !== false,
    retry: false,
  });

/** Các dòng bảng công của một nhân viên — chỉ gọi khi đã chọn nhân viên và khoảng ngày hợp lệ (≤ 62 ngày). */
export const useTimecardDays = (employeeId: string | undefined, fromDate: string, toDate: string, enabled = true) =>
  useQuery({
    queryKey: [...TIMECARD_DAYS_QUERY_KEY, employeeId, fromDate, toDate],
    queryFn: () => taTimecardService.getDays(employeeId!, fromDate, toDate),
    enabled: enabled && Boolean(employeeId) && validateTimecardRange(fromDate, toDate) === null,
  });

/**
 * Tính lại bảng công. Xong thì làm mới MỌI truy vấn bảng công đang xem (lưới, chi tiết ngày, dòng theo nhân viên) và báo
 * số ngày đã tính; gặp xung đột phiên bản (409) cũng làm mới vì dữ liệu đang xem đã cũ.
 */
export const useRecalculateTimecard = () => {
  const queryClient = useQueryClient();
  const invalidateTimecard = () => queryClient.invalidateQueries({ queryKey: TA_TIMECARD_QUERY_KEY });
  const reportError = taErrorToast('Không thể tính lại bảng công.');
  return useMutation({
    mutationFn: (payload: RecalculateTaTimecardRequest) => taTimecardService.recalculate(payload),
    onSuccess: (run) => {
      const notice = describeCalcRun(run);
      toast[notice.kind](notice.message);
      // Trả promise để nút "Tính lại" giữ trạng thái bận tới khi màn hình đã có dữ liệu mới.
      return invalidateTimecard();
    },
    onError: (err) => {
      if (isTaConcurrencyConflict(err)) void invalidateTimecard();
      reportError(err);
    },
  });
};

// ------------------------------------------------------------------ Tính lại nền + danh sách lần chạy — T17

const CALC_RUNS_QUERY_KEY = [...TA_TIMECARD_QUERY_KEY, 'runs'] as const;

/**
 * Danh sách lần tính công. Còn lần chạy đang chờ / đang chạy thì tự làm mới mỗi 3 giây (tiến độ tăng sau mỗi lô); xong hết thì
 * thôi. 403 là câu trả lời, không tự thử lại.
 */
export const useCalcRuns = (q: TaCalcRunQuery) =>
  useQuery({
    queryKey: [...CALC_RUNS_QUERY_KEY, q],
    queryFn: () => taTimecardService.getRuns(q),
    placeholderData: keepPreviousData,
    refetchInterval: (query) => calcRunPollInterval(query.state.data?.items),
    retry: false,
  });

/**
 * Xếp hàng một lần tính lại nền. Xong thì làm mới danh sách lần chạy (lần chạy mới hiện ở đầu, trạng thái "Đang chờ"); bảng
 * công chỉ đổi khi worker xử lý xong, nên không làm mới lưới ở đây.
 */
export const useStartCalcRun = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: StartTaCalcRunRequest) => taTimecardService.startRun(payload),
    onSuccess: () => {
      toast.success('Đã xếp hàng tính lại. Tiến độ hiện ở danh sách lần chạy.');
      return queryClient.invalidateQueries({ queryKey: CALC_RUNS_QUERY_KEY });
    },
  });
};
