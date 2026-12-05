import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { myTaCompOffService, taCompOffService } from '../services/taCompOffService';
import type { CreateTaCompOffAdjustmentPayload, TaCompOffBalanceQuery } from '../types';
import { TA_BALANCE_QUERY_KEY } from './useTaBalance';

/** Sổ nghỉ bù nằm dưới khóa của khu vực quỹ phép: đơn nghỉ / tính công invalidate `TA_BALANCE_QUERY_KEY` là đủ. */
const COMP_OFF_KEY = [...TA_BALANCE_QUERY_KEY, 'comp-off'] as const;

export const useTaCompOffBalances = (q: TaCompOffBalanceQuery, enabled = true) =>
  useQuery({
    queryKey: [...COMP_OFF_KEY, 'list', q],
    queryFn: () => taCompOffService.list(q),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useTaCompOffLedger = (employeeId?: string) =>
  useQuery({
    queryKey: [...COMP_OFF_KEY, 'ledger', employeeId],
    queryFn: () => taCompOffService.ledger(employeeId!),
    enabled: Boolean(employeeId),
  });

/** Sổ của người đăng nhập. Luôn tải lại khi mở: tính công / duyệt đơn ở khu vực khác làm sổ đổi mà khu vực này không được báo. */
export const useMyCompOffLedger = () =>
  useQuery({
    queryKey: [...COMP_OFF_KEY, 'mine'],
    queryFn: async () => (await myTaCompOffService.ledger()) ?? null,
    staleTime: 0,
    refetchOnMount: 'always',
  });

/** Điều chỉnh sổ. Lỗi (403 / kiểm tra đầu vào) hiển thị trong form của ngăn kéo, không bật toast. */
export const useAdjustTaCompOff = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateTaCompOffAdjustmentPayload) => taCompOffService.adjust(payload),
    onSuccess: () => toast.success('Đã ghi điều chỉnh sổ nghỉ bù.'),
    onSettled: () => queryClient.invalidateQueries({ queryKey: COMP_OFF_KEY }),
  });
};
