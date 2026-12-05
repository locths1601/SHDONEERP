import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { asApiError } from '@/components/common/QueryState';
import { studentWorkspaceService } from '../services/studentWorkspaceService';
import {
  StudentFilterQuery,
  CreateStudentPayload,
  AddIdentificationPayload,
  AddRelationshipPayload,
  CreateApplicationPayload,
  UpdateApplicationPayload,
  UpdateApplicationStatusPayload,
  VerifyChecklistPayload,
  RejectChecklistPayload,
  AddChecklistItemPayload,
} from '../types';

const INVALID_STATUS_TRANSITION = 'ADMISSION_INVALID_STATUS_TRANSITION';
const CONCURRENCY_CONFLICT = 'CONCURRENCY_CONFLICT';

/** Mô tả phụ cho toast lỗi: mã tra cứu (traceId) nếu API trả về (Rule 25 mục 1.3). */
const traceDescription = (traceId?: string) => (traceId ? `Mã tra cứu: ${traceId}` : undefined);

/** Toast lỗi ghi dữ liệu: ưu tiên thông điệp từ máy chủ, kèm traceId. */
const toastApiError = (error: unknown, fallback: string) => {
  const e = asApiError(error);
  const description = traceDescription(e.traceId);
  toast.error(e.message || fallback, description ? { description } : undefined);
};

const isConflictCode = (error: unknown) => {
  const e = asApiError(error);
  return e.status === 409 || e.code === CONCURRENCY_CONFLICT || e.code === INVALID_STATUS_TRANSITION;
};

export const useStudentsPaged = (query: StudentFilterQuery) => {
  return useQuery({
    queryKey: ['students-paged', query],
    queryFn: () => studentWorkspaceService.getStudentsPaged(query),
  });
};

export const useStudentDetail = (id: string | null | undefined) => {
  return useQuery({
    queryKey: ['student-detail', id],
    queryFn: () => (id ? studentWorkspaceService.getStudentDetail(id) : null),
    enabled: !!id,
  });
};

export const useCreateStudent = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateStudentPayload) => studentWorkspaceService.createStudent(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['students-paged'] });
      toast.success('Tạo hồ sơ học viên thành công.');
    },
    onError: (error: Error) => toastApiError(error, 'Lỗi khi tạo hồ sơ học viên.'),
  });
};

export const useAddIdentification = (partyId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: AddIdentificationPayload) =>
      studentWorkspaceService.addIdentification(partyId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['student-detail', partyId] });
      toast.success('Bổ sung giấy tờ định danh thành công.');
    },
    onError: (error: Error) => toastApiError(error, 'Lỗi khi thêm giấy tờ định danh.'),
  });
};

export const useAddRelationship = (partyId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: AddRelationshipPayload) =>
      studentWorkspaceService.addRelationship(partyId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['student-detail', partyId] });
      toast.success('Bổ sung thân nhân / người giám hộ thành công.');
    },
    onError: (error: Error) => toastApiError(error, 'Lỗi khi thêm thân nhân / người giám hộ.'),
  });
};

export const useStudentApplications = (studentPartyId: string | null | undefined) => {
  return useQuery({
    queryKey: ['student-applications', studentPartyId],
    queryFn: () => (studentPartyId ? studentWorkspaceService.getApplicationsByStudentPartyId(studentPartyId) : []),
    enabled: !!studentPartyId,
  });
};

export const useApplicationDetail = (applicationId: string | null | undefined) => {
  return useQuery({
    queryKey: ['application-detail', applicationId],
    queryFn: () => (applicationId ? studentWorkspaceService.getApplicationDetail(applicationId) : null),
    enabled: !!applicationId,
  });
};

export const useCreateApplication = (studentPartyId?: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateApplicationPayload) => studentWorkspaceService.createApplication(data),
    onSuccess: () => {
      if (studentPartyId) {
        queryClient.invalidateQueries({ queryKey: ['student-applications', studentPartyId] });
      }
      queryClient.invalidateQueries({ queryKey: ['students-paged'] });
      toast.success('Tạo hồ sơ tuyển sinh / du học thành công.');
    },
    onError: (error: Error) => toastApiError(error, 'Lỗi khi tạo hồ sơ tuyển sinh.'),
  });
};

