import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { legalEntityService } from '@/features/organization/services/legalEntityService';
import { createTaErrorToast, isTaConcurrencyConflict } from '../../shared';
import { TA_REQUEST_FORM_ERROR_CODES } from '../constants';
import { taApprovalLevelService } from '../services/taApprovalLevelService';
import type { SaveTaApprovalLevelRulePayload, TaApprovalLevelRuleQuery } from '../types';
import { TA_REQUESTS_QUERY_KEY } from './useTaRequests';

export const TA_APPROVAL_LEVELS_QUERY_KEY = [...TA_REQUESTS_QUERY_KEY, 'approval-levels'] as const;

const errorToast = createTaErrorToast(TA_REQUEST_FORM_ERROR_CODES);

/** Pháp nhân cho bộ lọc / form (chung cache `legal-entities-lookup` với các màn TA khác). */
export const useLegalEntityLookup = () =>
  useQuery({
    queryKey: ['legal-entities-lookup'],
    queryFn: async () => (await legalEntityService.getLookup()) || [],
    staleTime: 5 * 60 * 1000,
  });

export const useTaApprovalLevelRules = (q: TaApprovalLevelRuleQuery) =>
  useQuery({
    queryKey: [...TA_APPROVAL_LEVELS_QUERY_KEY, q],
    queryFn: () => taApprovalLevelService.list(q),
    placeholderData: keepPreviousData,
  });

/** Thêm (id null) hoặc sửa một quy tắc. Lỗi theo ô hiện trong form; 403 / 409 hiện ở banner của form. */
export const useSaveTaApprovalLevelRule = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, payload }: { id: string | null; payload: SaveTaApprovalLevelRulePayload }): Promise<void> => {
      if (id) await taApprovalLevelService.update(id, payload);
      else await taApprovalLevelService.create(payload);
    },
    onSuccess: () => toast.success('Đã lưu cấp duyệt bổ sung. Đơn đã gửi trước đó giữ nguyên chuỗi cấp cũ.'),
    onError: (err: unknown) => {
      // Banner của form đã báo 403 / 409; lỗi theo ô hiện dưới ô.
      if (!isTaConcurrencyConflict(err)) errorToast('Không thể lưu cấp duyệt bổ sung.')(err);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: TA_APPROVAL_LEVELS_QUERY_KEY }),
  });
};

/** Xóa: 409 do hộp thoại xác nhận xử lý (tải lại, hỏi lại) — không bật thêm toast. */
export const useDeleteTaApprovalLevelRule = () => {
  const queryClient = useQueryClient();
  const deleteToast = errorToast('Không xóa được cấp duyệt bổ sung.', false);
  return useMutation({
    mutationFn: ({ id, rowVersionBase64 }: { id: string; rowVersionBase64: string | null }) => taApprovalLevelService.remove(id, rowVersionBase64),
    onSuccess: () => toast.success('Đã xóa cấp duyệt bổ sung. Đơn đã gửi trước đó giữ nguyên chuỗi cấp cũ.'),
    onError: (err: unknown) => {
      if (!isTaConcurrencyConflict(err)) deleteToast(err);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: TA_APPROVAL_LEVELS_QUERY_KEY }),
  });
};
