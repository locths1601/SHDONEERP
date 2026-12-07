import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { createTaErrorToast } from '../../shared';
import { TA_REQUEST_FORM_ERROR_CODES } from '../constants';
import {
  myTaRequestService,
  taExplanationService,
  taLateEarlyRequestService,
  taLeaveRequestService,
  taMissionRequestService,
  taOtRequestService,
  taRequestAttachmentService,
} from '../services/taRequestsService';
import type {
  CreateExplanationPayload,
  CreateMyExplanationPayload,
  TaExplanationQuery,
  CreateLateEarlyPayload,
  CreateMyLateEarlyPayload,
  TaLateEarlyQuery,
  CreateLeaveRequestPayload,
  CreateMissionRequestPayload,
  CreateMyLeaveRequestPayload,
  CreateMyMissionRequestPayload,
  MyLeaveRequestQuery,
  MyTaRequestQuery,
  TaAttachmentRequestType,
  CreateMyOtRequestPayload,
  CreateOtRequestPayload,
  TaOtRequestQuery,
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
      // Gán phép nhanh (roster §9): duyệt luôn không qua → đơn vẫn đã gửi duyệt, nói rõ vì sao chưa duyệt.
      if (result.approveNowFailedReason) toast.warning(`Đã gửi duyệt đơn nghỉ nhưng chưa duyệt được: ${result.approveNowFailedReason}`);
      else if (result.status === 'Approved') toast.success('Đã gán phép và duyệt đơn nghỉ.');
      else if (result.status === 'Draft') toast.success('Đã lưu đơn nghỉ ở dạng nháp. Đơn chưa được gửi duyệt.');
      else if (result.approverUserId) toast.success('Đã gửi đơn nghỉ tới quản lý trực tiếp.');
      else toast.success('Đã gửi đơn nghỉ. Chưa xác định được quản lý trực tiếp nên đơn chuyển cho Phòng Nhân sự duyệt.');
    },
    onError: requestErrorToast('Không thể lưu đơn nghỉ.'),
    onSettled: invalidate,
  });
};

/** Tải tệp lên cho đơn sắp lập. Đường HR kiểm quyền lập thay của ĐÚNG loại đơn (`requestType`, mặc định đơn nghỉ). */
export const useUploadRequestAttachment = (scope: TaRequestScope, requestType: TaAttachmentRequestType = 'Leave') =>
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

export const useRequestAttachments = (scope: TaRequestScope, requestType: TaAttachmentRequestType, requestId: string | null | undefined, enabled = true) =>
  useQuery({
    queryKey: [...TA_REQUESTS_QUERY_KEY, 'attachments', scope, requestType, requestId],
    queryFn: () => taRequestAttachmentService.list(scope, requestType, requestId!),
    enabled: enabled && Boolean(requestId),
  });

export const useDownloadRequestAttachment = (scope: TaRequestScope, requestType: TaAttachmentRequestType, requestId: string) =>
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

// ------------------------------------------------------------------ Đơn làm thêm giờ

