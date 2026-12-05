import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { createTaErrorToast } from '../../shared';
import { TA_REQUEST_FORM_ERROR_CODES } from '../constants';
import { myTaRequestService, taLeaveRequestService, taMissionRequestService, taRequestAttachmentService } from '../services/taRequestsService';
import type {
  CreateLeaveRequestPayload,
  CreateMissionRequestPayload,
  CreateMyLeaveRequestPayload,
  CreateMyMissionRequestPayload,
  MyLeaveRequestQuery,
  MyTaRequestQuery,
  TaListedRequestType,
  TaMissionRequestQuery,
  TaRequestAttachmentFile,
  TaLeaveRequestQuery,
  TaRequestCancelPayload,
  TaRequestDecisionPayload,
  TaRequestScope,
} from '../types';

export const TA_REQUESTS_QUERY_KEY = ['ta-requests'] as const;

/** Toast lỗi của khu vực đơn từ: lỗi mà form / hộp thoại đã hiển thị thì không bật thêm toast. */
const requestErrorToast = createTaErrorToast(TA_REQUEST_FORM_ERROR_CODES);

// ------------------------------------------------------------------ Đọc

export const useMyLeaveRequests = (q: MyLeaveRequestQuery, enabled = true) =>
  useQuery({
    queryKey: [...TA_REQUESTS_QUERY_KEY, 'leave', 'mine', q],
    queryFn: () => myTaRequestService.listLeave(q),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useHrLeaveRequests = (q: TaLeaveRequestQuery, enabled = true) =>
  useQuery({
    queryKey: [...TA_REQUESTS_QUERY_KEY, 'leave', 'hr', q],
    queryFn: () => taLeaveRequestService.list(q),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useLeaveRequestDetail = (scope: TaRequestScope, id: string | null | undefined) =>
  useQuery({
    queryKey: [...TA_REQUESTS_QUERY_KEY, 'leave', 'detail', scope, id],
    queryFn: () => (scope === 'hr' ? taLeaveRequestService.get(id!) : myTaRequestService.getLeave(id!)),
    enabled: Boolean(id),
  });

/** Loại nghỉ chọn được: 'me' = của chính mình; 'hr' = của nhân viên được chọn (chưa chọn thì chưa tải). */
export const useLeaveTypeOptions = (scope: TaRequestScope, employeeId: string | undefined, enabled = true) =>
  useQuery({
    queryKey: [...TA_REQUESTS_QUERY_KEY, 'leave-types', scope, employeeId ?? 'me'],
    queryFn: () => (scope === 'hr' ? taLeaveRequestService.leaveTypeOptions(employeeId!) : myTaRequestService.leaveTypeOptions()),
    enabled: enabled && (scope === 'me' || Boolean(employeeId)),
    staleTime: 5 * 60 * 1000,
  });

/** Đơn TA đang chờ người đăng nhập duyệt (mọi loại đơn). */
export const usePendingTaRequests = () =>
  useQuery({
    queryKey: [...TA_REQUESTS_QUERY_KEY, 'inbox'],
    queryFn: () => myTaRequestService.approvals(),
  });

// ------------------------------------------------------------------ Ghi

const useInvalidateRequests = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: TA_REQUESTS_QUERY_KEY });
};

export const useCreateLeaveRequest = (scope: TaRequestScope) => {
  const invalidate = useInvalidateRequests();
  return useMutation({
    mutationFn: (payload: CreateMyLeaveRequestPayload | CreateLeaveRequestPayload) =>
      scope === 'hr' ? taLeaveRequestService.create(payload as CreateLeaveRequestPayload) : myTaRequestService.createLeave(payload),
    onSuccess: (result) => {
      if (result.status === 'Draft') toast.success('Đã lưu đơn nghỉ ở dạng nháp. Đơn chưa được gửi duyệt.');
      else if (result.approverUserId) toast.success('Đã gửi đơn nghỉ tới quản lý trực tiếp.');
      else toast.success('Đã gửi đơn nghỉ. Chưa xác định được quản lý trực tiếp nên đơn chuyển cho Phòng Nhân sự duyệt.');
    },
    onError: requestErrorToast('Không thể lưu đơn nghỉ.'),
    onSettled: invalidate,
  });
};

/** Tải tệp lên cho đơn sắp lập. Đường HR kiểm quyền lập thay của ĐÚNG loại đơn (`requestType`, mặc định đơn nghỉ). */
export const useUploadRequestAttachment = (scope: TaRequestScope, requestType: TaListedRequestType = 'Leave') =>
  useMutation({
    mutationFn: ({ file, employeeId }: { file: File; employeeId?: string }) => {
      if (scope !== 'hr') return myTaRequestService.uploadAttachment(file);
      return requestType === 'Mission' ? taMissionRequestService.uploadAttachment(employeeId!, file) : taLeaveRequestService.uploadAttachment(employeeId!, file);
    },
    onError: requestErrorToast('Không tải được tệp đính kèm.', false),
  });

export const useSubmitLeaveRequest = (scope: TaRequestScope) => {
  const invalidate = useInvalidateRequests();
  return useMutation({
    mutationFn: ({ id, rowVersionBase64 }: { id: string; rowVersionBase64: string }) =>
      scope === 'hr' ? taLeaveRequestService.submit(id, rowVersionBase64) : myTaRequestService.submitLeave(id, rowVersionBase64),
    onSuccess: () => toast.success('Đã gửi duyệt đơn nghỉ.'),
    // Gửi từ ngăn chi tiết (không có form): mọi lỗi — kể cả thiếu tệp đính kèm, chồng lấn — phải báo bằng toast.
    onError: requestErrorToast('Không thể gửi duyệt đơn nghỉ.', false),
    onSettled: invalidate,
  });
};

export const useDecideLeaveRequest = (scope: TaRequestScope) => {
  const invalidate = useInvalidateRequests();
  return useMutation({
    mutationFn: ({ id, approve, payload }: { id: string; approve: boolean; payload: TaRequestDecisionPayload }) => {
      if (scope === 'hr') return approve ? taLeaveRequestService.approve(id, payload) : taLeaveRequestService.reject(id, payload);
      return approve ? myTaRequestService.approveLeave(id, payload) : myTaRequestService.rejectLeave(id, payload);
    },
    onSuccess: (_d, variables) => toast.success(variables.approve ? 'Đã duyệt đơn nghỉ.' : 'Đã từ chối đơn nghỉ.'),
    onError: requestErrorToast('Không thể lưu quyết định.'),
    onSettled: invalidate,
  });
};

export const useCancelLeaveRequest = (scope: TaRequestScope) => {
  const invalidate = useInvalidateRequests();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: TaRequestCancelPayload }) =>
      scope === 'hr' ? taLeaveRequestService.cancel(id, payload) : myTaRequestService.cancelLeave(id, payload),
    onSuccess: () => toast.success('Đã hủy đơn nghỉ.'),
    onError: requestErrorToast('Không thể hủy đơn nghỉ.'),
    onSettled: invalidate,
  });
};

