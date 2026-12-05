import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { asApiError, isConflictError, isForbiddenError } from '@/components/common/QueryState';
import { STUDENT_DIRECTORY_QUERY_KEY } from '../studentDirectory/hooks/useStudentDirectory';
import { studentChecklistService } from './service';
import type {
  ApplyStudentChecklistRequest,
  BulkApplyStudentChecklistRequest,
  SaveChecklistTemplateRequest,
  UpdateStudentChecklistItemRequest,
} from './types';

export const CHECKLIST_TEMPLATES_KEY = ['student-checklist-templates'];
export const STUDENT_CHECKLIST_KEY = ['student-checklist'];

/** Hiển thị lỗi API theo mã chuẩn {code, message}. */
export const toastChecklistError = (err: unknown, fallback: string) => {
  const e = asApiError(err);
  if (isForbiddenError(err) || e.code === 'FORBIDDEN') {
    toast.error('Bạn không có quyền thực hiện thao tác này.');
    return;
  }
  if (isConflictError(err)) {
    toast.error('Dữ liệu đã được người khác cập nhật. Vui lòng tải lại rồi thử lại.');
    return;
  }
  toast.error(e.message || fallback);
};

export const useChecklistTemplates = (params?: { searchTerm?: string; status?: string }, enabled = true) =>
  useQuery({
    queryKey: [...CHECKLIST_TEMPLATES_KEY, 'list', params ?? {}],
    queryFn: () => studentChecklistService.getTemplates(params),
    enabled,
  });

export const useChecklistTemplate = (id: string | null) =>
  useQuery({
    queryKey: [...CHECKLIST_TEMPLATES_KEY, 'detail', id],
    queryFn: () => studentChecklistService.getTemplate(id as string),
    enabled: Boolean(id),
  });

const useTemplateMutation = <TVars,>(fn: (vars: TVars) => Promise<string>, successFallback: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: CHECKLIST_TEMPLATES_KEY });
      toast.success(successFallback);
    },
    onError: (err: unknown) => toastChecklistError(err, 'Thao tác không thành công.'),
  });
};

export const useCreateChecklistTemplate = () =>
  useTemplateMutation((p: SaveChecklistTemplateRequest) => studentChecklistService.createTemplate(p), 'Đã tạo bản nháp bộ checklist.');

export const useUpdateChecklistTemplate = () =>
  useTemplateMutation(
    ({ id, payload }: { id: string; payload: SaveChecklistTemplateRequest }) => studentChecklistService.updateTemplate(id, payload),
    'Đã lưu bản nháp.'
  );

export const useNewChecklistVersion = () =>
  useTemplateMutation((id: string) => studentChecklistService.createNewVersion(id), 'Đã tạo bản nháp phiên bản mới.');

export const useCopyChecklistTemplate = () =>
  useTemplateMutation(
    ({ id, code, name }: { id: string; code: string; name?: string }) => studentChecklistService.copyTemplate(id, { code, name }),
    'Đã sao chép thành bản nháp mới.'
  );

export const usePublishChecklistTemplate = () =>
  useTemplateMutation(
    ({ id, rowVersion }: { id: string; rowVersion: string }) => studentChecklistService.publishTemplate(id, rowVersion),
    'Đã ban hành bộ checklist.'
  );

export const useRetireChecklistTemplate = () =>
  useTemplateMutation(
    ({ id, rowVersion }: { id: string; rowVersion: string }) => studentChecklistService.retireTemplate(id, rowVersion),
    'Đã ngừng áp dụng bộ checklist.'
  );

export const useDeleteChecklistTemplate = () =>
  useTemplateMutation(
    ({ id, rowVersion }: { id: string; rowVersion: string }) => studentChecklistService.deleteTemplate(id, rowVersion),
    'Đã xoá bản nháp.'
  );

// ---------------------------------------------------------------------------
// Checklist của học viên
// ---------------------------------------------------------------------------

export const useStudentChecklist = (partyId: string | null) =>
  useQuery({
    queryKey: [...STUDENT_CHECKLIST_KEY, partyId],
    queryFn: () => studentChecklistService.getStudentChecklist(partyId as string),
    enabled: Boolean(partyId),
  });

export const useApplicableChecklistTemplates = (partyId: string | null, asOfDate?: string, enabled = true) =>
  useQuery({
    queryKey: [...STUDENT_CHECKLIST_KEY, 'applicable', partyId, asOfDate ?? null],
    queryFn: () => studentChecklistService.getApplicableTemplates(partyId as string, asOfDate),
    enabled: Boolean(partyId) && enabled,
  });

/** Sau mọi thay đổi checklist: làm mới checklist học viên, danh sách & KPI (cột tiến độ). */
const useInvalidateStudentChecklist = () => {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: STUDENT_CHECKLIST_KEY });
    qc.invalidateQueries({ queryKey: STUDENT_DIRECTORY_QUERY_KEY });
    qc.invalidateQueries({ queryKey: CHECKLIST_TEMPLATES_KEY });
  };
};

