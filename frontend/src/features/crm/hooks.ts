import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { crmService } from './service';
import { crmErrorMessage } from './crmHelpers';
import type {
  AssignCrmLeadRequest,
  ChangeCrmIntakeStatusRequest,
  CreateConsultationLogRequest,
  CreateCrmLeadRequest,
  CrmLeadActionRequest,
  CrmLeadQuery,
  SaveCrmIntakeRequest,
  SaveCrmProgramRequest,
  UpdateCrmLeadRequest,
} from './types';

export const CRM_KEYS = {
  programs: ['crm', 'programs'] as const,
  intakes: ['crm', 'intakes'] as const,
  leads: ['crm', 'leads'] as const,
  lostReasons: ['crm', 'lost-reasons'] as const,
  assignableUsers: ['crm', 'assignable-users'] as const,
};

/**
 * Toast lỗi CRM theo mã chuẩn. CONCURRENCY_CONFLICT → tự làm mới cache liên quan để người dùng thao tác lại trên bản mới.
 */
export const toastCrmError = (err: unknown, fallback?: string, qc?: QueryClient, reloadKey?: readonly unknown[]) => {
  const e = (err ?? {}) as { code?: string; traceId?: string };
  if (e.code === 'CONCURRENCY_CONFLICT' && qc && reloadKey) {
    void qc.invalidateQueries({ queryKey: reloadKey });
  }
  toast.error(crmErrorMessage(err, fallback), e.traceId ? { description: `Mã tra cứu: ${e.traceId}` } : undefined);
};

// ------------------------------------------------------------------ chương trình & kỳ

export const useCrmPrograms = (params?: { status?: string; businessUnitId?: string }, enabled = true) =>
  useQuery({
    queryKey: [...CRM_KEYS.programs, 'list', params ?? {}],
    queryFn: () => crmService.getPrograms(params),
    staleTime: 1000 * 60,
    enabled,
  });

export const useCrmIntakes = (programId: string | null | undefined, selectableOnly = false) =>
  useQuery({
    queryKey: [...CRM_KEYS.intakes, programId, selectableOnly],
    queryFn: () => crmService.getIntakes(programId as string, selectableOnly),
    enabled: Boolean(programId),
  });

export const useSaveCrmProgram = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string | null; payload: SaveCrmProgramRequest }) =>
      id ? crmService.updateProgram(id, payload) : crmService.createProgram(payload),
    onSuccess: (_d, v) => {
      toast.success(v.id ? 'Đã cập nhật chương trình' : 'Đã tạo chương trình');
      void qc.invalidateQueries({ queryKey: CRM_KEYS.programs });
    },
    onError: (err) => toastCrmError(err, 'Không lưu được chương trình.', qc, CRM_KEYS.programs),
  });
};

export const useSaveCrmIntake = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, programId, payload }: { id?: string | null; programId: string; payload: SaveCrmIntakeRequest }) =>
      id ? crmService.updateIntake(id, payload) : crmService.createIntake(programId, payload),
    onSuccess: (_d, v) => {
      toast.success(v.id ? 'Đã cập nhật kỳ nhập học' : 'Đã tạo kỳ nhập học');
      void qc.invalidateQueries({ queryKey: CRM_KEYS.intakes });
      void qc.invalidateQueries({ queryKey: CRM_KEYS.programs });
    },
    onError: (err) => toastCrmError(err, 'Không lưu được kỳ nhập học.', qc, CRM_KEYS.intakes),
  });
};

export const useChangeIntakeStatus = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ChangeCrmIntakeStatusRequest }) => crmService.changeIntakeStatus(id, payload),
    onSuccess: () => {
      toast.success('Đã đổi trạng thái kỳ nhập học');
      void qc.invalidateQueries({ queryKey: CRM_KEYS.intakes });
      void qc.invalidateQueries({ queryKey: CRM_KEYS.programs });
    },
    onError: (err) => toastCrmError(err, 'Không đổi được trạng thái kỳ.', qc, CRM_KEYS.intakes),
  });
};

// ------------------------------------------------------------------ lead

export const useCrmLeads = (query: CrmLeadQuery) =>
  useQuery({
    queryKey: [...CRM_KEYS.leads, 'list', query],
    queryFn: () => crmService.getLeads(query),
    placeholderData: keepPreviousData,
  });

export const useCrmLead = (id: string | null | undefined) =>
  useQuery({
    queryKey: [...CRM_KEYS.leads, 'detail', id],
    queryFn: () => crmService.getLead(id as string),
    enabled: Boolean(id),
  });

export const useAssignableUsers = (businessUnitId: string | null | undefined, branchId?: string | null, enabled = true) =>
  useQuery({
    queryKey: [...CRM_KEYS.assignableUsers, businessUnitId, branchId ?? null],
    queryFn: () => crmService.getAssignableUsers(businessUnitId as string, branchId),
    enabled: Boolean(businessUnitId) && enabled,
    staleTime: 1000 * 60,
  });

export const useLostReasons = (enabled = true) =>
  useQuery({
    queryKey: CRM_KEYS.lostReasons,
    queryFn: () => crmService.getLostReasons(),
    staleTime: 1000 * 60 * 30,
    enabled,
  });

/** Lỗi lead do caller xử lý (vd. DUPLICATE_LEAD hiển thị ngay trong form) — hook không toast. */
export const useCreateLead = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateCrmLeadRequest) => crmService.createLead(payload),
    onSuccess: (lead) => {
      toast.success(`Đã tạo lead ${lead?.leadCode ?? ''}`.trim());
      void qc.invalidateQueries({ queryKey: CRM_KEYS.leads });
    },
  });
};

const useLeadMutation = <TVars>(fn: (v: TVars) => Promise<unknown>, success: string, fallback: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      toast.success(success);
      void qc.invalidateQueries({ queryKey: CRM_KEYS.leads });
    },
    onError: (err) => toastCrmError(err, fallback, qc, CRM_KEYS.leads),
  });
};

export const useUpdateLead = () =>
  useLeadMutation(({ id, payload }: { id: string; payload: UpdateCrmLeadRequest }) => crmService.updateLead(id, payload), 'Đã cập nhật lead', 'Không cập nhật được lead.');

export const useAssignLead = () =>
  useLeadMutation(({ id, payload }: { id: string; payload: AssignCrmLeadRequest }) => crmService.assignLead(id, payload), 'Đã giao lead', 'Không giao được lead.');

export const useLeadAction = () =>
  useLeadMutation(({ id, payload }: { id: string; payload: CrmLeadActionRequest }) => crmService.executeAction(id, payload), 'Đã cập nhật trạng thái lead', 'Không thực hiện được thao tác.');

export const useAddConsultationLog = () =>
  useLeadMutation(
    ({ id, payload }: { id: string; payload: CreateConsultationLogRequest }) => crmService.addConsultationLog(id, payload),
    'Đã ghi nhận tư vấn',
    'Không lưu được nhật ký tư vấn.'
  );