export const useUpdateApplication = (applicationId: string, studentPartyId?: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: UpdateApplicationPayload) =>
      studentWorkspaceService.updateApplication(applicationId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['application-detail', applicationId] });
      if (studentPartyId) {
        queryClient.invalidateQueries({ queryKey: ['student-applications', studentPartyId] });
      }
      toast.success('Cập nhật hồ sơ tuyển sinh thành công.');
    },
    onError: (error: Error) => {
      if (isConflictCode(error)) {
        const e = asApiError(error);
        queryClient.invalidateQueries({ queryKey: ['application-detail', applicationId] });
        toast.error('Xung đột dữ liệu: Hồ sơ đã được chỉnh sửa bởi phiên khác.', {
          description: [e.message, 'Đã tải lại bản mới nhất.', traceDescription(e.traceId)].filter(Boolean).join(' · '),
          duration: 8000,
        });
        return;
      }
      toastApiError(error, 'Lỗi khi cập nhật hồ sơ.');
    },
  });
};

export const useUpdateApplicationStatus = (applicationId: string, studentPartyId?: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: UpdateApplicationStatusPayload) =>
      studentWorkspaceService.updateApplicationStatus(applicationId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['application-detail', applicationId] });
      if (studentPartyId) {
        queryClient.invalidateQueries({ queryKey: ['student-applications', studentPartyId] });
      }
      toast.success('Cập nhật trạng thái hồ sơ thành công.');
    },
    onError: (error: Error) => {
      // 409 ADMISSION_INVALID_STATUS_TRANSITION / CONCURRENCY_CONFLICT: giữ nguyên thông điệp máy chủ
      // (nêu rõ lý do chuyển trạng thái không hợp lệ) và tải lại chi tiết + danh sách hồ sơ.
      if (isConflictCode(error)) {
        const e = asApiError(error);
        queryClient.invalidateQueries({ queryKey: ['application-detail', applicationId] });
        if (studentPartyId) {
          queryClient.invalidateQueries({ queryKey: ['student-applications', studentPartyId] });
        }
        toast.error(e.message || 'Trạng thái hồ sơ đã thay đổi bởi người khác.', {
          description: ['Đã tải lại dữ liệu mới nhất.', traceDescription(e.traceId)].filter(Boolean).join(' · '),
          duration: 8000,
        });
        return;
      }
      toastApiError(error, 'Lỗi khi chuyển trạng thái.');
    },
  });
};

export const useVerifyChecklistItem = (applicationId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, data }: { itemId: string; data: VerifyChecklistPayload }) =>
      studentWorkspaceService.verifyChecklistItem(applicationId, itemId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['application-detail', applicationId] });
      toast.success('Đã thẩm định và chấp thuận hạng mục hồ sơ.');
    },
    onError: (error: Error) => toastApiError(error, 'Lỗi khi thẩm định tài liệu.'),
  });
};

export const useRejectChecklistItem = (applicationId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, data }: { itemId: string; data: RejectChecklistPayload }) =>
      studentWorkspaceService.rejectChecklistItem(applicationId, itemId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['application-detail', applicationId] });
      toast.success('Đã từ chối hạng mục tài liệu.');
    },
    onError: (error: Error) => toastApiError(error, 'Lỗi khi từ chối tài liệu.'),
  });
};

export const useResetChecklistItem = (applicationId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, rowVersion }: { itemId: string; rowVersion?: string }) =>
      studentWorkspaceService.resetChecklistItem(applicationId, itemId, rowVersion),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['application-detail', applicationId] });
      toast.success('Đã đặt lại hạng mục về trạng thái Chờ bổ sung.');
    },
    onError: (error: Error) => toastApiError(error, 'Lỗi khi đặt lại trạng thái.'),
  });
};

export const useUploadDocument = (applicationId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, file }: { itemId: string; file: File }) =>
      studentWorkspaceService.uploadDocument(applicationId, itemId, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['application-detail', applicationId] });
      toast.success('Tải lên và đính kèm tài liệu thành công.');
    },
    onError: (error: Error) => toastApiError(error, 'Lỗi khi tải lên tài liệu.'),
  });
};

export const useAddChecklistItem = (applicationId: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: AddChecklistItemPayload) =>
      studentWorkspaceService.addChecklistItem(applicationId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['application-detail', applicationId] });
      toast.success('Thêm hạng mục tài liệu thành công.');
    },
    onError: (error: Error) => toastApiError(error, 'Lỗi khi thêm hạng mục tài liệu.'),
  });
};