export const useHrOtRequests = (q: TaOtRequestQuery, enabled = true) =>
  useQuery({
    queryKey: [...TA_REQUESTS_QUERY_KEY, 'ot', 'hr', q],
    queryFn: () => taOtRequestService.list(q),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useOtRequestDetail = (scope: TaRequestScope, id: string | null | undefined) =>
  useQuery({
    queryKey: [...TA_REQUESTS_QUERY_KEY, 'ot', 'detail', scope, id],
    queryFn: () => (scope === 'hr' ? taOtRequestService.get(id!) : myTaRequestService.getOt(id!)),
    enabled: Boolean(id),
  });

/** Nghỉ bù có bật không, hạn đăng ký bổ sung: 'me' = của chính mình; 'hr' = của nhân viên được chọn (chưa chọn thì chưa tải). */
export const useOtRequestOptions = (scope: TaRequestScope, employeeId: string | undefined, enabled = true) =>
  useQuery({
    queryKey: [...TA_REQUESTS_QUERY_KEY, 'ot-options', scope, employeeId ?? 'me'],
    queryFn: () => (scope === 'hr' ? taOtRequestService.options(employeeId!) : myTaRequestService.otOptions()),
    enabled: enabled && (scope === 'me' || Boolean(employeeId)),
    staleTime: 60 * 1000,
  });

export const useCreateOtRequest = (scope: TaRequestScope) => {
  const invalidate = useInvalidateRequests();
  return useMutation({
    mutationFn: (payload: CreateMyOtRequestPayload | CreateOtRequestPayload) =>
      scope === 'hr' ? taOtRequestService.create(payload as CreateOtRequestPayload) : myTaRequestService.createOt(payload),
    onSuccess: (result) => {
      const late = result.isLateRegistration ? ' Đơn được đánh dấu đăng ký bổ sung.' : '';
      if (result.status === 'Draft') toast.success('Đã lưu đơn làm thêm giờ ở dạng nháp. Đơn chưa được gửi duyệt.');
      else if (result.approverUserId) toast.success(`Đã gửi đơn làm thêm giờ tới quản lý trực tiếp.${late}`);
      else toast.success(`Đã gửi đơn làm thêm giờ. Chưa xác định được quản lý trực tiếp nên đơn chuyển cho Phòng Nhân sự duyệt.${late}`);
    },
    onError: requestErrorToast('Không thể lưu đơn làm thêm giờ.'),
    onSettled: invalidate,
  });
};

export const useSubmitOtRequest = (scope: TaRequestScope) => {
  const invalidate = useInvalidateRequests();
  return useMutation({
    mutationFn: ({ id, rowVersionBase64 }: { id: string; rowVersionBase64: string }) =>
      scope === 'hr' ? taOtRequestService.submit(id, rowVersionBase64) : myTaRequestService.submitOt(id, rowVersionBase64),
    onSuccess: () => toast.success('Đã gửi duyệt đơn làm thêm giờ.'),
    // Gửi từ ngăn chi tiết (không có form): mọi lỗi — nghỉ bù đã tắt, quá hạn đăng ký bổ sung, chồng lấn — báo bằng toast.
    onError: requestErrorToast('Không thể gửi duyệt đơn làm thêm giờ.', false),
    onSettled: invalidate,
  });
};

export const useDecideOtRequest = (scope: TaRequestScope) => {
  const invalidate = useInvalidateRequests();
  return useMutation({
    mutationFn: ({ id, approve, payload }: { id: string; approve: boolean; payload: TaRequestDecisionPayload }) => {
      if (scope === 'hr') return approve ? taOtRequestService.approve(id, payload) : taOtRequestService.reject(id, payload);
      return approve ? myTaRequestService.approveOt(id, payload) : myTaRequestService.rejectOt(id, payload);
    },
    onSuccess: (_d, variables) => toast.success(variables.approve ? 'Đã duyệt đơn làm thêm giờ.' : 'Đã từ chối đơn làm thêm giờ.'),
    onError: requestErrorToast('Không thể lưu quyết định.'),
    onSettled: invalidate,
  });
};

export const useCancelOtRequest = (scope: TaRequestScope) => {
  const invalidate = useInvalidateRequests();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: TaRequestCancelPayload }) =>
      scope === 'hr' ? taOtRequestService.cancel(id, payload) : myTaRequestService.cancelOt(id, payload),
    onSuccess: () => toast.success('Đã hủy đơn làm thêm giờ.'),
    onError: requestErrorToast('Không thể hủy đơn làm thêm giờ.'),
    onSettled: invalidate,
  });
};

// ------------------------------------------------------------------ Giải trình công (T28)

