import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { createTaErrorToast } from '../../shared';
import { TA_BALANCE_FORM_ERROR_CODES } from '../constants';
import { myTaLeaveBalanceService, taLeaveBalanceService } from '../services/taBalanceService';
import type { CreateTaLeaveEntitlementPayload, TaLeaveBalanceQuery, UpdateTaLeaveEntitlementPayload } from '../types';

export const TA_BALANCE_QUERY_KEY = ['ta-balance'] as const;

/** Toast lỗi của khu vực quỹ phép: lỗi gắn được vào form thì để form hiển thị. */
const taErrorToast = createTaErrorToast(TA_BALANCE_FORM_ERROR_CODES);

/** Danh sách quỹ phép cho HR. Giữ trang trước trong lúc tải để lưới không chớp. */
export const useTaLeaveBalances = (q: TaLeaveBalanceQuery, enabled = true) =>
  useQuery({
    queryKey: [...TA_BALANCE_QUERY_KEY, 'list', q],
    queryFn: () => taLeaveBalanceService.list(q),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useTaBalanceLeaveTypes = (legalEntityId?: string, enabled = true) =>
  useQuery({
    queryKey: [...TA_BALANCE_QUERY_KEY, 'leave-types', legalEntityId ?? 'all'],
    queryFn: async () => (await taLeaveBalanceService.leaveTypes(legalEntityId)) ?? [],
    staleTime: 5 * 60 * 1000,
    enabled,
  });

/** Các dòng khai báo của một nhân viên × loại nghỉ × năm (ngăn kéo khai báo quỹ). */
export const useTaLeaveEntitlements = (employeeId?: string, leaveTypeId?: string, year?: number) =>
  useQuery({
    queryKey: [...TA_BALANCE_QUERY_KEY, 'entitlements', employeeId, leaveTypeId, year],
    queryFn: async () => (await taLeaveBalanceService.entitlements(employeeId!, leaveTypeId!, year!)) ?? [],
    enabled: Boolean(employeeId && leaveTypeId && year),
  });

/**
 * Quỹ phép của người đăng nhập. Luôn tải lại khi màn hình mở: đơn nghỉ vừa gửi / vừa được duyệt ở khu vực Đơn từ
 * làm số dư thay đổi mà khu vực này không được báo.
 */
export const useMyLeaveBalance = (year: number) =>
  useQuery({
    queryKey: [...TA_BALANCE_QUERY_KEY, 'mine', year],
    queryFn: async () => (await myTaLeaveBalanceService.list(year)) ?? [],
    staleTime: 0,
    refetchOnMount: 'always',
  });

const useInvalidateBalance = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: TA_BALANCE_QUERY_KEY });
};

export const useCreateTaLeaveEntitlement = () => {
  const invalidate = useInvalidateBalance();
  return useMutation({
    mutationFn: (payload: CreateTaLeaveEntitlementPayload) => taLeaveBalanceService.createEntitlement(payload),
    onSuccess: () => toast.success('Đã khai báo quỹ phép.'),
    onError: taErrorToast('Không thể khai báo quỹ phép.'),
    onSettled: () => invalidate(),
  });
};

export const useUpdateTaLeaveEntitlement = () => {
  const invalidate = useInvalidateBalance();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateTaLeaveEntitlementPayload }) => taLeaveBalanceService.updateEntitlement(id, payload),
    onSuccess: () => toast.success('Đã lưu quỹ phép.'),
    // Lỗi lưu (403 / 409 / khác) hiện ngay tại dòng đang sửa trong ngăn kéo, không bật thêm toast.
    // Cả khi lỗi: 409 nghĩa là dòng đang cũ → tải lại để "Tải lại mới nhất" có phiên bản mới.
    onSettled: () => invalidate(),
  });
};

// ---------------------------------------------------------------- Nhập từ Excel

/** Xem trước tệp nhập quỹ phép (không ghi gì). Lỗi hiển thị trong ngăn kéo nhập, không bật toast. */
export const usePreviewTaEntitlementImport = () => useMutation({ mutationFn: (file: File) => taLeaveBalanceService.previewImport(file) });

export const useCommitTaEntitlementImport = () => {
  const invalidate = useInvalidateBalance();
  return useMutation({
    mutationFn: (file: File) => taLeaveBalanceService.commitImport(file),
    onSuccess: (result) => {
      toast.success(`Đã nhập quỹ phép: ${result?.created ?? 0} dòng thêm mới, ${result?.updated ?? 0} dòng ghi đè.`);
      return invalidate();
    },
  });
};

export const useDownloadTaEntitlementImportTemplate = () =>
  useMutation({
    mutationFn: () => taLeaveBalanceService.downloadImportTemplate(),
    onError: taErrorToast('Không tải được file mẫu.', false),
  });
