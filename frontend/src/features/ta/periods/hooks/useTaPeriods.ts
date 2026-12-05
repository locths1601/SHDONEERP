import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { createTaErrorToast } from '../../shared';
import { PERIOD_STATUS_META, TA_PERIOD_FORM_ERROR_CODES, TA_PERIODS_QUERY_KEY } from '../constants';
import { taPeriodService } from '../services/taPeriodService';
import type { CreateTaPeriodPayload, TaPeriodQuery, TransitionTaPeriodPayload } from '../types';

/** Toast lỗi của khu vực kỳ công: lỗi gắn được vào ô của form tạo kỳ thì để form hiển thị. */
const taErrorToast = createTaErrorToast(TA_PERIOD_FORM_ERROR_CODES);

/** Danh sách kỳ công. Giữ trang trước trong lúc tải để lưới không chớp. */
export const useTaPeriods = (q: TaPeriodQuery, enabled = true) =>
  useQuery({
    queryKey: [...TA_PERIODS_QUERY_KEY, 'list', q],
    queryFn: () => taPeriodService.list(q),
    placeholderData: keepPreviousData,
    enabled,
  });

/** Một kỳ (vd. bộ lọc "theo kỳ" của bảng công). Không tự thử lại: 403 / 404 là câu trả lời. */
export const useTaPeriod = (id: string | undefined) =>
  useQuery({
    queryKey: [...TA_PERIODS_QUERY_KEY, 'one', id],
    queryFn: () => taPeriodService.getById(id!),
    enabled: Boolean(id),
    retry: false,
    staleTime: 60 * 1000,
  });

/** Kỳ kế tiếp đề xuất cho form tạo kỳ của một pháp nhân. */
export const useTaPeriodProposal = (legalEntityId: string | undefined, enabled = true) =>
  useQuery({
    queryKey: [...TA_PERIODS_QUERY_KEY, 'proposal', legalEntityId],
    queryFn: () => taPeriodService.proposal(legalEntityId!),
    enabled: Boolean(legalEntityId) && enabled,
    retry: false,
    staleTime: 0,
  });

const useInvalidatePeriods = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: TA_PERIODS_QUERY_KEY });
};

export const useCreateTaPeriod = () => {
  const invalidate = useInvalidatePeriods();
  return useMutation({
    mutationFn: (payload: CreateTaPeriodPayload) => taPeriodService.create(payload),
    onSuccess: (created, payload) =>
      toast.success(
        created?.linkedDayCount
          ? `Đã tạo kỳ công ${payload.code.trim()} và gắn ${created.linkedDayCount} ngày công đã tính vào kỳ.`
          : `Đã tạo kỳ công ${payload.code.trim()}.`
      ),
    onError: taErrorToast('Không thể tạo kỳ công.'),
    onSettled: () => invalidate(),
  });
};

/**
 * Chuyển trạng thái kỳ (mở xác nhận / quản lý duyệt / khóa / mở lại). Lỗi nghiệp vụ (còn đơn vị chưa duyệt, còn khiếu nại…)
 * báo bằng toast; 409 xung đột phiên bản do hộp thoại xử lý (tải lại, giữ hộp thoại mở) nên vẫn tải lại danh sách.
 */
export const useTransitionTaPeriod = () => {
  const invalidate = useInvalidatePeriods();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; code: string; payload: TransitionTaPeriodPayload }) => taPeriodService.transition(id, payload),
    onSuccess: (_r, { code, payload }) =>
      toast.success(payload.toStatus === 'Open' ? `Đã mở lại kỳ công ${code}.` : `Kỳ công ${code}: ${PERIOD_STATUS_META[payload.toStatus].label}.`),
    onError: taErrorToast('Không thể chuyển trạng thái kỳ công.', false),
    onSettled: () => invalidate(),
  });
};