// ------------------------------------------------------------------ Mọi loại đơn: đơn của tôi, tệp đính kèm

/** "Đơn của tôi": đơn nghỉ và đơn công tác của chính người đăng nhập trong một danh sách. */
export const useMyRequests = (q: MyTaRequestQuery, enabled = true) =>
  useQuery({
    queryKey: [...TA_REQUESTS_QUERY_KEY, 'mine', q],
    queryFn: () => myTaRequestService.listMine(q),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useRequestAttachments = (scope: TaRequestScope, requestType: TaListedRequestType, requestId: string | null | undefined, enabled = true) =>
  useQuery({
    queryKey: [...TA_REQUESTS_QUERY_KEY, 'attachments', scope, requestType, requestId],
    queryFn: () => taRequestAttachmentService.list(scope, requestType, requestId!),
    enabled: enabled && Boolean(requestId),
  });

export const useDownloadRequestAttachment = (scope: TaRequestScope, requestType: TaListedRequestType, requestId: string) =>
  useMutation({
    mutationFn: (file: TaRequestAttachmentFile) => taRequestAttachmentService.download(scope, requestType, requestId, file),
    onError: requestErrorToast('Không tải được tệp đính kèm.', false),
  });

// ------------------------------------------------------------------ Đơn công tác

export const useHrMissionRequests = (q: TaMissionRequestQuery, enabled = true) =>
  useQuery({
    queryKey: [...TA_REQUESTS_QUERY_KEY, 'mission', 'hr', q],
    queryFn: () => taMissionRequestService.list(q),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useMissionRequestDetail = (scope: TaRequestScope, id: string | null | undefined) =>
  useQuery({
    queryKey: [...TA_REQUESTS_QUERY_KEY, 'mission', 'detail', scope, id],
    queryFn: () => (scope === 'hr' ? taMissionRequestService.get(id!) : myTaRequestService.getMission(id!)),
    enabled: Boolean(id),
  });

export const useCreateMissionRequest = (scope: TaRequestScope) => {
  const invalidate = useInvalidateRequests();
  return useMutation({
    mutationFn: (payload: CreateMyMissionRequestPayload | CreateMissionRequestPayload) =>
      scope === 'hr' ? taMissionRequestService.create(payload as CreateMissionRequestPayload) : myTaRequestService.createMission(payload),
    onSuccess: (result) => {
      if (result.status === 'Draft') toast.success('Đã lưu đơn công tác ở dạng nháp. Đơn chưa được gửi duyệt.');
      else if (result.approverUserId) toast.success('Đã gửi đơn công tác tới quản lý trực tiếp.');
      else toast.success('Đã gửi đơn công tác. Chưa xác định được quản lý trực tiếp nên đơn chuyển cho Phòng Nhân sự duyệt.');
    },
    onError: requestErrorToast('Không thể lưu đơn công tác.'),
    onSettled: invalidate,
  });
};

export const useSubmitMissionRequest = (scope: TaRequestScope) => {
  const invalidate = useInvalidateRequests();
  return useMutation({
    mutationFn: ({ id, rowVersionBase64 }: { id: string; rowVersionBase64: string }) =>
      scope === 'hr' ? taMissionRequestService.submit(id, rowVersionBase64) : myTaRequestService.submitMission(id, rowVersionBase64),
    onSuccess: () => toast.success('Đã gửi duyệt đơn công tác.'),
    // Gửi từ ngăn chi tiết (không có form): mọi lỗi — kể cả chồng lấn — phải báo bằng toast.
    onError: requestErrorToast('Không thể gửi duyệt đơn công tác.', false),
    onSettled: invalidate,
  });
};

export const useDecideMissionRequest = (scope: TaRequestScope) => {
  const invalidate = useInvalidateRequests();
  return useMutation({
    mutationFn: ({ id, approve, payload }: { id: string; approve: boolean; payload: TaRequestDecisionPayload }) => {
      if (scope === 'hr') return approve ? taMissionRequestService.approve(id, payload) : taMissionRequestService.reject(id, payload);
      return approve ? myTaRequestService.approveMission(id, payload) : myTaRequestService.rejectMission(id, payload);
    },
    onSuccess: (_d, variables) => toast.success(variables.approve ? 'Đã duyệt đơn công tác.' : 'Đã từ chối đơn công tác.'),
    onError: requestErrorToast('Không thể lưu quyết định.'),
    onSettled: invalidate,
  });
};

export const useCancelMissionRequest = (scope: TaRequestScope) => {
  const invalidate = useInvalidateRequests();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: TaRequestCancelPayload }) =>
      scope === 'hr' ? taMissionRequestService.cancel(id, payload) : myTaRequestService.cancelMission(id, payload),
    onSuccess: () => toast.success('Đã hủy đơn công tác.'),
    onError: requestErrorToast('Không thể hủy đơn công tác.'),
    onSettled: invalidate,
  });
};
