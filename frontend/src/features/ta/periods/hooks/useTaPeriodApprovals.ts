import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { createTaErrorToast } from '../../shared';
import { TA_PERIOD_APPROVALS_QUERY_KEY, TA_PERIODS_QUERY_KEY } from '../constants';
import { taPeriodApprovalService } from '../services/taPeriodApprovalService';
import type { TaPeriodApproval, TaPeriodApprovalSyncResult } from '../types';

/** Toast lỗi của bảng công đơn vị; 409 xung đột phiên bản do hộp thoại xử lý (tải lại, giữ hộp thoại). */
const taErrorToast = createTaErrorToast(new Set<string>());

/** Các đơn vị duyệt của một kỳ (HR). Không tự thử lại: 403 / 404 là câu trả lời. */
export const useTaPeriodApprovals = (periodId: string | undefined) =>
  useQuery({
    queryKey: [...TA_PERIOD_APPROVALS_QUERY_KEY, 'period', periodId],
    queryFn: () => taPeriodApprovalService.listByPeriod(periodId!),
    enabled: Boolean(periodId),
    retry: false,
  });

/** Bảng công đơn vị đang chờ người đăng nhập duyệt (hộp "Chờ tôi duyệt"). */
export const useMyTimecardApprovals = () =>
  useQuery({
    queryKey: [...TA_PERIOD_APPROVALS_QUERY_KEY, 'mine'],
    queryFn: () => taPeriodApprovalService.inbox(),
    staleTime: 30 * 1000,
  });

/** Tổng công từng nhân viên của một đơn vị duyệt. */
export const useTimecardApprovalEmployees = (id: string | undefined) =>
  useQuery({
    queryKey: [...TA_PERIOD_APPROVALS_QUERY_KEY, 'employees', id],
    queryFn: () => taPeriodApprovalService.employees(id!),
    enabled: Boolean(id),
    retry: false,
  });

const useInvalidateApprovals = () => {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: TA_PERIOD_APPROVALS_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: TA_PERIODS_QUERY_KEY }),
    ]);
};

/** Duyệt / từ chối một đơn vị (từ chối bắt buộc lý do — hộp thoại kiểm trước, máy chủ kiểm lại). */
export const useDecideTimecardApproval = () => {
  const invalidate = useInvalidateApprovals();
  return useMutation({
    mutationFn: ({ approval, approve, comment }: { approval: TaPeriodApproval; approve: boolean; comment?: string | null }) => {
      const payload = { comment: comment || null, rowVersionBase64: approval.rowVersionBase64 };
      return approve ? taPeriodApprovalService.approve(approval.id, payload) : taPeriodApprovalService.reject(approval.id, payload);
    },
    onSuccess: (_r, { approval, approve }) =>
      toast.success(`${approve ? 'Đã duyệt' : 'Đã từ chối'} bảng công ${approval.orgUnitName} — kỳ ${approval.periodCode}.`),
    onError: taErrorToast('Không thể ghi quyết định duyệt bảng công.', false),
    onSettled: () => invalidate(),
  });
};

/** HR gửi duyệt lại một đơn vị bị từ chối. */
export const useResubmitTimecardApproval = () => {
  const invalidate = useInvalidateApprovals();
  return useMutation({
    mutationFn: (approval: TaPeriodApproval) => taPeriodApprovalService.resubmit(approval.id, approval.rowVersionBase64),
    onSuccess: (_r, approval) => toast.success(`Đã gửi duyệt lại bảng công ${approval.orgUnitName}.`),
    onError: taErrorToast('Không thể gửi duyệt lại bảng công đơn vị.', false),
    onSettled: () => invalidate(),
  });
};

/** Thông báo kết quả cập nhật đơn vị duyệt. */
export function syncResultMessage(r: TaPeriodApprovalSyncResult | undefined): string {
  if (!r || (r.addedEmployeeCount === 0 && r.createdApprovalCount === 0)) return 'Mọi nhân viên có ngày công đã thuộc một đơn vị duyệt.';
  const parts = [`thêm ${r.addedEmployeeCount} nhân viên`];
  if (r.createdApprovalCount > 0) parts.push(`tạo ${r.createdApprovalCount} đơn vị duyệt mới`);
  if (r.resetApprovalCount > 0) parts.push(`${r.resetApprovalCount} đơn vị đã duyệt quay về chờ duyệt`);
  const tail = r.employeesWithoutUnitCount > 0 ? ` Còn ${r.employeesWithoutUnitCount} nhân viên chưa có đơn vị — cập nhật phân công rồi thử lại.` : '';
  return `Đã cập nhật đơn vị duyệt: ${parts.join(', ')}.${tail}`;
}

/** HR đưa nhân viên mới có ngày công trong kỳ vào đơn vị duyệt của họ. */
export const useSyncTimecardApprovals = () => {
  const invalidate = useInvalidateApprovals();
  return useMutation({
    mutationFn: (periodId: string) => taPeriodApprovalService.sync(periodId),
    onSuccess: (r) => toast.success(syncResultMessage(r)),
    onError: taErrorToast('Không thể cập nhật đơn vị duyệt.'),
    onSettled: () => invalidate(),
  });
};
