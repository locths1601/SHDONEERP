import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { asApiError } from '@/components/common/QueryState';
import { notifyMutationError } from '@/lib/mutationError';
import { STUDENT_DIRECTORY_QUERY_KEY } from '@/features/studentDirectory/hooks/useStudentDirectory';
import { visaCaseService } from '../services/visaCaseService';
import type {
  CreateVisaAttemptPayload,
  RecordVisaResultPayload,
  UpdateVisaAttemptProgressPayload,
} from '../types';

export const visaCaseQueryKey = (applicationId: string) => ['visa-case', applicationId] as const;

export const useVisaCase = (applicationId: string | null | undefined) =>
  useQuery({
    queryKey: visaCaseQueryKey(applicationId ?? ''),
    queryFn: () => visaCaseService.getByApplication(applicationId as string),
    enabled: !!applicationId,
  });

/**
 * Mã 409 nghiệp vụ của hồ sơ visa (lần nộp đang mở, đã đậu, lần nộp đã đóng, trùng biên nhận):
 * giữ thông điệp máy chủ vì nó nói rõ phải làm gì; CONCURRENCY_CONFLICT dùng thông báo chung kèm tải lại.
 */
function notifyVisaError(error: unknown, fallback: string, reload: () => void) {
  const e = asApiError(error);
  if (e.status === 409 && e.code && e.code !== 'CONCURRENCY_CONFLICT') {
    reload();
    toast.error(e.message || fallback, e.traceId ? { description: `Mã tra cứu: ${e.traceId}` } : undefined);
    return;
  }
  notifyMutationError(error, fallback, { onReload: reload });
}

function useVisaInvalidation(applicationId: string) {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: visaCaseQueryKey(applicationId) });
    // Kết quả visa trên hồ sơ học viên đi theo lần nộp mới nhất (PO-3) → làm mới danh sách / chi tiết học viên.
    queryClient.invalidateQueries({ queryKey: STUDENT_DIRECTORY_QUERY_KEY });
    queryClient.invalidateQueries({ queryKey: ['student-detail'] });
    queryClient.invalidateQueries({ queryKey: ['students-paged'] });
  };
}

export const useCreateVisaAttempt = (applicationId: string) => {
  const invalidate = useVisaInvalidation(applicationId);
  return useMutation({
    mutationFn: (payload: CreateVisaAttemptPayload) => visaCaseService.createAttempt(applicationId, payload),
    onSuccess: () => {
      invalidate();
      toast.success('Đã ghi lần nộp visa.');
    },
    onError: (error) => notifyVisaError(error, 'Không ghi được lần nộp visa.', invalidate),
  });
};

export const useUpdateVisaProgress = (applicationId: string) => {
  const invalidate = useVisaInvalidation(applicationId);
  return useMutation({
    mutationFn: ({ attemptId, payload }: { attemptId: string; payload: UpdateVisaAttemptProgressPayload }) =>
      visaCaseService.updateProgress(attemptId, payload),
    onSuccess: () => {
      invalidate();
      toast.success('Đã cập nhật tiến trình visa.');
    },
    onError: (error) => notifyVisaError(error, 'Không cập nhật được tiến trình visa.', invalidate),
  });
};

export const useRecordVisaResult = (applicationId: string) => {
  const invalidate = useVisaInvalidation(applicationId);
  return useMutation({
    mutationFn: ({ attemptId, payload }: { attemptId: string; payload: RecordVisaResultPayload }) =>
      visaCaseService.recordResult(attemptId, payload),
    onSuccess: (_data, { payload }) => {
      invalidate();
      toast.success(payload.status === 'Granted' ? 'Đã ghi kết quả: Đậu visa.' : 'Đã ghi kết quả: Trượt visa.');
    },
    onError: (error) => notifyVisaError(error, 'Không ghi được kết quả visa.', invalidate),
  });
};
