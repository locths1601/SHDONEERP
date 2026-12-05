import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { createTaErrorToast } from '../../shared';
import { TA_PERIOD_CONFIRMATIONS_QUERY_KEY, TA_PERIODS_QUERY_KEY } from '../constants';
import { taPeriodConfirmationService } from '../services/taPeriodConfirmationService';
import type { DisputeTimecardPayload, TaMyConfirmation, TaPeriodConfirmation, TaPeriodConfirmationQuery } from '../types';

/** Lỗi xác nhận công luôn báo bằng toast (hộp thoại tự kiểm ô nhập trước khi gửi); 409 do hộp thoại xử lý (tải lại). */
const taErrorToast = createTaErrorToast(new Set<string>());

/** Tiến độ xác nhận của một kỳ (HR). Không tự thử lại: 403 / 404 là câu trả lời. */
export const useTaPeriodConfirmationSummary = (periodId: string | undefined) =>
  useQuery({
    queryKey: [...TA_PERIOD_CONFIRMATIONS_QUERY_KEY, 'summary', periodId],
    queryFn: () => taPeriodConfirmationService.summary(periodId!),
    enabled: Boolean(periodId),
    retry: false,
  });

/** Các dòng xác nhận của một kỳ (HR), lọc trạng thái / tìm nhân viên, phân trang phía máy chủ. */
export const useTaPeriodConfirmations = (periodId: string | undefined, q: TaPeriodConfirmationQuery) =>
  useQuery({
    queryKey: [...TA_PERIOD_CONFIRMATIONS_QUERY_KEY, 'list', periodId, q],
    queryFn: () => taPeriodConfirmationService.list(periodId!, q),
    enabled: Boolean(periodId),
    placeholderData: keepPreviousData,
    retry: false,
  });

/** Xác nhận công của chính người đăng nhập ("Công của tôi"). */
export const useMyTimecardConfirmations = () =>
  useQuery({
    queryKey: [...TA_PERIOD_CONFIRMATIONS_QUERY_KEY, 'mine'],
    queryFn: () => taPeriodConfirmationService.mine(),
    staleTime: 30 * 1000,
  });

const useInvalidateConfirmations = () => {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: TA_PERIOD_CONFIRMATIONS_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: TA_PERIODS_QUERY_KEY }),
    ]);
};

/** HR xử lý một khiếu nại (ghi chú bắt buộc). */
export const useResolveConfirmation = () => {
  const invalidate = useInvalidateConfirmations();
  return useMutation({
    mutationFn: ({ row, note }: { row: TaPeriodConfirmation; note: string }) =>
      taPeriodConfirmationService.resolve(row.id, { resolutionNote: note, rowVersionBase64: row.rowVersionBase64 }),
    onSuccess: (_r, { row }) => toast.success(`Đã xử lý khiếu nại của ${row.employeeName}.`),
    onError: taErrorToast('Không thể ghi kết quả xử lý khiếu nại.', false),
    onSettled: () => invalidate(),
  });
};

/** Nhân viên xác nhận bảng công của một kỳ. */
export const useConfirmMyTimecard = () => {
  const invalidate = useInvalidateConfirmations();
  return useMutation({
    mutationFn: (c: TaMyConfirmation) => taPeriodConfirmationService.confirm(c.periodId),
    onSuccess: (_r, c) => toast.success(`Đã xác nhận bảng công kỳ ${c.periodCode}.`),
    onError: taErrorToast('Không thể xác nhận bảng công.', false),
    onSettled: () => invalidate(),
  });
};

/** Nhân viên khiếu nại các ngày cụ thể của kỳ. */
export const useDisputeMyTimecard = () => {
  const invalidate = useInvalidateConfirmations();
  return useMutation({
    mutationFn: ({ c, payload }: { c: TaMyConfirmation; payload: DisputeTimecardPayload }) => taPeriodConfirmationService.dispute(c.periodId, payload),
    onSuccess: (_r, { c }) => toast.success(`Đã gửi khiếu nại bảng công kỳ ${c.periodCode}. Phòng Nhân sự sẽ xử lý.`),
    onError: taErrorToast('Không thể gửi khiếu nại.', false),
    onSettled: () => invalidate(),
  });
};