export const useHrExplanations = (q: TaExplanationQuery, enabled = true) =>
  useQuery({
    queryKey: [...TA_REQUESTS_QUERY_KEY, 'explanation', 'hr', q],
    queryFn: () => taExplanationService.list(q),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useExplanationDetail = (scope: TaRequestScope, id: string | null | undefined) =>
  useQuery({
    queryKey: [...TA_REQUESTS_QUERY_KEY, 'explanation', 'detail', scope, id],
    queryFn: () => (scope === 'hr' ? taExplanationService.get(id!) : myTaRequestService.getExplanation(id!)),
    enabled: Boolean(id),
  });

export const useCreateExplanation = (scope: TaRequestScope) => {
  const invalidate = useInvalidateRequests();
  return useMutation({
    mutationFn: (payload: CreateMyExplanationPayload | CreateExplanationPayload) =>
      scope === 'hr' ? taExplanationService.create(payload as CreateExplanationPayload) : myTaRequestService.createExplanation(payload),
    onSuccess: (result) => {
      if (result.status === 'Draft') toast.success('Đã lưu đơn giải trình ở dạng nháp. Đơn chưa được gửi duyệt.');
      else if (result.approverUserId) toast.success('Đã gửi đơn giải trình tới quản lý trực tiếp.');
      else toast.success('Đã gửi đơn giải trình. Chưa xác định được quản lý trực tiếp nên đơn chuyển cho Phòng Nhân sự duyệt.');
    },
    onError: requestErrorToast('Không thể lưu đơn giải trình.'),
    onSettled: invalidate,
  });
};

export const useSubmitExplanation = (scope: TaRequestScope) => {
  const invalidate = useInvalidateRequests();
  return useMutation({
    mutationFn: ({ id, rowVersionBase64 }: { id: string; rowVersionBase64: string }) =>
      scope === 'hr' ? taExplanationService.submit(id, rowVersionBase64) : myTaRequestService.submitExplanation(id, rowVersionBase64),
    onSuccess: () => toast.success('Đã gửi duyệt đơn giải trình.'),
    // Gửi từ ngăn chi tiết (không có form): mọi lỗi — kể cả trùng đơn giải trình khác — báo bằng toast.
    onError: requestErrorToast('Không thể gửi duyệt đơn giải trình.', false),
    onSettled: invalidate,
  });
};

/** Duyệt = tạo log chấm công nguồn Giải trình (cùng transaction); bảng công được tính lại sau đó. */
export const useDecideExplanation = (scope: TaRequestScope) => {
  const invalidate = useInvalidateRequests();
  return useMutation({
    mutationFn: ({ id, approve, payload }: { id: string; approve: boolean; payload: TaRequestDecisionPayload }) => {
      if (scope === 'hr') return approve ? taExplanationService.approve(id, payload) : taExplanationService.reject(id, payload);
      return approve ? myTaRequestService.approveExplanation(id, payload) : myTaRequestService.rejectExplanation(id, payload);
    },
    onSuccess: (_d, variables) =>
      toast.success(variables.approve ? 'Đã duyệt đơn giải trình — log chấm công theo giờ đề xuất đã được ghi, bảng công sẽ được tính lại.' : 'Đã từ chối đơn giải trình.'),
    onError: requestErrorToast('Không thể lưu quyết định.'),
    onSettled: invalidate,
  });
};

export const useCancelExplanation = (scope: TaRequestScope) => {
  const invalidate = useInvalidateRequests();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: TaRequestCancelPayload }) =>
      scope === 'hr' ? taExplanationService.cancel(id, payload) : myTaRequestService.cancelExplanation(id, payload),
    onSuccess: () => toast.success('Đã hủy đơn giải trình.'),
    onError: requestErrorToast('Không thể hủy đơn giải trình.'),
    onSettled: invalidate,
  });
};

// ------------------------------------------------------------------ Đơn vào trễ / ra sớm (T27)