export const useApplyStudentChecklist = () => {
  const invalidate = useInvalidateStudentChecklist();
  return useMutation({
    mutationFn: ({ partyId, payload }: { partyId: string; payload: ApplyStudentChecklistRequest }) =>
      studentChecklistService.applyToStudent(partyId, payload),
    onSuccess: () => {
      invalidate();
      toast.success('Đã áp checklist hồ sơ cho học viên.');
    },
    onError: (err: unknown) => toastChecklistError(err, 'Không thể áp checklist.'),
  });
};

export const useBulkApplyStudentChecklist = () => {
  const invalidate = useInvalidateStudentChecklist();
  return useMutation({
    mutationFn: (payload: BulkApplyStudentChecklistRequest) => studentChecklistService.bulkApply(payload),
    onSuccess: (res) => {
      invalidate();
      if (res.failed === 0) toast.success(`Đã áp checklist cho ${res.succeeded} học viên.`);
      else toast.warning(`Áp thành công ${res.succeeded}/${res.total} học viên. ${res.failed} học viên không áp được.`);
    },
    onError: (err: unknown) => toastChecklistError(err, 'Không thể áp checklist hàng loạt.'),
  });
};

export const useUpdateStudentChecklistItem = () => {
  const invalidate = useInvalidateStudentChecklist();
  return useMutation({
    mutationFn: ({ itemId, payload }: { itemId: string; payload: UpdateStudentChecklistItemRequest }) =>
      studentChecklistService.updateItem(itemId, payload),
    onSuccess: () => invalidate(),
    onError: (err: unknown) => toastChecklistError(err, 'Không thể cập nhật hạng mục hồ sơ.'),
  });
};

export const useUpdateEnrollmentDate = () => {
  const invalidate = useInvalidateStudentChecklist();
  return useMutation({
    mutationFn: ({ partyId, enrollmentDate }: { partyId: string; enrollmentDate: string }) =>
      studentChecklistService.updateEnrollmentDate(partyId, enrollmentDate),
    onSuccess: () => {
      invalidate();
      toast.success('Đã cập nhật ngày nhập học và hạn nộp hồ sơ.');
    },
    onError: (err: unknown) => toastChecklistError(err, 'Không thể cập nhật ngày nhập học.'),
  });
};

// ---------------------------------------------------------------------------
// File scan, trạng thái học viên & mốc tiến độ (migration 0039)
// ---------------------------------------------------------------------------

export const useAttachChecklistItemDocument = () => {
  const invalidate = useInvalidateStudentChecklist();
  return useMutation({
    mutationFn: ({ itemId, file }: { itemId: string; file: File }) => studentChecklistService.attachItemDocument(itemId, file),
    onSuccess: () => {
      invalidate();
      toast.success('Đã đính kèm bản scan.');
    },
    onError: (err: unknown) => toastChecklistError(err, 'Không tải được bản scan.'),
  });
};

export const useDossierTracking = (partyId: string | null) =>
  useQuery({
    queryKey: [...STUDENT_CHECKLIST_KEY, 'tracking', partyId],
    queryFn: () => studentChecklistService.getTracking(partyId as string),
    enabled: Boolean(partyId),
  });

export const useChangeDossierMilestone = () => {
  const invalidate = useInvalidateStudentChecklist();
  return useMutation({
    mutationFn: ({ partyId, milestoneItemId, note }: { partyId: string; milestoneItemId: string; note?: string }) =>
      studentChecklistService.changeMilestone(partyId, milestoneItemId, note),
    onSuccess: () => {
      invalidate();
      toast.success('Đã chuyển mốc tiến độ hồ sơ.');
    },
    onError: (err: unknown) => toastChecklistError(err, 'Không thể chuyển mốc tiến độ.'),
  });
};

export const useBulkChangeDossierMilestone = () => {
  const invalidate = useInvalidateStudentChecklist();
  return useMutation({
    mutationFn: ({ partyIds, milestoneItemId, note }: { partyIds: string[]; milestoneItemId: string; note?: string }) =>
      studentChecklistService.bulkChangeMilestone(partyIds, milestoneItemId, note),
    onSuccess: (res) => {
      invalidate();
      if (res.failed === 0) toast.success(`Đã chuyển mốc cho ${res.succeeded} học viên.`);
      else toast.warning(`Chuyển mốc thành công ${res.succeeded}/${res.total} học viên.`);
    },
    onError: (err: unknown) => toastChecklistError(err, 'Không thể chuyển mốc hàng loạt.'),
  });
};

export const useChangeTrainingStatus = () => {
  const invalidate = useInvalidateStudentChecklist();
  return useMutation({
    mutationFn: ({ partyId, trainingStatusItemId }: { partyId: string; trainingStatusItemId: string }) =>
      studentChecklistService.changeTrainingStatus(partyId, trainingStatusItemId),
    onSuccess: () => {
      invalidate();
      toast.success('Đã cập nhật trạng thái học viên.');
    },
    onError: (err: unknown) => toastChecklistError(err, 'Không thể cập nhật trạng thái học viên.'),
  });
};