export const useHrLateEarlyRequests = (q: TaLateEarlyQuery, enabled = true) =>
  useQuery({
    queryKey: [...TA_REQUESTS_QUERY_KEY, 'late-early', 'hr', q],
    queryFn: () => taLateEarlyRequestService.list(q),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useLateEarlyDetail = (scope: TaRequestScope, id: string | null | undefined) =>
  useQuery({
    queryKey: [...TA_REQUESTS_QUERY_KEY, 'late-early', 'detail', scope, id],
    queryFn: () => (scope === 'hr' ? taLateEarlyRequestService.get(id!) : myTaRequestService.getLateEarly(id!)),
    enabled: Boolean(id),
  });

export const useCreateLateEarly = (scope: TaRequestScope) => {
  const invalidate = useInvalidateRequests();
  return useMutation({
    mutationFn: (payload: CreateMyLateEarlyPayload | CreateLateEarlyPayload) =>
      scope === 'hr' ? taLateEarlyRequestService.create(payload as CreateLateEarlyPayload) : myTaRequestService.createLateEarly(payload),
    onSuccess: (result) => {
      if (result.status === 'Draft') toast.success('Đã lưu đơn vào trễ / ra sớm ở dạng nháp. Đơn chưa được gửi duyệt.');
      else if (result.approverUserId) toast.success('Đã gửi đơn vào trễ / ra sớm tới quản lý trực tiếp.');
      else toast.success('Đã gửi đơn vào trễ / ra sớm. Chưa xác định được quản lý trực tiếp nên đơn chuyển cho Phòng Nhân sự duyệt.');
    },
    onError: requestErrorToast('Không thể lưu đơn vào trễ / ra sớm.'),
    onSettled: invalidate,
  });
};

export const useSubmitLateEarly = (scope: TaRequestScope) => {
  const invalidate = useInvalidateRequests();
  return useMutation({
    mutationFn: ({ id, rowVersionBase64 }: { id: string; rowVersionBase64: string }) =>
      scope === 'hr' ? taLateEarlyRequestService.submit(id, rowVersionBase64) : myTaRequestService.submitLateEarly(id, rowVersionBase64),
    onSuccess: () => toast.success('Đã gửi duyệt đơn vào trễ / ra sớm.'),
    // Gửi từ ngăn chi tiết (không có form): mọi lỗi — kể cả trùng khoảng ngày với đơn khác — báo bằng toast.
    onError: requestErrorToast('Không thể gửi duyệt đơn vào trễ / ra sớm.', false),
    onSettled: invalidate,
  });
};

/** Duyệt = số phút của đơn được cộng vào ngưỡng miễn trễ / sớm của các ngày trong khoảng; bảng công được tính lại sau đó. */
export const useDecideLateEarly = (scope: TaRequestScope) => {
  const invalidate = useInvalidateRequests();
  return useMutation({
    mutationFn: ({ id, approve, payload }: { id: string; approve: boolean; payload: TaRequestDecisionPayload }) => {
      if (scope === 'hr') return approve ? taLateEarlyRequestService.approve(id, payload) : taLateEarlyRequestService.reject(id, payload);
      return approve ? myTaRequestService.approveLateEarly(id, payload) : myTaRequestService.rejectLateEarly(id, payload);
    },
    onSuccess: (_d, variables) =>
      toast.success(variables.approve ? 'Đã duyệt đơn vào trễ / ra sớm — bảng công của các ngày trong đơn sẽ được tính lại.' : 'Đã từ chối đơn vào trễ / ra sớm.'),
    onError: requestErrorToast('Không thể lưu quyết định.'),
    onSettled: invalidate,
  });
};

export const useCancelLateEarly = (scope: TaRequestScope) => {
  const invalidate = useInvalidateRequests();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: TaRequestCancelPayload }) =>
      scope === 'hr' ? taLateEarlyRequestService.cancel(id, payload) : myTaRequestService.cancelLateEarly(id, payload),
    onSuccess: () => toast.success('Đã hủy đơn vào trễ / ra sớm.'),
    onError: requestErrorToast('Không thể hủy đơn vào trễ / ra sớm.'),
    onSettled: invalidate,
  });
};
